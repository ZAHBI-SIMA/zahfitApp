/** Outils PostgreSQL / Supabase des scripts d'administration. */
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";

export type Pooler = { user: string; ref: string; host: string; port: number; database: string };

/**
 * Lit l'adresse « Session pooler » copiée depuis Supabase (le mot de passe,
 * souvent « [YOUR-PASSWORD] », est ignoré : il est demandé à part).
 * Renvoie un message d'erreur en clair si l'adresse ne convient pas.
 */
export function parsePoolerUrl(raw: string): Pooler | string {
  const match = /^postgres(?:ql)?:\/\/([^:@/\s]+)(?::[^@\s]*)?@([^:/?\s]+):(\d+)\/([^?\s]+)/.exec(raw.trim());
  if (!match) return "adresse illisible : copiez-la depuis Supabase → Connect → Session pooler.";
  const [, user, host, port, database] = match;
  const ref = /^postgres\.([a-z0-9]+)$/.exec(user)?.[1];
  if (!host.endsWith(".pooler.supabase.com")) {
    return "ce n'est pas l'adresse « Session pooler » (l'adresse « Direct connection » ne fonctionne qu'en IPv6).";
  }
  if (port !== "5432") return "le port 6543 est celui du « Transaction pooler » : prenez « Session pooler » (port 5432).";
  if (!ref) return "l'utilisateur doit être postgres.<référence du projet> : copiez l'adresse « Session pooler ».";
  return { user, ref, host, port: Number(port), database };
}

/** Adresse du propriétaire, pour `prisma migrate deploy` (chiffrée). */
export const ownerUrl = (p: Pooler, password: string) =>
  `postgresql://${p.user}:${encodeURIComponent(password)}@${p.host}:${p.port}/${p.database}` +
  "?sslmode=require&sslaccept=accept_invalid_certs";

/** Adresse de l'application (rôle zahfit_app, soumis au RLS). */
export const appUrl = (p: Pooler, password: string) =>
  `postgresql://zahfit_app.${p.ref}:${encodeURIComponent(password)}@${p.host}:${p.port}/${p.database}?sslmode=no-verify`;

/** Un PostgreSQL « standard » (Cloud SQL, serveur dédié…), sans pooler Supabase. */
export type Cible = { host: string; port: number; user: string; database: string };

/** Chiffré (Cloud SQL impose TLS, certificat non vérifié) ou, pour un essai local seulement, en clair. */
const TLS = { owner: "?sslmode=require&sslaccept=accept_invalid_certs", app: "?sslmode=no-verify" };
const CLAIR = { owner: "?sslmode=disable", app: "?sslmode=disable" };

export const ownerUrlFor = (c: Cible, password: string, chiffre: boolean) =>
  `postgresql://${encodeURIComponent(c.user)}:${encodeURIComponent(password)}@${c.host}:${c.port}/${c.database}` +
  (chiffre ? TLS : CLAIR).owner;

export const appUrlFor = (c: Cible, password: string, chiffre: boolean) =>
  `postgresql://zahfit_app:${encodeURIComponent(password)}@${c.host}:${c.port}/${c.database}` + (chiffre ? TLS : CLAIR).app;

/** Nom de base ou de rôle entre guillemets, pour une instruction SQL. */
export const quoteIdent = (name: string) => `"${name.replaceAll('"', '""')}"`;

/**
 * Empreinte SCRAM-SHA-256 au format de PostgreSQL (comme `\password` de psql) :
 * le mot de passe en clair n'est jamais envoyé à la base, donc jamais écrit
 * dans ses journaux.
 */
export function scramVerifier(password: string, salt = randomBytes(16), iterations = 4096): string {
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  const b64 = (buffer: Buffer) => buffer.toString("base64");
  return `SCRAM-SHA-256$${iterations}:${b64(salt)}$${b64(storedKey)}:${b64(serverKey)}`;
}
