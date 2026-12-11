import { AsyncLocalStorage } from "node:async_hooks";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Accès base de données ZAHFIT.
 *
 * `prisma` se connecte avec le rôle `zahfit_app`, soumis au RLS. Utilisé SEUL
 * (sans contexte), il ne voit AUCUNE ligne des tables multi-tenant : c'est
 * voulu. Pour lire/écrire des données métier, passer par `withTenant`,
 * `withUser` ou `withPlatform`, qui posent le contexte dans une transaction.
 *
 * Seules les tables d'identité (users, sessions…) sont accessibles sans
 * contexte, car Better Auth les gère lui-même.
 */

export type Tx = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

export type DbContext = {
  tenantId?: string | null;
  userId?: string | null;
  platform?: boolean;
};

// --- Une requête à la fois par transaction -----------------------------------------
//
// Une transaction n'a qu'UNE connexion PostgreSQL. Pour une requête à plusieurs
// relations, Prisma lance pourtant les sous-requêtes en parallèle : `pg` les
// met en file lui-même, mais le déprécie (« client.query() while already
// executing ») et le refusera en version 9. La file est donc tenue ici : même
// ordre d'exécution, sans avertissement. Hors transaction, chaque requête prend
// sa propre connexion du pool et reste parallèle.

type Connection = Awaited<ReturnType<Awaited<ReturnType<PrismaPg["connect"]>>["startTransaction"]>>;

function oneAtATime(connection: Connection): Connection {
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn =
    <A, R>(run: (query: A) => Promise<R>) =>
    (query: A) => {
      const result = queue.then(() => run(query));
      // Une requête en échec ne bloque pas les suivantes (dont le ROLLBACK).
      queue = result.catch(() => {});
      return result;
    };
  connection.queryRaw = inTurn(connection.queryRaw.bind(connection));
  connection.executeRaw = inTurn(connection.executeRaw.bind(connection));
  return connection;
}

class QueuedPrismaPg extends PrismaPg {
  override async connect() {
    const adapter = await super.connect();
    const start = adapter.startTransaction.bind(adapter);
    adapter.startTransaction = async (isolationLevel) => oneAtATime(await start(isolationLevel));
    return adapter;
  }
}

// --- Délais adaptés à une base distante --------------------------------------------
//
// En production, la base (Supabase) est loin de l'hébergeur : une connexion
// neuve (TCP, TLS, authentification) peut dépasser les 2 s qu'accorde Prisma
// par défaut pour démarrer une transaction. Et sans délai côté pool, une
// connexion bloquée (port sortant fermé, hôte injoignable) attend sans fin :
// Prisma abandonne seul avec « Unable to start a transaction in the given
// time », sans dire pourquoi. Le pool abandonne donc AVANT Prisma, pour que
// l'erreur journalisée nomme la cause (délai, hôte inconnu, mot de passe…).

const CONNECT_TIMEOUT_MS = 6_000;
const TRANSACTION_MAX_WAIT_MS = 8_000;

export function createPrismaClient(connectionString: string) {
  return new PrismaClient({
    adapter: new QueuedPrismaPg({ connectionString, connectionTimeoutMillis: CONNECT_TIMEOUT_MS }),
  });
}

const globalForPrisma = globalThis as unknown as { zahfitPrisma?: PrismaClient };

/**
 * En production, DATABASE_URL absente ne doit jamais faire échouer le
 * chargement de ce module :
 * - `next build` charge chaque route, et l'hébergeur peut compiler sans les
 *   variables de production (Hostinger) ;
 * - au démarrage, Next charge ce module en plein envoi d'une page ; une
 *   exception à ce moment coupe le flux et la page sort blanche.
 * Créer le client n'ouvre aucune connexion. Une adresse inerte (port 1, refus
 * immédiat) transforme donc l'oubli en erreur de requête ordinaire, que les
 * pages savent afficher. instrumentation.ts nomme la variable manquante au
 * lancement. En développement et en test, l'absence reste une erreur immédiate.
 */
function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.NODE_ENV === "production") {
    return "postgresql://DATABASE_URL-absente@127.0.0.1:1/zahfit";
  }
  return requireEnv("DATABASE_URL");
}

export const prisma = globalForPrisma.zahfitPrisma ?? createPrismaClient(databaseUrl());

if (process.env.NODE_ENV !== "production") globalForPrisma.zahfitPrisma = prisma;

// --- Filtre de salle explicite (performances) ---------------------------------------
//
// Le RLS cloisonne les salles, mais les politiques de plusieurs tables
// combinent des conditions par OU (plateforme OU salle OU l'adhérent
// lui-même) : PostgreSQL ne peut alors pas utiliser l'index sur `tenant_id`
// et parcourt les lignes de TOUTES les salles (docs/CHARGE.md : 391 ms au
// lieu de 5 ms pour compter les adhérents d'une salle sur 100 000).
//
// Dans un contexte de salle, chaque requête Prisma d'un modèle portant un
// `tenantId` reçoit donc aussi `tenantId = <salle>` : le planificateur
// utilise l'index. Le RLS reste LA garantie de cloisonnement ; ce filtre ne
// fait que le doubler. Rien n'est ajouté en contexte plateforme ou
// utilisateur, ni aux créations (la valeur fournie fait foi, le RLS la vérifie).

/** Modèles portant un `tenantId`, déduits du client généré (aucune liste à maintenir). */
const TENANT_MODELS = new Set<string>(
  Object.values(Prisma.ModelName).filter((model) => {
    const fields = (Prisma as unknown as Record<string, unknown>)[`${model}ScalarFieldEnum`];
    return typeof fields === "object" && fields !== null && "tenantId" in fields;
  }),
);

/** Opérations à filtre libre : la salle s'ajoute par un ET. */
const WHERE_OPERATIONS = new Set([
  "findMany",
  "findFirst",
  "findFirstOrThrow",
  "count",
  "aggregate",
  "groupBy",
  "updateMany",
  "updateManyAndReturn",
  "deleteMany",
]);
/** Opérations sur une ligne unique : la salle s'ajoute au filtre unique. */
const UNIQUE_OPERATIONS = new Set(["findUnique", "findUniqueOrThrow", "update", "delete", "upsert"]);

const tenantScope = new AsyncLocalStorage<{ tenantId: string | null }>();

/** Salle du contexte courant (null : plateforme, utilisateur, ou hors transaction). */
const currentScopedTenant = () => tenantScope.getStore()?.tenantId ?? null;

type Where = Record<string, unknown>;

export function scopeArgs(model: string, operation: string, args: unknown, tenantId: string | null): unknown {
  if (!tenantId || !TENANT_MODELS.has(model)) return args;
  const a = (args ?? {}) as { where?: Where };
  if (WHERE_OPERATIONS.has(operation)) {
    return { ...a, where: a.where ? { AND: [a.where, { tenantId }] } : { tenantId } };
  }
  if (UNIQUE_OPERATIONS.has(operation)) {
    return { ...a, where: { ...a.where, tenantId } };
  }
  return args;
}

function scopedClient(client: PrismaClient) {
  return client.$extends({
    name: "zahfit-tenant-scope",
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          return query(scopeArgs(model, operation, args, currentScopedTenant()) as typeof args);
        },
      },
    },
  });
}

const scopedClients = new WeakMap<PrismaClient, ReturnType<typeof scopedClient>>();
function scoped(client: PrismaClient) {
  let extended = scopedClients.get(client);
  if (!extended) {
    extended = scopedClient(client);
    scopedClients.set(client, extended);
  }
  return extended;
}

/**
 * Exécute `fn` dans une transaction où le contexte RLS est posé.
 * `set_config(..., true)` = portée LOCALE à la transaction : impossible qu'il
 * « fuie » vers une autre requête qui réutiliserait la même connexion du pool.
 */
export async function withDbContext<T>(
  ctx: DbContext,
  fn: (tx: Tx) => Promise<T>,
  client: PrismaClient = prisma,
): Promise<T> {
  // Filtre explicite uniquement en contexte de SALLE (jamais pour la plateforme).
  const scope = { tenantId: ctx.platform ? null : (ctx.tenantId ?? null) };
  return tenantScope.run(scope, () =>
    scoped(client).$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT
          set_config('app.tenant_id',   ${ctx.tenantId ?? ""}, true),
          set_config('app.user_id',     ${ctx.userId ?? ""}, true),
          set_config('app.is_platform', ${ctx.platform ? "on" : "off"}, true)`;
      return fn(tx as unknown as Tx);
    }, { maxWait: TRANSACTION_MAX_WAIT_MS }),
  );
}

/** Données d'UNE salle, pour l'utilisateur connecté. Cas le plus courant. */
export function withTenant<T>(
  tenantId: string,
  userId: string,
  fn: (tx: Tx) => Promise<T>,
  client?: PrismaClient,
) {
  return withDbContext({ tenantId, userId }, fn, client);
}

/** Avant le choix d'une salle : l'utilisateur ne voit que SES appartenances. */
export function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>, client?: PrismaClient) {
  return withDbContext({ userId }, fn, client);
}

/**
 * Super Admin ZahDigit : lecture/écriture toutes salles.
 * À n'appeler qu'APRÈS avoir vérifié `user.platformRole === "SUPER_ADMIN"`.
 */
export function withPlatform<T>(userId: string, fn: (tx: Tx) => Promise<T>, client?: PrismaClient) {
  return withDbContext({ userId, platform: true }, fn, client);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Variable d'environnement manquante : ${name}`);
  return value;
}
