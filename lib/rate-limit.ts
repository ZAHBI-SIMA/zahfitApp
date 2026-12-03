import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";

/**
 * Limitation des parcours PUBLICS (sans compte) : inscription en ligne,
 * renouvellement. La connexion est déjà limitée par Better Auth (lib/auth.ts).
 *
 * Réutilise la table `rate_limits` de Better Auth (clés préfixées « zf: »),
 * en fenêtre fixe : `last_request` y désigne le DÉBUT de la fenêtre.
 * Stockée en base, la limite tient même avec plusieurs instances du serveur.
 *
 * Aucune donnée personnelle en clair : l'adresse IP ou le téléphone sont
 * hachés avec le secret de l'application avant d'être utilisés comme clé.
 */

export type RateLimitRule = { limit: number; windowSeconds: number };

export const PUBLIC_LIMITS = {
  /** Inscriptions en ligne par adresse IP (un club, un cybercafé : marge large). */
  signupPerIp: { limit: 20, windowSeconds: 3600 },
  /** Inscriptions en ligne par numéro de téléphone et par salle. */
  signupPerPhone: { limit: 5, windowSeconds: 3600 },
  /** Ouvertures de paiement depuis un lien de renouvellement, par adresse IP. */
  renewalPerIp: { limit: 30, windowSeconds: 3600 },
  /** Souscriptions d'une salle (un e-mail part à chaque fois) : par connexion, par adresse, et au total par jour. */
  saasSignupPerIp: { limit: 5, windowSeconds: 3600 },
  saasSignupPerEmail: { limit: 3, windowSeconds: 3600 },
  saasSignupGlobal: { limit: 200, windowSeconds: 86_400 },
  /** Activations d'un lien de souscription, par adresse IP. */
  saasActivationPerIp: { limit: 20, windowSeconds: 3600 },
} as const satisfies Record<string, RateLimitRule>;

export function fingerprint(value: string): string {
  const secret = process.env.BETTER_AUTH_SECRET ?? "zahfit";
  return createHash("sha256").update(`${secret}:${value}`).digest("hex").slice(0, 32);
}

/**
 * Adresse du client. Derrière un proxy de confiance (Vercel, Nginx), la
 * première adresse de X-Forwarded-For est celle du client ; sans proxy,
 * cet en-tête peut être forgé : la limite par téléphone reste alors la
 * protection principale.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "inconnue";
}

/**
 * Compte un appel. Renvoie `allowed: false` au-delà de la limite. Une seule
 * requête SQL atomique : deux appels simultanés ne peuvent pas passer tous
 * les deux sur la dernière place.
 */
export async function consumeRateLimit(key: string, rule: RateLimitRule, nowMs = Date.now()) {
  const windowMs = rule.windowSeconds * 1000;
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits (id, key, count, last_request)
    VALUES (${randomUUID()}, ${`zf:${key}`}, 1, ${BigInt(nowMs)})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.last_request <= ${BigInt(nowMs - windowMs)} THEN 1 ELSE rate_limits.count + 1 END,
      last_request = CASE WHEN rate_limits.last_request <= ${BigInt(nowMs - windowMs)}
                          THEN ${BigInt(nowMs)} ELSE rate_limits.last_request END
    RETURNING count`;
  // Ménage au fil de l'eau (≈ 1 appel sur 50) : fenêtres expirées depuis plus d'un jour.
  if (Math.random() < 0.02) {
    await prisma.$executeRaw`
      DELETE FROM rate_limits WHERE key LIKE 'zf:%' AND last_request < ${BigInt(nowMs - 86_400_000)}`;
  }
  const count = Number(row.count);
  return { allowed: count <= rule.limit, remaining: Math.max(0, rule.limit - count) };
}

export const TOO_MANY_ATTEMPTS = "Trop de tentatives depuis cette connexion. Réessayez dans une heure, ou adressez-vous à l'accueil.";
