import * as z from "zod";
import { afterOnlineConfirmation } from "@/modules/payments/online.followup";
import { processTenantWebhook } from "@/modules/payments/online.service";
import { InvalidWebhookError } from "@/modules/payments/providers";

/**
 * Notification Wave d'UNE salle (adresse à déclarer dans son portail Wave
 * Business), signée avec le secret qu'elle a enregistré. Réponses : 200 traité
 * ou doublon, 401 signature invalide, 404 salle sans Wave, 500 erreur
 * temporaire (Wave renverra la notification).
 */
export async function POST(request: Request, { params }: RouteContext<"/api/webhooks/wave/[tenantId]">) {
  const { tenantId } = await params;
  if (!z.uuid().safeParse(tenantId).success) return Response.json({ error: "Adresse inconnue." }, { status: 404 });
  const rawBody = await request.text(); // corps BRUT : la signature porte sur ces octets exacts
  try {
    const result = await processTenantWebhook(tenantId, rawBody, request.headers);
    if (result.outcome === "unknown_provider") return Response.json({ error: "Adresse inconnue." }, { status: 404 });
    if (result.outcome === "confirmed" && result.tenantId && result.receiptId && result.memberId) {
      await afterOnlineConfirmation(result.tenantId, result.receiptId, result.memberId);
    }
    return Response.json({ received: true, outcome: result.outcome });
  } catch (error) {
    if (error instanceof InvalidWebhookError) return Response.json({ error: error.message }, { status: 401 });
    console.error("[webhook wave] erreur de traitement", error instanceof Error ? error.message : error);
    return Response.json({ error: "Erreur temporaire." }, { status: 500 });
  }
}
