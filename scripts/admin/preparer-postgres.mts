/**
 * Prépare une base PostgreSQL « standard » (Google Cloud SQL, serveur dédié…) en une
 * commande, depuis votre poste :
 *
 *   pnpm db:preparer
 *
 * 1. se connecte avec le compte administrateur de la base (mot de passe saisi sans
 *    s'afficher, jamais écrit nulle part) ;
 * 2. crée le rôle zahfit_app (soumis au RLS, mot de passe aléatoire) ;
 * 3. applique les migrations ;
 * 4. vérifie le RLS et les droits ;
 * 5. vérifie que zahfit_app se connecte et ne voit aucune donnée sans contexte ;
 * 6. écrit les variables du site dans un fichier HORS du dépôt ;
 * 7. propose de créer le compte Super Admin.
 *
 * Le mot de passe administrateur ne sert qu'ici : il ne va jamais sur le serveur du site.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { appUrlFor, ownerUrlFor, quoteIdent, scramVerifier } from "./postgres.mjs";
import { ask, askHidden, fail } from "./terminal.mjs";
import { DOMAIN_PATTERN, productionEnv } from "./variables.mjs";

const TOTAL = 7;
const step = (n: number, text: string) => console.log(`\n[${n}/${TOTAL}] ${text}`);
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

console.log("ZAHFIT — préparation d'une base PostgreSQL (Google Cloud SQL ou autre)");
console.log("Il faut une instance PostgreSQL, une base vide et un compte administrateur (voir le guide).\n");

const host = (await ask("Adresse (IP ou nom) de l'instance : ")).trim();
if (!/^[a-zA-Z0-9.:_-]+$/.test(host)) fail("adresse invalide.");
const port = Number(await ask("Port [5432] : ", "5432"));
if (!Number.isInteger(port) || port < 1 || port > 65535) fail("port invalide.");
const adminUser = (await ask("Compte administrateur [postgres] : ", "postgres")).trim();
const database = (await ask("Nom de la base [zahfit] : ", "zahfit")).trim();
if (!/^[a-zA-Z0-9_]+$/.test(database)) fail("nom de base invalide (lettres, chiffres et _ seulement).");
// On chiffre toujours, sauf essai local explicite.
const chiffre = !/^n/i.test(await ask("Connexion chiffrée (TLS) ? [O/n] : ", "o"));
const password = await askHidden("Mot de passe de l'administrateur (ne s'affiche pas) : ");
if (!password) fail("mot de passe vide.");
const domain = (await ask("Adresse du site, sans https:// (ex. app.zahfit.ci) : "))
  .toLowerCase()
  .replace(/^https?:\/\//, "")
  .replace(/\/.*$/, "");
if (!DOMAIN_PATTERN.test(domain)) fail(`adresse de site invalide : ${domain}`);

const cible = { host, port, user: adminUser, database };
const ssl = chiffre ? { rejectUnauthorized: false } : false; // chiffré ; certificat privé de Google

step(1, "Connexion à la base");
const owner = new pg.Client({ host, port, user: adminUser, password, database, ssl, connectionTimeoutMillis: 20_000 });
try {
  await owner.connect();
} catch (error) {
  fail(
    `connexion impossible (${errorText(error)}). Vérifiez l'adresse, le mot de passe et que votre adresse IP ` +
      "est autorisée dans « Réseaux autorisés » de l'instance.",
  );
}
const {
  rows: [admin],
} = await owner.query<{ can_create_role: boolean; bypass: boolean }>(
  "SELECT (rolcreaterole OR rolsuper) AS can_create_role, (rolbypassrls OR rolsuper) AS bypass FROM pg_roles WHERE rolname = current_user",
);
if (!admin?.can_create_role) {
  fail(`le compte « ${adminUser} » ne peut pas créer de rôle : utilisez le compte administrateur de l'instance.`);
}
console.log(`    connecté (${adminUser}@${host}:${port}/${database}).`);
if (!admin.bypass) {
  console.log(
    "    Attention : ce compte n'ignore pas le RLS ; une sauvegarde par pg_dump serait vide.\n" +
      "    Les sauvegardes automatiques de Cloud SQL ne sont pas concernées.",
  );
}

step(2, "Rôle zahfit_app");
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
await owner.query(`GRANT CONNECT ON DATABASE ${quoteIdent(database)} TO zahfit_app`);
console.log(`    rôle zahfit_app ${roleExists ? "mis à jour" : "créé"}.`);

step(3, "Migrations (création des tables)");
const migrate = spawnSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, MIGRATE_DATABASE_URL: ownerUrlFor(cible, password, chiffre) },
});
if (migrate.status !== 0) {
  fail("les migrations ont échoué (message ci-dessus). Transmettez-le, sans aucun mot de passe.");
}

step(4, "Vérification du RLS et des droits");
const {
  rows: [check],
} = await owner.query<{ app_super: boolean; app_bypass: boolean; forced: number }>(`
  SELECT
    (SELECT rolsuper FROM pg_roles WHERE rolname = 'zahfit_app') AS app_super,
    (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'zahfit_app') AS app_bypass,
    (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity) AS forced`);
await owner.end();
console.log(
  `    zahfit_app superutilisateur : ${check.app_super} · ignore le RLS : ${check.app_bypass}` +
    ` · tables sous RLS forcé : ${check.forced}`,
);
if (check.app_super || check.app_bypass || check.forced < 30) {
  fail("la base n'est pas dans l'état attendu (valeurs ci-dessus). Ne mettez pas le site en ligne.");
}

step(5, "Connexion de l'application (zahfit_app)");
const app = new pg.Client({
  host,
  port,
  user: "zahfit_app",
  password: appPassword,
  database,
  ssl,
  connectionTimeoutMillis: 20_000,
});
let visible: { role: string; members: number } | undefined;
try {
  await app.connect();
  const { rows } = await app.query<{ role: string; members: number }>(
    "SELECT current_user AS role, (SELECT count(*)::int FROM members) AS members",
  );
  visible = rows[0];
} catch (error) {
  fail(`zahfit_app ne peut pas se connecter (${errorText(error)}).`);
} finally {
  await app.end().catch(() => {});
}
if (visible?.role !== "zahfit_app" || visible.members !== 0) {
  fail("zahfit_app voit des adhérents sans contexte de salle : le RLS n'est pas actif.");
}
console.log("    connecté en zahfit_app ; aucun adhérent visible sans contexte (RLS actif).");

step(6, "Variables du site");
const databaseUrl = appUrlFor(cible, appPassword, chiffre);
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
const envFile = join(homedir(), `zahfit-production-${stamp}.env`);
writeFileSync(envFile, productionEnv(domain, databaseUrl), { mode: 0o600, flag: "wx" });
console.log(`    écrites dans ${envFile}`);

step(7, "Compte Super Admin");
if (/^n/i.test(await ask("    Le créer maintenant ? (O/n) "))) {
  console.log('    ignoré : plus tard, `pnpm admin:creer <e-mail> "<Nom>" <fichier.env>` (voir le guide).');
} else {
  const email = await ask("    E-mail : ");
  const name = await ask("    Nom affiché [Équipe ZahDigit] : ", "Équipe ZahDigit");
  // Lancé sans shell : le nom peut contenir des espaces.
  const adminResult = spawnSync(
    process.execPath,
    ["--import", "tsx", "--conditions=react-server", "scripts/admin/creer-super-admin.mts", email, name],
    { stdio: "inherit", env: { ...process.env, DATABASE_URL: databaseUrl } },
  );
  if (adminResult.status !== 0) {
    console.log(`    compte non créé. Pour réessayer :\n    pnpm admin:creer ${email} "${name}" "${envFile}"`);
  }
}

console.log(`
Base prête. Il reste :
  1. À copier ${envFile}
     sur le VPS, sous le nom /srv/zahfit/zahfit.env (guide : docs/DEPLOIEMENT_CLOUDSQL.md).
  2. À autoriser l'adresse IP du VPS dans « Réseaux autorisés » de l'instance Cloud SQL.
Rangez ensuite ce fichier dans votre gestionnaire de mots de passe, puis supprimez-le de votre poste.`);
