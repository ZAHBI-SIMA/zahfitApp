import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Chiffrement des secrets des salles (clés d'API) : AES-256-GCM, clé HORS de
 * la base (INTEGRATIONS_KEY, 32 octets en base64). Le « contexte » (salle et
 * type de clé) est authentifié : une valeur recopiée sur une autre salle ne
 * se déchiffre pas.
 */
function key(): Buffer {
  const raw = process.env.INTEGRATIONS_KEY?.trim();
  if (raw) {
    const buffer = Buffer.from(raw, "base64");
    if (buffer.length !== 32) throw new Error("INTEGRATIONS_KEY doit contenir 32 octets en base64.");
    return buffer;
  }
  if (process.env.NODE_ENV === "production") throw new Error("INTEGRATIONS_KEY doit être défini en production.");
  return createHash("sha256").update(`dev-integrations:${process.env.BETTER_AUTH_SECRET ?? "zahfit"}`).digest();
}

export function encryptSecret(plain: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1:${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")}`;
}

export function decryptSecret(sealed: string, context: string): string {
  const [version, payload] = sealed.split(":");
  if (version !== "v1" || !payload) throw new Error("Secret chiffré illisible.");
  const bytes = Buffer.from(payload, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}

/** « ••••1234 » : assez pour reconnaître une clé, jamais pour s'en servir. */
export const maskSecret = (value: string) => `••••${value.slice(-4)}`;
