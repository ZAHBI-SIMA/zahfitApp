import { connection } from "next/server";
import { withTenant } from "@/lib/db";
import { requireSpace } from "@/lib/session";
import { recentGatePassages } from "@/modules/access/access.service";
import type { GatePassageFeed } from "@/modules/access/types";

/** Recouvrement entre deux appels : un passage validé juste avant la réponse précédente ne se perd pas. */
const OVERLAP_MS = 30_000;
/** Premier appel, ou appareil resté longtemps en veille : on ne remonte pas plus loin. */
const FIRST_LOOK_MS = 60_000;
const MAX_LOOK_MS = 5 * 60_000;

/** Passages récents par le QR de la salle, suivis par l'écran de scan de l'accueil. */
export async function GET(request: Request) {
  await connection();
  const ctx = await requireSpace("reception", "ACCESS_CONTROL");
  const now = Date.now();
  const asked = Date.parse(new URL(request.url).searchParams.get("depuis") ?? "");
  const since = Number.isNaN(asked) ? now - FIRST_LOOK_MS : Math.max(asked - OVERLAP_MS, now - MAX_LOOK_MS);
  const passages = await withTenant(ctx.tenant.id, ctx.user.id, (tx) => recentGatePassages(tx, ctx.tenant.id, new Date(since)));
  const feed: GatePassageFeed = { now: new Date(now).toISOString(), passages };
  return Response.json(feed, { headers: { "Cache-Control": "private, no-store" } });
}
