/**
 * Prestataires propres à une salle : chiffrement des clés et connecteurs Wave,
 * Orange, Twilio, Infobip. `fetch` est simulé : aucun appel réel.
 */
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, maskSecret } from "@/lib/secrets";
import { createSmsProvider } from "@/modules/integrations/sms";
import { createWaveProvider } from "@/modules/integrations/wave";
import { PermanentSendError } from "@/modules/messaging/providers";
import { InvalidWebhookError } from "@/modules/payments/providers";

type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };

/** `fetch` simulé : réponses dans l'ordre, appels mémorisés. */
function fakeFetch(...responses: { status?: number; body?: unknown; headers?: Record<string, string> }[]) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init as Call["init"] });
    const r = responses[calls.length - 1] ?? {};
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: r.headers });
  }) as typeof fetch;
  return { impl, calls };
}

const hmac = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("hex");
const sms = { to: "+2250701020304", template: "t", params: [], text: "Bonjour" };

describe("Chiffrement des clés", () => {
  it("aller-retour, valeur illisible en clair, liée à sa salle", () => {
    const sealed = encryptSecret("valeur-secrete-de-test", "salle-a:PAYMENT");
    expect(sealed).not.toContain("valeur-secrete-de-test");
    expect(decryptSecret(sealed, "salle-a:PAYMENT")).toBe("valeur-secrete-de-test");
    expect(() => decryptSecret(sealed, "salle-b:PAYMENT")).toThrow();
    expect(() => decryptSecret(`${sealed.slice(0, -4)}AAAA`, "salle-a:PAYMENT")).toThrow();
    expect(maskSecret("valeur-secrete-de-test")).toBe("••••test");
  });
});

describe("Wave", () => {
  const credentials = { apiKey: "cle-api-de-test-0001", webhookSecret: "secret-webhook-de-test" };
  const init = {
    paymentId: "pay-1",
    amountXof: 15_000,
    description: "Abonnement",
    customer: { name: "Awa", phone: "+2250701020304", email: null },
    returnUrl: "https://salle.example/retour",
    notifyUrl: "https://salle.example/webhook",
  };

  it("crée une session : montant en texte, clé en en-tête", async () => {
    const { impl, calls } = fakeFetch({ body: { id: "cos-1", wave_launch_url: "https://pay.wave.com/c/1" } });
    const result = await createWaveProvider(credentials, impl).initiate(init);
    expect(result).toEqual({ providerRef: "cos-1", checkoutUrl: "https://pay.wave.com/c/1" });
    expect(calls[0].url).toBe("https://api.wave.com/v1/checkout/sessions");
    expect(calls[0].init.headers.Authorization).toBe(`Bearer ${credentials.apiKey}`);
    expect(calls[0].init.headers["Wave-Signature"]).toBeUndefined();
    expect(JSON.parse(calls[0].init.body as string)).toMatchObject({
      amount: "15000",
      currency: "XOF",
      client_reference: "pay-1",
      success_url: init.returnUrl,
    });
  });

  it("signe la requête si un secret de signature est enregistré ; refuse une adresse sans https", async () => {
    const { impl, calls } = fakeFetch({ body: { id: "cos-1", wave_launch_url: "https://pay.wave.com/c/1" } });
    const provider = createWaveProvider({ ...credentials, signingSecret: "secret-de-signature-01" }, impl);
    await expect(provider.initiate({ ...init, returnUrl: "http://localhost/retour" })).rejects.toThrow(/https/);
    expect(calls).toHaveLength(0);
    await provider.initiate(init);
    const [, t, v1] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(calls[0].init.headers["Wave-Signature"])!;
    expect(v1).toBe(hmac("secret-de-signature-01", `${t}${calls[0].init.body}`));
  });

  const event = (type: string, data: object) => JSON.stringify({ id: "EV_1", type, data });
  const headers = (body: string, secret = credentials.webhookSecret, t = Math.floor(Date.now() / 1000)) =>
    new Headers({ "wave-signature": `t=${t},v1=${"0".repeat(64)},v1=${hmac(secret, `${t}${body}`)}` });

  it("webhook signé et récent accepté ; sinon refusé", async () => {
    const provider = createWaveProvider(credentials);
    const body = event("checkout.session.completed", { id: "cos-1", amount: "15000", payment_status: "succeeded" });
    expect(await provider.verifyWebhook(body, headers(body))).toMatchObject({
      eventId: "EV_1",
      providerRef: "cos-1",
      status: "SUCCEEDED",
      amountXof: 15_000,
    });
    await expect(provider.verifyWebhook(body, headers(body, "autre-secret-inconnu"))).rejects.toBeInstanceOf(
      InvalidWebhookError,
    );
    await expect(provider.verifyWebhook(`${body} `, headers(body))).rejects.toBeInstanceOf(InvalidWebhookError);
    const old = Math.floor(Date.now() / 1000) - 3600;
    await expect(provider.verifyWebhook(body, headers(body, credentials.webhookSecret, old))).rejects.toThrow(/expirée/);
  });

  it("un échec de paiement laisse la session en attente ; seule l'expiration échoue", async () => {
    const provider = createWaveProvider(credentials);
    const failed = event("checkout.session.payment_failed", { id: "cos-1", amount: "15000" });
    expect((await provider.verifyWebhook(failed, headers(failed))).status).toBe("PENDING");

    const { impl } = fakeFetch(
      { body: { checkout_status: "open", payment_status: "processing", amount: "15000" } },
      { body: { checkout_status: "expired", payment_status: "processing", amount: "15000" } },
    );
    const remote = createWaveProvider(credentials, impl);
    expect((await remote.fetchStatus("cos-1")).status).toBe("PENDING");
    expect((await remote.fetchStatus("cos-1")).status).toBe("FAILED");
  });
});

describe("SMS", () => {
  it("Twilio : formulaire, authentification Basic, identifiant « sid »", async () => {
    const { impl, calls } = fakeFetch({ status: 201, body: { sid: "SM123" } });
    const accountSid = `AC${"a".repeat(32)}`;
    const provider = createSmsProvider("twilio", { accountSid, authToken: "jeton", from: "ZAHFIT" }, impl)!;
    expect((await provider.send(sms)).providerMessageId).toBe("SM123");
    expect(calls[0].url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`);
    expect(calls[0].init.headers.Authorization).toBe(`Basic ${Buffer.from(`${accountSid}:jeton`).toString("base64")}`);
    expect(new URLSearchParams(calls[0].init.body as string).get("To")).toBe("+2250701020304");
  });

  it("Infobip : adresse du compte, en-tête « App », numéro sans +", async () => {
    const { impl, calls } = fakeFetch({ body: { messages: [{ messageId: "ib-1" }] } });
    const provider = createSmsProvider("infobip", { baseUrl: "abc.api.infobip.com", apiKey: "cle" }, impl)!;
    expect((await provider.send(sms)).providerMessageId).toBe("ib-1");
    expect(calls[0].url).toBe("https://abc.api.infobip.com/sms/3/messages");
    expect(calls[0].init.headers.Authorization).toBe("App cle");
    expect(JSON.parse(calls[0].init.body as string).messages[0].destinations[0].to).toBe("2250701020304");
  });

  it("Orange : jeton puis envoi depuis l'expéditeur ivoirien", async () => {
    const { impl, calls } = fakeFetch(
      { body: { access_token: "jeton-orange" } },
      { status: 201, headers: { location: "https://api.orange.com/x/requests/res-42" } },
    );
    const provider = createSmsProvider("orange", { clientId: "id-client", clientSecret: "secret-client" }, impl)!;
    expect((await provider.send(sms)).providerMessageId).toBe("res-42");
    expect(calls[0].url).toBe("https://api.orange.com/oauth/v3/token");
    expect(calls[1].url).toBe("https://api.orange.com/smsmessaging/v1/outbound/tel%3A%2B2250000/requests");
    expect(calls[1].init.headers.Authorization).toBe("Bearer jeton-orange");
    expect(JSON.parse(calls[1].init.body as string).outboundSMSMessageRequest.address).toBe("tel:+2250701020304");
  });

  it("refus du numéro : définitif ; clé refusée ou panne : nouvel essai, sans fuite d'identifiant", async () => {
    const send = (status: number) =>
      createSmsProvider("infobip", { baseUrl: "abc.api.infobip.com", apiKey: "valeur-a-ne-pas-citer" }, fakeFetch({ status }).impl)!
        .send(sms)
        .catch((error: Error) => error);
    expect(await send(400)).toBeInstanceOf(PermanentSendError);
    for (const status of [401, 429, 500]) {
      const error = (await send(status)) as Error;
      expect(error).not.toBeInstanceOf(PermanentSendError);
      expect(error.message).not.toContain("valeur-a-ne-pas-citer");
    }
  });

  it("fournisseur inconnu : aucun", () => {
    expect(createSmsProvider("toString", {})).toBeNull();
  });
});
