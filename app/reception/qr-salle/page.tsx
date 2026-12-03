import type { Metadata } from "next";
import Link from "next/link";
import { GateScreen } from "@/components/access/gate-forms";
import { PageHeader } from "@/components/shell/page-header";
import { withTenant } from "@/lib/db";
import { requireSpace } from "@/lib/session";
import { getGate } from "@/modules/access/access.service";

export const metadata: Metadata = { title: "Écran d'entrée" };

export default async function GateScreenPage() {
  const ctx = await requireSpace("reception", "ACCESS_CONTROL");
  const gate = await withTenant(ctx.tenant.id, ctx.user.id, (tx) => getGate(tx, ctx.tenant.id));

  if (gate.gateQrMode !== "SCREEN") {
    return (
      <>
        <PageHeader title="Écran d'entrée" />
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Le mode « Écran à l&apos;accueil » n&apos;est pas activé. L&apos;administrateur le choisit dans Paramètres → QR code de
          la salle.{" "}
          <Link href="/reception/scan" className="text-brand underline">
            Retour au contrôle d&apos;accès
          </Link>
        </p>
      </>
    );
  }
  return <GateScreen gym={ctx.tenant.name} />;
}
