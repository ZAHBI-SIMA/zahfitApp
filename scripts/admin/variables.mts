/** Variables de production pour l'hébergement Web Hostinger, avec des secrets neufs. */
import { randomBytes } from "node:crypto";

export const DOMAIN_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

/** Emplacement à remplir à la main quand la base n'est pas encore préparée. */
export const DATABASE_URL_PLACEHOLDER =
  "postgresql://zahfit_app.<REF_PROJET>:<MOT_DE_PASSE_ZAHFIT_APP>@<HOTE_POOLER>:5432/postgres?sslmode=no-verify";

const hex = (bytes = 32) => randomBytes(bytes).toString("hex");

/** Contenu au format .env (CLÉ=valeur), commentaires compris. */
export function productionEnv(domain: string, databaseUrl = DATABASE_URL_PLACEHOLDER): string {
  const variables: [string, string][] = [
    // Rôle zahfit_app, soumis au RLS. sslmode=no-verify : connexion chiffrée ;
    // le certificat du pooler Supabase n'est pas signé par une autorité publique.
    ["DATABASE_URL", databaseUrl],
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
  return [
    "# Variables de production ZAHFIT — à saisir dans hPanel → Variables d'environnement.",
    "# Rangez ce bloc dans votre gestionnaire de mots de passe : hPanel n'en garde pas d'historique.",
    "# Ne jamais le committer, ni l'envoyer par e-mail ou messagerie.",
    "",
    ...variables.map(([key, value]) => `${key}=${value}`),
    "",
    "# À ajouter vous-même quand vous les aurez : RESEND_API_KEY, SUPPORT_EMAIL,",
    "# WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET.",
    "# PAYMENT_PROVIDER reste absent : le simulateur est refusé en production.",
    "",
  ].join("\n");
}
