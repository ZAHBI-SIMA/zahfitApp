/**
 * Contrôle au démarrage du serveur de production : nomme les variables
 * d'environnement indispensables qui manquent.
 *
 * Sans DATABASE_URL, une page dynamique échoue en plein envoi : Next répond
 * 200 avec un corps vide et journalise seulement « failed to pipe response ».
 * La vraie cause est rangée dans `cause`, que le journal de l'hébergeur
 * n'affiche pas. Ce message, lui, apparaît dès le lancement.
 *
 * Le serveur démarre quand même : un arrêt ferait redémarrer l'application en
 * boucle chez l'hébergeur, sans rien de plus lisible. Seuls les noms sont
 * affichés, jamais les valeurs.
 */
const VARIABLES_REQUISES = [
  "DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "APP_URL",
  "CRON_SECRET",
  "ACCESS_QR_SECRET",
  "INTEGRATIONS_KEY",
  "MESSAGING_SECRET",
] as const;

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production") return;
  // La compilation tourne volontairement sans base (voir lib/db.ts).
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const manquantes = VARIABLES_REQUISES.filter((nom) => !process.env[nom]?.trim());
  if (manquantes.length === 0) return;

  console.error(
    [
      "",
      "⨯ ZAHFIT ne peut pas fonctionner : variables d'environnement manquantes.",
      ...manquantes.map((nom) => `    - ${nom}`),
      "  Ajoutez-les dans hPanel (Node.js → Variables d'environnement), puis redéployez.",
      "  Elles sont générées par « pnpm supabase:preparer » (docs/DEPLOIEMENT_HEBERGEMENT_WEB.md).",
      "",
    ].join("\n"),
  );
}
