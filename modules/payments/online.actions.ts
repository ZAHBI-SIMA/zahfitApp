"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { toFormState } from "@/lib/actions";
import { withDbContext } from "@/lib/db";
import { PUBLIC_LIMITS, TOO_MANY_ATTEMPTS, clientIp, consumeRateLimit, fingerprint } from "@/lib/rate-limit";
import { parseForm, type FormState } from "@/lib/validation";
import { tenantPaymentProvider } from "@/modules/integrations/integrations.service";
import {
  inTenant,
  onlineSignupSchema,
  resolvePublicTenant,
  startOnlineSignup,
  startRenewal,
} from "@/modules/payments/online.service";
import { isSandboxEnabled, signSandboxPayload } from "@/modules/payments/providers";

const appUrl = () => (process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");

/** Formulaire public d'inscription : crée la tentative, puis redirige vers le prestataire. */
export async function startOnlineSignupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const slug = String(formData.get("slug") ?? "");
  let destination: string;
  try {
    const tenantId = await resolvePublicTenant(slug);
    if (!tenantId) return { ok: false, message: "Cette salle n'accepte pas d'inscription en ligne pour le moment." };
    const provider = await inTenant(tenantId, (tx) => tenantPaymentProvider(tx, tenantId));
    if (!provider) return { ok: false, message: "Le paiement en ligne n'est pas encore disponible : inscrivez-vous à l'accueil." };

    const parsed = parseForm(onlineSignupSchema, formData);
    if (parsed.state) return parsed.state;
    // Anti-abus : par connexion, puis par numéro dans cette salle (création de fiches en masse).
    const [byIp, byPhone] = await Promise.all([
      consumeRateLimit(`signup:ip:${fingerprint(await clientIp())}`, PUBLIC_LIMITS.signupPerIp),
      consumeRateLimit(`signup:phone:${fingerprint(`${tenantId}:${parsed.data.phone}`)}`, PUBLIC_LIMITS.signupPerPhone),
    ]);
    if (!byIp.allowed || !byPhone.allowed) return { ok: false, message: TOO_MANY_ATTEMPTS };

    const base = appUrl();
    const result = await startOnlineSignup(tenantId, parsed.data, provider, (paymentId) => ({
      returnUrl: `${base}/s/${slug}/paiement/${paymentId}`,
      notifyUrl: `${base}/api/webhooks/paiements/${provider.id}`,
    }));
    destination = result.checkoutUrl ?? `/s/${slug}`;
  } catch (error) {
    return toFormState(error);
  }
  redirect(destination);
}

/** Lien de renouvellement en un clic : crée la tentative, puis redirige vers le prestataire. */
export async function startRenewalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const slug = String(formData.get("slug") ?? "");
  const token = String(formData.get("token") ?? "");
  let destination: string;
  try {
    const tenantId = await resolvePublicTenant(slug);
    if (!tenantId || !/^[A-Za-z0-9_-]{20,100}$/.test(token)) {
      return { ok: false, message: "Ce lien de renouvellement n'est pas valide." };
    }
    const provider = await inTenant(tenantId, (tx) => tenantPaymentProvider(tx, tenantId));
    if (!provider) return { ok: false, message: "Le paiement en ligne n'est pas disponible : renouvelez à l'accueil." };
    const byIp = await consumeRateLimit(`renewal:ip:${fingerprint(await clientIp())}`, PUBLIC_LIMITS.renewalPerIp);
    if (!byIp.allowed) return { ok: false, message: TOO_MANY_ATTEMPTS };
    const base = appUrl();
    const result = await startRenewal(tenantId, token, provider, (paymentId) => ({
      returnUrl: `${base}/s/${slug}/paiement/${paymentId}`,
      notifyUrl: `${base}/api/webhooks/paiements/${provider.id}`,
    }));
    destination = result.checkoutUrl ?? `/s/${slug}`;
  } catch (error) {
    return toFormState(error);
  }
  redirect(destination);
}

/**
 * Simulateur (développement uniquement) : envoie au serveur une VRAIE
 * notification signée, comme le ferait un agrégateur, puis renvoie le client
 * sur la page de retour. Le chemin testé est donc celui de la production.
 */
export async function simulatePaymentAction(formData: FormData): Promise<void> {
  if (!isSandboxEnabled()) throw new Error("Simulateur désactivé.");
  const providerRef = String(formData.get("providerRef") ?? "");
  const outcome = formData.get("outcome") === "FAILED" ? "FAILED" : "SUCCEEDED";

  const payment = await withDbContext({ platform: true }, (tx) =>
    tx.payment.findFirst({
      where: { provider: "sandbox", providerRef },
      select: { id: true, amountXof: true, tenant: { select: { slug: true } } },
    }),
  );
  // Commande boutique d'un adhérent (même simulateur, même webhook).
  const shop = payment
    ? null
    : await withDbContext({ platform: true }, (tx) =>
        tx.shopPayment.findFirst({ where: { provider: "sandbox", providerRef }, select: { id: true, amountXof: true } }),
      );
  // Facture ZahDigit réglée par une salle.
  const saas =
    payment || shop
      ? null
      : await withDbContext({ platform: true }, (tx) =>
          tx.saasPayment.findFirst({ where: { provider: "sandbox", providerRef }, select: { id: true, amountXof: true } }),
        );
  if (!payment && !shop && !saas) throw new Error("Transaction de test introuvable.");

  const body = JSON.stringify({
    eventId: randomUUID(),
    providerRef,
    status: outcome,
    amountXof: payment?.amountXof ?? shop?.amountXof ?? saas!.amountXof,
  });
  await fetch(`${appUrl()}/api/webhooks/paiements/sandbox`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-zahfit-signature": signSandboxPayload(body) },
    body,
  });
  if (payment) redirect(`/s/${payment.tenant.slug}/paiement/${payment.id}`);
  redirect(shop ? `/member/boutique/commandes?paiement=${shop.id}` : `/facturation?paiement=${saas!.id}`);
}
