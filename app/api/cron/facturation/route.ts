import { runBillingCycle } from "@/modules/billing/billing.service";
import { runCronJob } from "@/modules/operations/operations.service";

/**
 * Facturation ZahDigit, une fois par jour (ex. 06:00) avec l'en-tête
 * « Authorization: Bearer <CRON_SECRET> » : fins d'essai, factures mensuelles,
 * relances, lecture seule et suspension pour impayé.
 */
export async function GET(request: Request) {
  return runCronJob(request, "facturation", () => runBillingCycle());
}
