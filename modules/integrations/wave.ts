import { createHmac, timingSafeEqual } from "node:crypto";
import { BusinessError } from "@/lib/errors";
import { InvalidWebhookError, type PaymentProvider, type ProviderStatus } from "@/modules/payments/providers";

/**
 * Wave Business — Checkout API (docs.wave.com/checkout et /webhook), avec les
 * clés PROPRES à une salle. Montants en FCFA entiers, transmis en texte.
 */
export type WaveCredentials = { apiKey: string; webhookSecret: string; signingSecret?: string };

const API = "https://api.wave.com";
const sign = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("hex");

type Session = { id?: string; wave_launch_url?: string; checkout_status?: string; payment_status?: string; amount?: string };

/** Un paiement refusé ne ferme pas la session (le client peut réessayer) : seules expiration et annulation échouent. */
function sessionStatus(s: Session): ProviderStatus {
  if (s.payment_status === "succeeded") return "SUCCEEDED";
  if (s.checkout_status === "expired" || s.payment_status === "cancelled") return "FAILED";
  return "PENDING";
}

const amountOf = (value: unknown) => (typeof value === "string" && /^\d+$/.test(value) ? Number(value) : null);

export function createWaveProvider(credentials: WaveCredentials, fetchImpl: typeof fetch = fetch): PaymentProvider {
  async function call(method: "GET" | "POST", path: string, body?: Record<string, string>): Promise<Session> {
    const raw = body ? JSON.stringify(body) : "";
    const headers: Record<string, string> = { Authorization: `Bearer ${credentials.apiKey}` };
    if (body) headers["Content-Type"] = "application/json";
    if (credentials.signingSecret) {
      const t = Math.floor(Date.now() / 1000);
      headers["Wave-Signature"] = `t=${t},v1=${sign(credentials.signingSecret, `${t}${raw}`)}`;
    }
    const res = await fetchImpl(`${API}${path}`, {
      method,
      headers,
      body: body ? raw : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Wave a refusé la requête (HTTP ${res.status}).`);
    return (await res.json()) as Session;
  }

  return {
    id: "wave",
    label: "Wave",
    async initiate({ paymentId, amountXof, returnUrl }) {
      if (!returnUrl.startsWith("https://")) {
        throw new BusinessError("Wave exige une adresse https : paiement impossible depuis cet environnement.");
      }
      const session = await call("POST", "/v1/checkout/sessions", {
        amount: String(amountXof),
        currency: "XOF",
        client_reference: paymentId,
        success_url: returnUrl,
        error_url: returnUrl,
      });
      if (!session.id || !session.wave_launch_url) throw new Error("Réponse Wave incomplète.");
      return { providerRef: session.id, checkoutUrl: session.wave_launch_url };
    },
    async verifyWebhook(rawBody, headers) {
      const parts = (headers.get("wave-signature") ?? "").split(",").map((p) => p.trim());
      const timestamp = parts.find((p) => p.startsWith("t="))?.slice(2) ?? "";
      const signatures = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
      const age = Math.floor(Date.now() / 1000) - Number(timestamp);
      // Rejet des notifications trop anciennes ou datées du futur (rejeu).
      if (!/^\d+$/.test(timestamp) || age > 300 || age < -30) throw new InvalidWebhookError("Signature expirée.");
      const expected = Buffer.from(sign(credentials.webhookSecret, `${timestamp}${rawBody}`));
      const valid = signatures.some((s) => {
        const received = Buffer.from(s);
        return received.length === expected.length && timingSafeEqual(received, expected);
      });
      if (!valid) throw new InvalidWebhookError("Signature invalide.");

      const body = JSON.parse(rawBody) as { id?: unknown; type?: unknown; data?: Session };
      if (typeof body.id !== "string" || typeof body.type !== "string") {
        throw new InvalidWebhookError("Notification incomplète.");
      }
      const data = body.data ?? {};
      const checkout = body.type.startsWith("checkout.session.");
      return {
        eventId: body.id,
        providerRef: checkout && typeof data.id === "string" ? data.id : "",
        // « payment_failed » et types inconnus restent en attente : un succès tardif ne doit pas être perdu.
        status: body.type === "checkout.session.completed" ? sessionStatus(data) : "PENDING",
        amountXof: amountOf(data.amount),
        raw: body,
      };
    },
    async fetchStatus(providerRef) {
      const session = await call("GET", `/v1/checkout/sessions/${encodeURIComponent(providerRef)}`);
      return { status: sessionStatus(session), amountXof: amountOf(session.amount) };
    },
  };
}
