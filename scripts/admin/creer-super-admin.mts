/**
 * Crée un compte Super Admin ZahDigit — seul moyen d'ouvrir une instance
 * neuve, le seed de démonstration étant refusé en production.
 *
 *   pnpm admin:creer <e-mail> "<Nom>"
 *   (sur le VPS : sudo bash deploy/vps/executer.sh pnpm admin:creer …)
 *
 * Le mot de passe est saisi sans s'afficher et n'apparaît jamais dans la
 * commande (historique du shell, liste des processus). La double
 * authentification est imposée à la première connexion (ENFORCE_2FA).
 * Refuse de toucher un compte existant : ce script ne sert pas à
 * réinitialiser un mot de passe.
 */
import "dotenv/config";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

const MIN_PASSWORD = 12;

function fail(message: string): never {
  console.error(`Refus : ${message}`);
  process.exit(1);
}

/** Lit une ligne au clavier sans l'afficher (mode brut du terminal). */
function askHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) fail("terminal interactif requis pour saisir le mot de passe.");
  return new Promise((resolve, reject) => {
    let value = "";
    const done = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return (done(), resolve(value));
        if (char === "\u0003") return (done(), reject(new Error("Saisie annulée.")));
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    process.stdout.write(prompt);
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}

const [rawEmail, rawName] = process.argv.slice(2);
const email = z.email().safeParse(rawEmail?.trim().toLowerCase());
const name = rawName?.trim();
if (!email.success || !name) fail('usage : pnpm admin:creer <e-mail> "<Nom>"');

const ctx = await auth.$context;
if (await ctx.internalAdapter.findUserByEmail(email.data)) {
  fail(`un compte ${email.data} existe déjà.`);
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
