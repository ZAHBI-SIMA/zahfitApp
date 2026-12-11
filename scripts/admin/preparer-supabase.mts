/**
 * Prépare la base Supabase de production en une commande, depuis votre poste :
 *
 *   pnpm supabase:preparer
 *
 * 1. se connecte avec l'adresse « Session pooler » et le mot de passe de la base
 *    (saisi sans s'afficher, jamais écrit nulle part) ;
 * 2. crée le rôle zahfit_app (soumis au RLS, mot de passe aléatoire) et ferme
 *    les tables à l'API publique de Supabase ;
 * 3. applique les migrations ;
 * 4. vérifie les droits et le RLS ;
 * 5. vérifie que zahfit_app se connecte et ne voit aucune donnée sans contexte ;
 * 6. écrit les variables à saisir dans hPanel dans un fichier HORS du dépôt ;
 * 7. propose de créer le compte Super Admin.
 *
 * Le mot de passe propriétaire ne sert qu'ici : il ne va jamais sur Hostinger.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { appUrl, ownerUrl, parsePoolerUrl, scramVerifier } from "./postgres.mjs";
import { ask, askHidden, fail } from "./terminal.mjs";
import { DOMAIN_PATTERN, productionEnv } from "./variables.mjs";

const TOTAL = 7;
const step = (n: number, text: string) => console.log(`\n[${n}/${TOTAL}] ${text}`);
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const ssl = { rejectUnauthorized: false }; // chiffré ; voir appUrl (sslmode=no-verify)

console.log("ZAHFIT — préparation de la base Supabase de production");
console.log("Dans Supabase : bouton « Connect » → « Session pooler » → copiez l'adresse.\n");

const pooler = parsePoolerUrl(await ask("Adresse Session pooler : "));
if (typeof pooler === "string") fail(pooler);
const password = await askHidden("Mot de passe de la base Supabase (ne s'affiche pas) : ");
if (!password) fail("mot de passe vide.");
const domain = (await ask("Adresse du site, sans https:// (ex. app.zahfit.ci) : "))
  .toLowerCase()
  .replace(/^https?:\/\//, "")
  .replace(/\/.*$/, "");
if (!DOMAIN_PATTERN.test(domain)) fail(`adresse de site invalide : ${domain}`);

step(1, "Connexion à Supabase");
const owner = new pg.Client({
  host: pooler.host,
  port: pooler.port,
  user: pooler.user,
  password,
  database: pooler.database,
  ssl,
  connectionTimeoutMillis: 20_000,
});
try {
  await owner.connect();
} catch (error) {
  fail(`connexion impossible (${errorText(error)}). Vérifiez l'adresse et le mot de passe.`);
}
console.log("    connecté.");

step(2, "Rôle zahfit_app et fermeture de l'API publique");
const roleExists = ((await owner.query("SELECT 1 FROM pg_roles WHERE rolname = 'zahfit_app'")).rowCount ?? 0) > 0;
if (roleExists) {
  const answer = await ask(
    "    Le rôle zahfit_app existe déjà. Lui donner un nouveau mot de passe ?\n" +
      "    (le site devra alors recevoir la nouvelle DATABASE_URL) (o/N) ",
  );
  if (!/^o/i.test(answer)) fail("rien n'a été modifié.");
}
const appPassword = randomBytes(24).toString("hex");
const verifier = scramVerifier(appPassword);
await owner.query(
  roleExists
    ? `ALTER ROLE zahfit_app WITH LOGIN PASSWORD '${verifier}'`
    : `CREATE ROLE zahfit_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${verifier}'`,
);
await owner.query(`GRANT CONNECT ON DATABASE "${pooler.database.replaceAll('"', '""')}" TO zahfit_app`);
// Les comptes et sessions (Better Auth) ne sont pas cloisonnés par salle :
// la clé publique « anon » de Supabase ne doit jamais atteindre ces tables.
await owner.query("ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated");
await owner.query("ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated");
console.log(`    rôle zahfit_app ${roleExists ? "mis à jour" : "créé"}.`);

step(3, "Migrations (création des tables)");
const migrate = spawnSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, MIGRATE_DATABASE_URL: ownerUrl(pooler, password) },
});
if (migrate.status !== 0) {
  fail("les migrations ont échoué (message ci-dessus). Transmettez-le, sans aucun mot de passe.");
}

step(4, "Vérification des droits et du RLS");
await owner.query("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated");
await owner.query("REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated");
const {
  rows: [check],
} = await owner.query<{ public_grants: number; app_super: boolean; app_bypass: boolean; forced: number }>(`
  SELECT
    (SELECT count(*)::int FROM information_schema.role_table_grants
      WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')) AS public_grants,
    (SELECT rolsuper FROM pg_roles WHERE rolname = 'zahfit_app') AS app_super,
    (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'zahfit_app') AS app_bypass,
    (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity) AS forced`);
await owner.end();
console.log(
  `    droits de l'API publique : ${check.public_grants} · zahfit_app superutilisateur : ${check.app_super}` +
    ` · ignore le RLS : ${check.app_bypass} · tables sous RLS forcé : ${check.forced}`,
);
if (check.public_grants !== 0 || check.app_super || check.app_bypass || check.forced < 30) {
  fail("la base n'est pas dans l'état attendu (valeurs ci-dessus). Ne mettez pas le site en ligne.");
}

step(5, "Connexion de l'application (zahfit_app)");
const databaseUrl = appUrl(pooler, appPassword);
let visible: { role: string; members: number } | undefined;
// Le pooler peut mettre quelques secondes à reconnaître un rôle tout neuf.
for (let attempt = 1; attempt <= 6 && !visible; attempt++) {
  const app = new pg.Client({
    host: pooler.host,
    port: pooler.port,
    user: `zahfit_app.${pooler.ref}`,
    password: appPassword,
    database: pooler.database,
    ssl,
    connectionTimeoutMillis: 20_000,
  });
  try {
    await app.connect();
    const { rows } = await app.query<{ role: string; members: number }>(
      "SELECT current_user AS role, (SELECT count(*)::int FROM members) AS members",
    );
    visible = rows[0];
  } catch (error) {
    if (attempt === 6) fail(`zahfit_app ne peut pas se connecter (${errorText(error)}).`);
    await sleep(5_000);
  } finally {
    await app.end().catch(() => {});
  }
}
if (visible?.role !== "zahfit_app" || visible.members !== 0) {
  fail("zahfit_app voit des adhérents sans contexte de salle : le RLS n'est pas actif.");
}
console.log("    connecté en zahfit_app ; aucun adhérent visible sans contexte (RLS actif).");

step(6, "Variables pour hPanel");
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
const envFile = join(homedir(), `zahfit-production-${stamp}.env`);
writeFileSync(envFile, productionEnv(domain, databaseUrl), { mode: 0o600, flag: "wx" });
console.log(`    écrites dans ${envFile}`);

step(7, "Compte Super Admin");
if (/^n/i.test(await ask("    Le créer maintenant ? (O/n) "))) {
  console.log("    ignoré : plus tard, `pnpm admin:creer` avec DATABASE_URL (voir le guide).");
} else {
  const email = await ask("    E-mail : ");
  const name = await ask("    Nom affiché [Équipe ZahDigit] : ", "Équipe ZahDigit");
  // Lancé sans shell : le nom peut contenir des espaces.
  const admin = spawnSync(
    process.execPath,
    ["--import", "tsx", "--conditions=react-server", "scripts/admin/creer-super-admin.mts", email, name],
    { stdio: "inherit", env: { ...process.env, DATABASE_URL: databaseUrl } },
  );
  if (admin.status !== 0) {
    console.log(`    compte non créé. Pour réessayer :\n    pnpm admin:creer ${email} "${name}" "${envFile}"`);
  }
}

console.log(`
Base prête. Il reste, dans hPanel → votre site Node.js :
  1. Variables d'environnement : supprimez celles ajoutées par l'assistant Supabase,
     puis ajoutez chaque ligne CLÉ=valeur du fichier
     ${envFile}
  2. Appliquez, puis redéployez.
  3. Avancé → Tâches Cron : les 4 tâches du guide (CRON_SECRET est dans le fichier).
Rangez ensuite ce fichier dans votre gestionnaire de mots de passe, puis supprimez-le.
Guide : docs/DEPLOIEMENT_HEBERGEMENT_WEB.md`);
