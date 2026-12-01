import { PermanentSendError, type MessagingProvider, type SendInput } from "@/modules/messaging/providers";

/**
 * SMS avec les identifiants PROPRES à une salle : Orange (developer.orange.com),
 * Twilio et Infobip. Les erreurs ne contiennent jamais d'identifiant.
 */
export type SmsCredentials = Record<string, string>;

const costXof = () => Number(process.env.SMS_COST_XOF ?? 20);

/** 4xx hors authentification et limitation : inutile de réessayer (numéro ou expéditeur refusé). */
function failure(provider: string, status: number): Error {
  const message = `SMS ${provider} refusé (HTTP ${status}).`;
  return status >= 400 && status < 500 && ![401, 408, 429].includes(status)
    ? new PermanentSendError(message)
    : new Error(message);
}

async function post(fetchImpl: typeof fetch, provider: string, url: string, init: RequestInit) {
  const res = await fetchImpl(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000), ...init });
  if (!res.ok) throw failure(provider, res.status);
  return res;
}

const basic = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

type Sender = (input: SendInput) => Promise<string>;

function orange(c: SmsCredentials, fetchImpl: typeof fetch): Sender {
  // Expéditeur imposé par Orange pour la Côte d'Ivoire.
  const sender = "tel:+2250000";
  return async ({ to, text }) => {
    const auth = await post(fetchImpl, "Orange", "https://api.orange.com/oauth/v3/token", {
      headers: { Authorization: basic(c.clientId, c.clientSecret), "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials",
    });
    const token = ((await auth.json()) as { access_token?: string }).access_token;
    if (!token) throw new Error("SMS Orange : jeton non délivré.");
    const res = await post(
      fetchImpl,
      "Orange",
      `https://api.orange.com/smsmessaging/v1/outbound/${encodeURIComponent(sender)}/requests`,
      {
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          outboundSMSMessageRequest: {
            address: `tel:${to}`,
            senderAddress: sender,
            ...(c.senderName ? { senderName: c.senderName } : {}),
            outboundSMSTextMessage: { message: text },
          },
        }),
      },
    );
    const body = (await res.json().catch(() => ({}))) as { outboundSMSMessageRequest?: { resourceURL?: string } };
    const url = res.headers.get("location") ?? body.outboundSMSMessageRequest?.resourceURL ?? "";
    return url.split("/").pop() || `orange-${Date.now()}`;
  };
}

function twilio(c: SmsCredentials, fetchImpl: typeof fetch): Sender {
  return async ({ to, text }) => {
    const res = await post(
      fetchImpl,
      "Twilio",
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(c.accountSid)}/Messages.json`,
      {
        headers: { Authorization: basic(c.accountSid, c.authToken), "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ To: to, From: c.from, Body: text }).toString(),
      },
    );
    const sid = ((await res.json()) as { sid?: string }).sid;
    if (!sid) throw new Error("SMS Twilio : réponse sans identifiant.");
    return sid;
  };
}

function infobip(c: SmsCredentials, fetchImpl: typeof fetch): Sender {
  return async ({ to, text }) => {
    const res = await post(fetchImpl, "Infobip", `https://${c.baseUrl}/sms/3/messages`, {
      headers: { Authorization: `App ${c.apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        messages: [
          { ...(c.sender ? { sender: c.sender } : {}), destinations: [{ to: to.replace(/^\+/, "") }], content: { text } },
        ],
      }),
    });
    const id = ((await res.json()) as { messages?: { messageId?: string }[] }).messages?.[0]?.messageId;
    if (!id) throw new Error("SMS Infobip : réponse sans identifiant.");
    return id;
  };
}

const SENDERS = { orange, twilio, infobip };

export function createSmsProvider(
  provider: string,
  credentials: SmsCredentials,
  fetchImpl: typeof fetch = fetch,
): MessagingProvider | null {
  if (!Object.hasOwn(SENDERS, provider)) return null;
  const send = SENDERS[provider as keyof typeof SENDERS](credentials, fetchImpl);
  return {
    id: `sms-${provider}`,
    channel: "SMS",
    async send(input) {
      return { providerMessageId: await send(input), costXof: costXof() };
    },
  };
}
