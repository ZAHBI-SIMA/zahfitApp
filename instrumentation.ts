/**
 * Démarrage du serveur de production : diagnostic écrit dans le journal
 * (variables manquantes, adresse de base suspecte, connexion réelle).
 * Voir lib/diagnostic-demarrage.ts.
 *
 * Le serveur démarre quand même : un arrêt ferait redémarrer l'application en
 * boucle chez l'hébergeur, sans rien de plus lisible.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production") return;
  // La compilation tourne volontairement sans base (voir lib/db.ts).
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  // Import dynamique : `pg` n'est chargé que dans le runtime Node.
  const { diagnosticDemarrage } = await import("./lib/diagnostic-demarrage");
  diagnosticDemarrage();
}
