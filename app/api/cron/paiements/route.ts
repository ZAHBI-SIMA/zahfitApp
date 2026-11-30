import { reconcilePendingPayments } from "@/modules/payments/online.service";
import { runCronJob } from "@/modules/operations/operations.service";

/**
 * Rapprochement des paiements en ligne en attente, à appeler toutes les
 * 5 minutes par un planificateur (Vercel Cron, cron système, worker…) avec
 * l'en-tête « Authorization: Bearer <CRON_SECRET> ».
 */
export async function GET(request: Request) {
  return runCronJob(request, "paiements", () => reconcilePendingPayments());
}
