import { audit } from "@/lib/audit";
import { withDbContext, type Tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/secrets";
import { providersFor, type IntegrationKind } from "@/modules/integrations/catalog";
import { createSmsProvider } from "@/modules/integrations/sms";
import { createWaveProvider, type WaveCredentials } from "@/modules/integrations/wave";
import { sandboxSmsProvider, type MessagingProvider } from "@/modules/messaging/providers";
import { getProvider, type PaymentProvider } from "@/modules/payments/providers";

/**
 * Prestataires propres à une salle. Sans configuration : paiement en ligne et
 * SMS DÉSACTIVÉS pour la salle (aucun repli sur le compte ZahDigit). Le
 * simulateur n'existe qu'en développement.
 */

type Actor = { tenantId: string; userId: string };

const context = (tenantId: string, kind: IntegrationKind) => `${tenantId}:${kind}`;
export const sandboxAllowed = () => process.env.NODE_ENV !== "production";

const open = (tenantId: string, kind: IntegrationKind, sealed: string): Record<string, string> =>
  JSON.parse(decryptSecret(sealed, context(tenantId, kind)));

/** Null si illisible (clé de chiffrement changée) : les écrans demandent alors une nouvelle saisie. */
function tryOpen(tenantId: string, kind: IntegrationKind, sealed: string) {
  try {
    return open(tenantId, kind, sealed);
  } catch {
    return null;
  }
}

/**
 * Enregistre la configuration. Un champ secret laissé vide conserve la valeur
 * existante (même fournisseur) : les secrets ne sont jamais renvoyés au
 * formulaire.
 */
export async function saveIntegration(
  tx: Tx,
  actor: Actor,
  kind: IntegrationKind,
  provider: string,
  values: Record<string, string>,
) {
  const where = { tenantId_kind: { tenantId: actor.tenantId, kind } };
  const existing = await tx.tenantIntegration.findUnique({ where });
  let credentials: string | null = null;
  let hint: string | null = null;

  if (provider === "sandbox") {
    if (!sandboxAllowed()) throw new BusinessError("Le simulateur n'existe qu'en développement.", "provider");
  } else {
    const definitions = providersFor(kind);
    if (!Object.hasOwn(definitions, provider)) throw new BusinessError("Choisissez un fournisseur.", "provider");
    const { fields } = definitions[provider];
    const previous =
      (existing?.provider === provider && existing.credentials
        ? tryOpen(actor.tenantId, kind, existing.credentials)
        : null) ?? {};
    const stored: Record<string, string> = {};
    for (const field of fields) {
      let value = (values[field.name] ?? "").trim();
      if (field.name === "baseUrl") value = value.replace(/^https:\/\//i, "").replace(/\/+$/, "").toLowerCase();
      if (!value && field.secret) value = previous[field.name] ?? "";
      if (!value) {
        if (field.optional) continue;
        throw new BusinessError(`${field.label} est obligatoire.`, field.name);
      }
      if (field.pattern && !field.pattern.test(value)) {
        throw new BusinessError(`${field.label} : format invalide.`, field.name);
      }
      stored[field.name] = value;
    }
    credentials = encryptSecret(JSON.stringify(stored), context(actor.tenantId, kind));
    const secretField = fields.find((f) => f.secret);
    hint = secretField ? maskSecret(stored[secretField.name]) : null;
  }

  await tx.tenantIntegration.upsert({
    where,
    create: { tenantId: actor.tenantId, kind, provider, credentials, hint, updatedById: actor.userId },
    update: { provider, credentials, hint, updatedById: actor.userId },
  });
  await audit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "tenant.integration.save",
    entityType: "tenant_integration",
    entityId: actor.tenantId,
    after: { kind, provider },
  });
}

export async function removeIntegration(tx: Tx, actor: Actor, kind: IntegrationKind) {
  const { count } = await tx.tenantIntegration.deleteMany({ where: { tenantId: actor.tenantId, kind } });
  if (!count) return;
  await audit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "tenant.integration.remove",
    entityType: "tenant_integration",
    entityId: actor.tenantId,
    after: { kind },
  });
}

/** Pour les paramètres : fournisseur et rappel masqué ; seuls les champs non secrets sont réaffichables. */
export async function integrationSummaries(tx: Tx, tenantId: string) {
  const rows = await tx.tenantIntegration.findMany({ where: { tenantId } });
  return rows.map((row) => {
    const definitions = providersFor(row.kind);
    const all = row.credentials ? tryOpen(tenantId, row.kind, row.credentials) : {};
    const fields = Object.hasOwn(definitions, row.provider) ? definitions[row.provider].fields : [];
    return {
      kind: row.kind,
      provider: row.provider,
      hint: row.hint,
      updatedAt: row.updatedAt,
      unreadable: all === null,
      publicValues: Object.fromEntries(
        fields.filter((f) => !f.secret && all?.[f.name]).map((f) => [f.name, all![f.name]]),
      ),
    };
  });
}

/**
 * Fournisseur choisi, SANS déchiffrer (null = désactivé) : suffit pour
 * afficher un bouton ou mettre un message en file, sans qu'un problème de clé
 * de chiffrement fasse échouer une vente ou une page publique.
 */
export async function activeIntegration(tx: Tx, tenantId: string, kind: IntegrationKind): Promise<string | null> {
  const row = await tx.tenantIntegration.findUnique({
    where: { tenantId_kind: { tenantId, kind } },
    select: { provider: true },
  });
  if (!row || (row.provider === "sandbox" && !sandboxAllowed())) return null;
  return row.provider;
}

/**
 * Prestataire d'une transaction EN ATTENTE (rapprochement) : celui qui l'a
 * créée, avec les clés de la salle. Null si la salle en a changé depuis.
 */
export async function pendingPaymentProvider(tenantId: string, providerId: string): Promise<PaymentProvider | null> {
  if (providerId === "sandbox") return getProvider("sandbox");
  const provider = await withDbContext({ tenantId }, (tx) => tenantPaymentProvider(tx, tenantId));
  return provider?.id === providerId ? provider : null;
}

async function load(tx: Tx, tenantId: string, kind: IntegrationKind) {
  const row = await tx.tenantIntegration.findUnique({ where: { tenantId_kind: { tenantId, kind } } });
  if (!row) return null;
  return { provider: row.provider, credentials: row.credentials ? open(tenantId, kind, row.credentials) : {} };
}

/** Prestataire de paiement en ligne de la salle ; null = paiement en ligne désactivé. */
export async function tenantPaymentProvider(tx: Tx, tenantId: string): Promise<PaymentProvider | null> {
  const config = await load(tx, tenantId, "PAYMENT");
  if (!config) return null;
  if (config.provider === "sandbox") return sandboxAllowed() ? getProvider("sandbox") : null;
  return config.provider === "wave" ? createWaveProvider(config.credentials as unknown as WaveCredentials) : null;
}

/** Fournisseur SMS de la salle ; null = pas de SMS. */
export async function tenantSmsProvider(tx: Tx, tenantId: string): Promise<MessagingProvider | null> {
  const config = await load(tx, tenantId, "SMS");
  if (!config) return null;
  if (config.provider === "sandbox") return sandboxAllowed() ? sandboxSmsProvider() : null;
  return createSmsProvider(config.provider, config.credentials);
}
