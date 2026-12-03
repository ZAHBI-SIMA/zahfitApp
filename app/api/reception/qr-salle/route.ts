import { connection } from "next/server";
import { withTenant } from "@/lib/db";
import { requireSpace } from "@/lib/session";
import { getGate } from "@/modules/access/access.service";
import { GATE_WINDOW_SECONDS, gateQrSvg, screenCode } from "@/modules/access/gate";
import type { GateScreenCode } from "@/modules/access/types";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Code à afficher maintenant sur l'écran de la salle, et sa durée avant
 * renouvellement. Une route GET plutôt qu'une Server Action : celles-ci
 * s'exécutent une par une et retarderaient les scans de l'accueil.
 */
export async function GET() {
  await connection();
  const ctx = await requireSpace("reception", "ACCESS_CONTROL");
  const gate = await withTenant(ctx.tenant.id, ctx.user.id, (tx) => getGate(tx, ctx.tenant.id));
  if (gate.gateQrMode !== "SCREEN") {
    return Response.json({ message: "L'écran d'entrée n'est pas activé dans les paramètres." }, { status: 409, headers: NO_STORE });
  }
  const now = Date.now();
  const code: GateScreenCode = {
    svg: await gateQrSvg(screenCode(ctx.tenant.id, gate.gateQrVersion, now)),
    seconds: GATE_WINDOW_SECONDS - (Math.floor(now / 1000) % GATE_WINDOW_SECONDS),
  };
  return Response.json(code, { headers: NO_STORE });
}
