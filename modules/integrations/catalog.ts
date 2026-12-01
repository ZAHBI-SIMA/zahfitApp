/**
 * Fournisseurs qu'une salle peut configurer, et leurs champs. Module pur,
 * utilisé par le formulaire (navigateur) et la validation (serveur).
 */
export type IntegrationKind = "PAYMENT" | "SMS";

export type ProviderField = {
  name: string;
  label: string;
  /** Secret : saisi masqué, jamais réaffiché ; laissé vide = inchangé. */
  secret?: boolean;
  optional?: boolean;
  pattern?: RegExp;
  hint?: string;
};

export type ProviderDefinition = { label: string; fields: ProviderField[]; help: string };

const KEY = /^[\x21-\x7e]{16,200}$/;
const SENDER = /^(\+\d{8,15}|[A-Za-z0-9 ]{3,11})$/;

export const PAYMENT_PROVIDERS: Record<string, ProviderDefinition> = {
  wave: {
    label: "Wave Business",
    help: "Créez la clé API dans le portail Wave Business (Developer), puis ajoutez le webhook ci-dessous avec les événements « checkout.session ».",
    fields: [
      { name: "apiKey", label: "Clé API", secret: true, pattern: KEY },
      { name: "webhookSecret", label: "Secret du webhook", secret: true, pattern: KEY },
      {
        name: "signingSecret",
        label: "Secret de signature des requêtes",
        secret: true,
        optional: true,
        pattern: KEY,
        hint: "Seulement si la signature des requêtes est activée sur la clé.",
      },
    ],
  },
};

export const SMS_PROVIDERS: Record<string, ProviderDefinition> = {
  orange: {
    label: "Orange SMS API (Côte d'Ivoire)",
    help: "Identifiant et secret client de votre application sur developer.orange.com. L'expéditeur doit être validé par Orange.",
    fields: [
      { name: "clientId", label: "Identifiant client", secret: true, pattern: /^[\x21-\x7e]{8,200}$/ },
      { name: "clientSecret", label: "Secret client", secret: true, pattern: /^[\x21-\x7e]{8,200}$/ },
      { name: "senderName", label: "Nom d'expéditeur", optional: true, pattern: /^[A-Za-z0-9 ]{3,11}$/ },
    ],
  },
  twilio: {
    label: "Twilio",
    help: "Account SID et Auth Token de votre console Twilio.",
    fields: [
      { name: "accountSid", label: "Account SID", pattern: /^AC[0-9a-fA-F]{32}$/ },
      { name: "authToken", label: "Auth Token", secret: true, pattern: /^[0-9a-zA-Z]{16,64}$/ },
      { name: "from", label: "Numéro ou nom d'expéditeur", pattern: SENDER },
    ],
  },
  infobip: {
    label: "Infobip",
    help: "Clé API et adresse propre à votre compte (xxxxx.api.infobip.com).",
    fields: [
      {
        // Restreint à infobip.com : le serveur n'appellera jamais une adresse libre.
        name: "baseUrl",
        label: "Adresse de l'API",
        pattern: /^[a-z0-9-]{1,40}\.api(-[a-z]{2,4})?\.infobip\.com$/,
        hint: "Sans https:// — exemple : xxxxx.api.infobip.com",
      },
      { name: "apiKey", label: "Clé API", secret: true, pattern: KEY },
      { name: "sender", label: "Nom d'expéditeur", optional: true, pattern: SENDER },
    ],
  },
};

export const providersFor = (kind: IntegrationKind) => (kind === "PAYMENT" ? PAYMENT_PROVIDERS : SMS_PROVIDERS);

export const SANDBOX_LABEL = "Simulateur (test, développement uniquement)";
