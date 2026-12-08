/**
 * Affiche les variables de production à saisir dans hPanel (hébergement Web
 * Hostinger), avec des secrets neufs tirés au hasard.
 *
 *   pnpm variables:production app.zahfit.ci
 *
 * Rien n'est écrit sur le disque : les secrets ne passent que par l'écran,
 * puis par votre gestionnaire de mots de passe. Relancer la commande produit
 * d'AUTRES secrets : ne la relancez pas une fois la production ouverte
 * (QR d'entrée, sessions et clés des salles seraient invalidés).
 */
import { randomBytes } from "node:crypto";

const domain = process.argv[2]?.trim().toLowerCase();
if (!domain || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(domain)) {
  console.error("Usage : pnpm variables:production <domaine>   (ex. app.zahfit.ci, sans https://)");
  process.exit(1);
}

const hex = (bytes = 32) => randomBytes(bytes).toString("hex");

const variables: [string, string][] = [
  // À compléter avec l'adresse « Session pooler » de Supabase (rôle zahfit_app).
  // sslmode=no-verify : connexion chiffrée sur Internet ; le certificat du
  // pooler Supabase n'est pas signé par une autorité publique.
  [
    "DATABASE_URL",
    "postgresql://zahfit_app.<REF_PROJET>:<MOT_DE_PASSE_ZAHFIT_APP>@<HOTE_POOLER>:5432/postgres?sslmode=no-verify",
  ],
  ["BETTER_AUTH_SECRET", hex()],
  ["BETTER_AUTH_URL", `https://${domain}`],
  ["APP_URL", `https://${domain}`],
  ["ENFORCE_2FA", "true"],
  ["CRON_SECRET", hex()],
  ["ACCESS_QR_SECRET", hex()],
  // lib/secrets.ts attend exactement 32 octets en base64.
  ["INTEGRATIONS_KEY", randomBytes(32).toString("base64")],
  ["MESSAGING_SECRET", hex()],
  ["WHATSAPP_VERIFY_TOKEN", hex(16)],
  ["WHATSAPP_API_VERSION", "v21.0"],
  ["WHATSAPP_TEMPLATE_LANGUAGE", "fr"],
  ["WHATSAPP_COST_XOF", "25"],
  ["SMS_COST_XOF", "20"],
  ["ZAHDIGIT_LEGAL", "ZahDigit — Abidjan, Côte d'Ivoire"],
  ["MAIL_FROM", `ZAHFIT <no-reply@${domain}>`],
];

console.log("# Variables de production ZAHFIT — à saisir dans hPanel → Variables d'environnement.");
console.log("# Copiez aussi ce bloc dans votre gestionnaire de mots de passe : hPanel n'en garde pas d'historique.");
console.log("# Ne jamais le committer, ni l'envoyer par e-mail ou messagerie.\n");
for (const [key, value] of variables) console.log(`${key}=${value}`);
console.log("\n# À ajouter vous-même quand vous les aurez : RESEND_API_KEY, SUPPORT_EMAIL,");
console.log("# WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET.");
console.log("# PAYMENT_PROVIDER reste absent : le simulateur est refusé en production.");
