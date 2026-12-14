import { Client } from "pg";

/**
 * Diagnostic écrit dans le journal au démarrage du serveur de production.
 *
 * L'hébergement Web n'offre ni terminal ni accès à la base : le journal du
 * site est le seul endroit où lire ce qui ne va pas. On y écrit donc, en clair,
 * les variables absentes, les adresses de base connues pour échouer, puis le
 * résultat d'une vraie connexion. Jamais de mot de passe ni de secret : seuls
 * le rôle, l'hôte, le port et le nom de la base sont affichés.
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

const SONDE_TIMEOUT_MS = 10_000;

export function diagnosticDemarrage(): void {
  const manquantes = VARIABLES_REQUISES.filter((nom) => !process.env[nom]?.trim());
  if (manquantes.length > 0) {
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

  const url = process.env.DATABASE_URL?.trim();
  if (!url) return;
  for (const probleme of problemesAdresse(url)) console.error(`⨯ ZAHFIT, DATABASE_URL : ${probleme}`);
  // Sans attendre : le site démarre pendant que la sonde travaille.
  void sonderBase(url);
}

/** Erreurs de configuration connues, repérables sans se connecter. */
export function problemesAdresse(url: string): string[] {
  let adresse: URL;
  try {
    adresse = new URL(url);
  } catch {
    return ["adresse illisible : elle doit commencer par postgresql://"];
  }
  if (adresse.protocol !== "postgresql:" && adresse.protocol !== "postgres:") {
    return [
      `ce n'est pas une adresse de base (elle commence par ${adresse.protocol}//) : c'est sans doute l'URL du projet Supabase. ` +
        "Il faut l'adresse du Session pooler pour le rôle zahfit_app, écrite par pnpm supabase:preparer.",
    ];
  }
  const problemes: string[] = [];
  const role = decodeURIComponent(adresse.username);
  if (!role) problemes.push("aucun rôle avant le @ : ZAHFIT se connecte avec zahfit_app.<ref>.");
  if (/^[a-z0-9]+\.supabase\.co$/.test(adresse.hostname)) {
    problemes.push(
      `${adresse.hostname} est l'adresse de l'API Supabase, pas celle de la base. ` +
        "Utilisez le Session pooler (….pooler.supabase.com, port 5432), écrit par pnpm supabase:preparer.",
    );
  }
  if (/^db\.[^.]+\.supabase\.co$/.test(adresse.hostname)) {
    problemes.push(
      "connexion directe Supabase (db.<ref>.supabase.co) : IPv6 uniquement, injoignable depuis l'hébergement Web. " +
        "Utilisez le Session pooler (….pooler.supabase.com, port 5432).",
    );
  }
  if (adresse.port === "6543") {
    problemes.push(
      "port 6543 = pooler en mode transaction, incompatible avec le contexte de sécurité de ZAHFIT. " +
        "Utilisez le port 5432 (Session pooler).",
    );
  }
  if (role === "postgres" || role.startsWith("postgres.")) {
    problemes.push(
      "rôle propriétaire « postgres » : il contourne la sécurité RLS entre salles. " +
        "ZAHFIT doit se connecter avec zahfit_app (pnpm supabase:preparer).",
    );
  }
  return problemes;
}

/** Vraie connexion, avec un délai : « joignable en X ms » ou la cause de l'échec. */
async function sonderBase(url: string): Promise<void> {
  const cible = decrireCible(url);
  const client = new Client({ connectionString: url, connectionTimeoutMillis: SONDE_TIMEOUT_MS });
  const debut = Date.now();
  try {
    await client.connect();
    const { rows } = await client.query<{ role: string }>("SELECT current_user AS role");
    console.log(`✓ ZAHFIT : base joignable en ${Date.now() - debut} ms (${cible}, rôle ${rows[0]?.role}).`);
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    console.error(
      `⨯ ZAHFIT : base injoignable après ${Date.now() - debut} ms (${cible}) : ${[code, message].filter(Boolean).join(" ")}`,
    );
    // Adresse fautive (signalée plus haut) : la piste réseau serait trompeuse.
    const piste = problemesAdresse(url).length > 0 ? "corrigez d'abord DATABASE_URL (voir ci-dessus)." : pisteDepannage(code, message);
    if (piste) console.error(`  Piste : ${piste}`);
  } finally {
    await client.end().catch(() => {});
  }
}

function pisteDepannage(code: string | undefined, message = ""): string | null {
  if (code === "28P01" || /password authentication failed/i.test(message)) {
    return "mot de passe refusé : DATABASE_URL ne correspond pas au rôle zahfit_app. Relancez pnpm supabase:preparer.";
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "hôte inconnu : vérifiez l'adresse copiée depuis Supabase.";
  if (code === "ENETUNREACH" || code === "EHOSTUNREACH") {
    return "réseau injoignable (souvent l'IPv6 de la connexion directe) : utilisez le Session pooler.";
  }
  if (code === "ETIMEDOUT" || /timeout/i.test(message)) {
    return "aucune réponse : le port sortant 5432 est peut-être bloqué. Demandez au support Hostinger de l'ouvrir vers pooler.supabase.com.";
  }
  if (code === "ECONNREFUSED") return "connexion refusée : vérifiez l'hôte et le port (5432).";
  return null;
}

function decrireCible(url: string): string {
  try {
    const adresse = new URL(url);
    return `${decodeURIComponent(adresse.username)}@${adresse.hostname}:${adresse.port || "5432"}${adresse.pathname}`;
  } catch {
    return "adresse illisible";
  }
}
