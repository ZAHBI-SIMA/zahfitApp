import { pendingPaymentProvider } from "@/modules/integrations/integrations.service";
import { reconcilePendingPayments } from "@/modules/payments/online.service";
import { reconcileShopOrders } from "@/modules/shop/orders.service";
import { runCronJob } from "@/modules/operations/operations.service";

/**
 * Rapprochement des paiements en ligne en attente (abonnements et commandes
 * boutique) et expiration des commandes non retirées, à appeler toutes les
 * 5 minutes par un planificateur (Vercel Cron, cron système, worker…) avec
 * l'en-tête « Authorization: Bearer <CRON_SECRET> ».
 */
export async function GET(request: Request) {
  return runCronJob(request, "paiements", async () => ({
    payments: await reconcilePendingPayments(),
    shop: await reconcileShopOrders((providerId, tenantId) => pendingPaymentProvider(tenantId, providerId)),
  }));
}
