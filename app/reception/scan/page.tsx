import type { Metadata } from "next";
import Link from "next/link";
import { AccessScanner } from "@/components/access/access-scanner";
import { GatePanel } from "@/components/access/gate-forms";
import { PageHeader } from "@/components/shell/page-header";
import { withTenant } from "@/lib/db";
import { can } from "@/lib/rbac/permissions";
import { requireSpace } from "@/lib/session";
import { accessOverview, getGate } from "@/modules/access/access.service";
import { gateQrSvg, posterCode } from "@/modules/access/gate";

export const metadata: Metadata = { title: "Contrôle d'accès" };

export default async function ScanPage() {
  // L'espace Réception est réservé aux rôles qui ont `access.scan`.
  const ctx = await requireSpace("reception", "ACCESS_CONTROL");
  const { overview, gate } = await withTenant(ctx.tenant.id, ctx.user.id, async (tx) => ({
    overview: await accessOverview(tx, ctx.tenant.id, new Date(), 1),
    gate: await getGate(tx, ctx.tenant.id),
  }));
  const today = overview.days.at(-1)!;
  // Code fixe : rendu ici. En mode « Écran », le panneau va le chercher et le renouvelle.
  const posterSvg = gate.gateQrMode === "POSTER" ? await gateQrSvg(posterCode(ctx.tenant.id, gate.gateQrVersion)) : null;

  return (
    <>
      <PageHeader title="Contrôle d'accès" description={`Entrée — ${ctx.tenant.name}`}>
        {can(ctx.role, "dashboard.view") && (
          <Link href="/admin/acces" className="text-sm text-brand hover:underline">
            Fréquentation et journal
          </Link>
        )}
      </PageHeader>
      <AccessScanner
        tenantId={ctx.tenant.id}
        initialCounts={{ granted: today.granted, denied: today.denied }}
        watchGate={gate.gateQrMode !== "OFF"}
        gatePanel={
          <GatePanel
            mode={gate.gateQrMode}
            posterSvg={posterSvg}
            gym={ctx.tenant.name}
            canConfigure={can(ctx.role, "tenant.settings.manage")}
          />
        }
      />
    </>
  );
}
