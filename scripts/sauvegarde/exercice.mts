/**
 * Exercice de restauration chronométré (Phase 5) — procédure : docs/SAUVEGARDE.md.
 *
 *   pnpm sauvegarde:exercice            # sauvegarde la base, la restaure à part, vérifie, nettoie
 *   pnpm sauvegarde:exercice -- --garder
 *
 * 1. pg_dump (format compressé) de la base désignée par MIGRATE_DATABASE_URL ;
 * 2. création d'une base temporaire « zahfit_restauration_<horodatage> » et pg_restore ;
 * 3. vérifications : nombre de lignes table par table, migrations, RLS (politiques
 *    présentes ET effectives : le rôle applicatif sans contexte ne voit aucune donnée) ;
 * 4. suppression de la base temporaire ; durées et RTO mesuré affichés.
 *
 * Jamais de superutilisateur : le rôle propriétaire suffit (droit CREATEDB).
 * Les mots de passe passent par PGPASSWORD, jamais en argument (visible dans
 * la liste des processus). Le fichier de sauvegarde contient des données
 * personnelles : il est écrit HORS du dépôt (BACKUP_DIR ou dossier temporaire).
 */
import { execFile } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import pg from "pg";

const exec = promisify(execFile);
const KEEP = process.argv.includes("--garder");
const BIN = process.env.PG_BIN || (process.platform === "win32" ? "C:/Program Files/PostgreSQL/18/bin" : "");
const tool = (name: string) => (BIN ? join(BIN, process.platform === "win32" ? `${name}.exe` : name) : name);

const sourceUrl = process.env.MIGRATE_DATABASE_URL;
const appUrl = process.env.DATABASE_URL;
if (!sourceUrl || !appUrl) {
  console.error("MIGRATE_DATABASE_URL et DATABASE_URL sont requis (fichier .env).");
  process.exit(1);
}
const source = new URL(sourceUrl);
const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const restoredDb = `zahfit_restauration_${stamp}`;
const dir = process.env.BACKUP_DIR || join(tmpdir(), "zahfit-sauvegardes");
mkdirSync(dir, { recursive: true });
const dumpFile = join(dir, `zahfit-${stamp}.dump`);

const connArgs = (db: string) => [
  "-h", source.hostname,
  "-p", source.port || "5432",
  "-U", decodeURIComponent(source.username),
  "-d", db,
];
const env = { ...process.env, PGPASSWORD: decodeURIComponent(source.password) };
const withDb = (url: string, db: string) => {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
};

const timings: [string, number][] = [];
async function step<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  process.stdout.write(`- ${label}… `);
  const result = await fn();
  const seconds = (performance.now() - t0) / 1000;
  timings.push([label, seconds]);
  console.log(`${seconds.toFixed(1)} s`);
  return result;
}

async function query<T = Record<string, unknown>>(url: string, sql: string): Promise<T[]> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return (await client.query(sql)).rows as T[];
  } finally {
    await client.end();
  }
}

/** Nombre de lignes par table (comptage exact) : la restauration doit être identique. */
async function rowCounts(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const tables = (
      await client.query("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")
    ).rows as { t: string }[];
    const counts: Record<string, number> = {};
    for (const { t } of tables) {
      counts[t] = Number((await client.query(`SELECT count(*)::int AS n FROM "${t}"`)).rows[0].n);
    }
    return counts;
  } finally {
    await client.end();
  }
}

console.log(`ZAHFIT — exercice de restauration (${new Date().toLocaleString("fr-FR", { timeZone: "Africa/Abidjan" })})`);
const t0 = performance.now();
let ok = false;
try {
  await step("Sauvegarde (pg_dump, format compressé)", () =>
    exec(tool("pg_dump"), [...connArgs(source.pathname.slice(1)), "-Fc", "-f", dumpFile], { env }),
  );
  const sizeMb = statSync(dumpFile).size / 1024 / 1024;

  await step("Création de la base de restauration", () => query(sourceUrl, `CREATE DATABASE "${restoredDb}"`));
  await step("Restauration (pg_restore)", () =>
    exec(tool("pg_restore"), [...connArgs(restoredDb), "--exit-on-error", dumpFile], { env }),
  );

  const restoredUrl = withDb(sourceUrl, restoredDb);
  const checks = await step("Vérifications", async () => {
    const before = await rowCounts(sourceUrl);
    const after = await rowCounts(restoredUrl);
    const diffs = Object.keys(before).filter((t) => before[t] !== after[t]);
    const [migrations] = await query<{ n: number }>(
      restoredUrl,
      "SELECT count(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL",
    );
    const [rls] = await query<{ n: number }>(
      restoredUrl,
      `SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relrowsecurity AND c.relforcerowsecurity`,
    );
    const [policies] = await query<{ n: number }>(restoredUrl, "SELECT count(*)::int AS n FROM pg_policies WHERE schemaname = 'public'");
    // RLS effectif : le rôle applicatif, sans contexte, ne voit AUCUN adhérent.
    const [visible] = await query<{ n: number }>(withDb(appUrl, restoredDb), "SELECT count(*)::int AS n FROM members");
    return {
      tables: Object.keys(before).length,
      rows: Object.values(after).reduce((a, b) => a + b, 0),
      members: after.members ?? 0,
      diffs,
      migrations: migrations.n,
      rlsTables: rls.n,
      policies: policies.n,
      visibleWithoutContext: visible.n,
    };
  });

  ok = checks.diffs.length === 0 && checks.visibleWithoutContext === 0 && checks.policies > 0;
  const total = (performance.now() - t0) / 1000;
  console.log("\n| Contrôle | Résultat |\n|---|---|");
  console.log(`| Taille de la sauvegarde | ${sizeMb.toFixed(1)} Mo |`);
  console.log(`| Tables / lignes restaurées | ${checks.tables} / ${checks.rows} (dont ${checks.members} adhérents) |`);
  console.log(`| Écarts de lignes | ${checks.diffs.length ? checks.diffs.join(", ") : "aucun"} |`);
  console.log(`| Migrations appliquées | ${checks.migrations} |`);
  console.log(`| Tables sous RLS forcé / politiques | ${checks.rlsTables} / ${checks.policies} |`);
  console.log(`| Adhérents visibles sans contexte (rôle applicatif) | ${checks.visibleWithoutContext} (attendu : 0) |`);
  console.log(`| Durée totale (RTO mesuré, hors redéploiement) | ${total.toFixed(1)} s |`);
  console.log(`\nSauvegarde : ${dumpFile}`);
} catch (error) {
  console.error("\nÉCHEC :", error instanceof Error ? error.message : error);
} finally {
  if (KEEP) {
    console.log(`Base « ${restoredDb} » conservée.`);
  } else {
    await query(sourceUrl, `DROP DATABASE IF EXISTS "${restoredDb}" WITH (FORCE)`).catch(() => undefined);
    console.log(`Base « ${restoredDb} » supprimée.`);
  }
}
console.log(ok ? "\nRestauration VALIDÉE." : "\nRestauration NON VALIDÉE.");
process.exit(ok ? 0 : 1);
