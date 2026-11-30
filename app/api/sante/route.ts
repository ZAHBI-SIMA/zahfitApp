import { platformHealth } from "@/modules/operations/operations.service";

/**
 * Sonde de disponibilité pour le moniteur externe (une requête par minute) :
 * 200 tant que la base répond (« ok » ou « degraded »), 503 sinon. Le
 * moniteur alerte sur le code HTTP et sur l'absence du mot « "ok" ».
 * Aucune donnée de salle, aucun message d'erreur interne.
 */
export async function GET() {
  const health = await platformHealth();
  return Response.json(health, {
    status: health.status === "down" ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}
