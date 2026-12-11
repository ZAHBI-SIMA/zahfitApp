/**
 * Crée un compte Super Admin ZahDigit — seul moyen d'ouvrir une instance
 * neuve, le seed de démonstration étant refusé en production.
 *
 *   pnpm admin:creer <e-mail> "<Nom>" [fichier-variables.env]
 *   (sur le VPS : sudo bash deploy/vps/executer.sh pnpm admin:creer …)
 *
 * Hébergement Web : lancé depuis votre ordinateur, avec en 3e argument le
 * fichier écrit par `pnpm supabase:preparer`. Sans ce fichier, la base visée
 * est celle du .env de développement ; elle est toujours affichée (sans mot
 * de passe) et doit être confirmée avant toute création.
 *
 * Le mot de passe est saisi sans s'afficher et n'apparaît jamais dans la
 * commande (historique du shell, liste des processus). La double
 * authentification est imposée à la première connexion (ENFORCE_2FA).
 * Refuse de toucher un compte existant : ce script ne sert pas à
 * réinitialiser un mot de passe.
 */
import { existsSync } from "node:fs";
import { config } from "dotenv";
import { z } from "zod";
import { ask, askHidden, fail } from "./terminal.mjs";

const MIN_PASSWORD = 12;

const [rawEmail, rawName, envFile] = process.argv.slice(2);
const email = z.email().safeParse(rawEmail?.trim().toLowerCase());
const name = rawName?.trim();
if (!email.success || !name) fail('usage : pnpm admin:creer <e-mail> "<Nom>" [fichier-variables.env]');

if (envFile) {
  if (!existsSync(envFile)) fail(`fichier introuvable : ${envFile}`);
  // Les variables de production l'emportent sur le .env de développement.
  config({ path: envFile, override: true, quiet: true });
} else {
  config({ quiet: true });
}

console.log(`Base visée : ${describeTarget(process.env.DATABASE_URL)}`);
if ((await ask("Créer le Super Admin dans cette base ? (oui/non) ")).toLowerCase() !== "oui") {
  fail("création annulée.");
}

// Chargés après les variables : lib/db lit DATABASE_URL dès son import.
const { auth } = await import("@/lib/auth");
const { prisma } = await import("@/lib/db");

const ctx = await auth.$context;
if (await ctx.internalAdapter.findUserByEmail(email.data)) {
  fail(`un compte ${email.data} existe déjà dans cette base.`);
}

const password = await askHidden(`Mot de passe (${MIN_PASSWORD} caractères minimum) : `);
if (password.length < MIN_PASSWORD) fail(`mot de passe trop court (${MIN_PASSWORD} caractères minimum).`);
if ((await askHidden("Confirmation : ")) !== password) fail("les deux saisies diffèrent.");

const user = await ctx.internalAdapter.createUser(
  { email: email.data, name, emailVerified: true, platformRole: "SUPER_ADMIN" },
  { method: "admin" },
);
await ctx.internalAdapter.linkAccount({
  userId: user.id,
  providerId: "credential",
  accountId: user.id,
  password: await ctx.password.hash(password),
});

console.log(`Super Admin créé : ${email.data}. Connectez-vous pour activer la double authentification.`);
await prisma.$disconnect();
process.exit(0);

/** « rôle sur hôte:port/base », sans le mot de passe. */
function describeTarget(url: string | undefined): string {
  if (!url) fail("DATABASE_URL absente : indiquez le fichier de variables de production en 3e argument.");
  try {
    const parsed = new URL(url);
    return `${decodeURIComponent(parsed.username)} sur ${parsed.hostname}:${parsed.port || "5432"}${parsed.pathname}`;
  } catch {
    return fail("DATABASE_URL illisible.");
  }
}
