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

export function createPrismaClient(connectionString: string) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

const globalForPrisma = globalThis as unknown as { zahfitPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.zahfitPrisma ?? createPrismaClient(requireEnv("DATABASE_URL"));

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
    }),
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
