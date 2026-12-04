import type { SaasBillingCycle, SaasInvoiceKind, SaasSubscriptionStatus } from "@/lib/generated/prisma/enums";

/**
 * Conditions contractuelles de l'abonnement ZAHFIT (fichier PUR : un seul
 * endroit à modifier si le contrat évolue). Jours calendaires, Africa/Abidjan.
 * La salle ne paie que son abonnement : aucun frais d'installation.
 */
export const BILLING_RULES = {
  /** Premier mois offert à la création d'une salle, en mensuel comme en annuel */
  trialDays: 30,
  /** En annuel, mois non facturés la PREMIÈRE année seulement */
  annualDiscountMonths: 2,
  /** Délai de paiement d'une facture après son émission */
  paymentTermsDays: 7,
  /** Retard à partir duquel le personnel passe en lecture seule */
  readOnlyAfterDays: 7,
  /** Retard à partir duquel l'accès est suspendu */
  suspendAfterDays: 15,
  /** Validité d'une tentative de paiement en ligne */
  paymentTtlMinutes: 30,
} as const;

/** Relances, par nombre de jours par rapport à l'échéance (négatif : avant). */
export const REMINDERS: { key: string; offset: number }[] = [
  { key: "J-3", offset: -3 },
  { key: "J0", offset: 0 },
  { key: "J+1", offset: 1 },
  { key: `J+${BILLING_RULES.readOnlyAfterDays}`, offset: BILLING_RULES.readOnlyAfterDays },
  { key: `J+${BILLING_RULES.suspendAfterDays}`, offset: BILLING_RULES.suspendAfterDays },
];

/**
 * Relance due aujourd'hui pour une facture ouverte, ou null. `daysFromDue` :
 * aujourd'hui − échéance (négatif avant l'échéance). Une relance manquée
 * (tâche planifiée arrêtée) est rattrapée : on envoie la plus récente due.
 */
export function reminderDue(daysFromDue: number, alreadySent: readonly string[]): string | null {
  const due = REMINDERS.filter((r) => r.offset <= daysFromDue && !alreadySent.includes(r.key));
  return due.length ? due[due.length - 1].key : null;
}

/** Statut de retard selon l'ancienneté de la plus vieille facture impayée (null : à jour). */
export function overdueStatus(daysLate: number): SaasSubscriptionStatus | null {
  if (daysLate >= BILLING_RULES.suspendAfterDays) return "SUSPENDED";
  if (daysLate >= BILLING_RULES.readOnlyAfterDays) return "READ_ONLY";
  if (daysLate >= 1) return "PAST_DUE";
  return null;
}

export const SAAS_STATUS_LABELS: Record<SaasSubscriptionStatus, string> = {
  TRIALING: "Essai gratuit",
  ACTIVE: "Actif",
  PAST_DUE: "Paiement en retard",
  READ_ONLY: "Lecture seule (impayé)",
  SUSPENDED: "Suspendu (impayé)",
  CANCELLED: "Résilié",
};

export const BILLING_CYCLES = ["MONTHLY", "ANNUAL"] as const satisfies readonly SaasBillingCycle[];

/** Accordés à « formule » : « Formule mensuelle », « Formule annuelle ». */
export const BILLING_CYCLE_LABELS: Record<SaasBillingCycle, string> = { MONTHLY: "Mensuelle", ANNUAL: "Annuelle" };

export const INVOICE_KIND_LABELS: Record<SaasInvoiceKind, string> = {
  SETUP: "Installation",
  MONTHLY: "Abonnement",
  ANNUAL: "Abonnement annuel",
};

/** Prix d'une année d'abonnement ; la première bénéficie de la réduction. */
export const annualPriceXof = (monthlyPriceXof: number, firstYear: boolean) =>
  monthlyPriceXof * (12 - (firstYear ? BILLING_RULES.annualDiscountMonths : 0));

export const invoiceNumber = (seq: number) => `ZD-${String(seq).padStart(6, "0")}`;
