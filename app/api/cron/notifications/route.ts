import { runAllNotifications } from "@/modules/notifications/notifications.service";
import { runCronJob } from "@/modules/operations/operations.service";

/**
 * Rappels d'échéance (J-7, J-3, J0) et envoi des e-mails en attente, à
 * appeler toutes les heures par un planificateur avec l'en-tête
 * « Authorization: Bearer <CRON_SECRET> ». Idempotent : un rappel déjà
 * envoyé ne repart jamais.
 */
export async function GET(request: Request) {
  return runCronJob(request, "notifications", () => runAllNotifications());
}
