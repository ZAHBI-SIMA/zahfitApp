import type { Metadata } from "next";
import Link from "next/link";
import { GateCheckIn } from "@/components/access/gate-check-in";
import { PageHeader } from "@/components/shell/page-header";
import { withTenant } from "@/lib/db";
import { requireSpace } from "@/lib/session";
import { getGate } from "@/modules/access/access.service";

export const metadata: Metadata = { title: "Entrée à la salle" };

/**
 * Page ouverte quand l'appareil photo du téléphone lit le QR de la salle.
 * Rien n'est enregistré à l'ouverture : l'adhérent confirme d'un geste (un
 * rechargement ou un aperçu de lien ne consomme pas d'entrée).
 */
export default async function GateEntryPage({ searchParams }: PageProps<"/member/entree">) {
  const ctx = await requireSpace("member", "ACCESS_CONTROL");
  const { c, scan } = await searchParams;
  const gate = await withTenant(ctx.tenant.id, ctx.user.id, (tx) => getGate(tx, ctx.tenant.id));

  return (
    <>
      <PageHeader title="Entrée à la salle" description={ctx.tenant.name} />
      <div className="mx-auto flex max-w-sm flex-col items-center gap-4">
        {gate.gateQrMode === "OFF" ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Votre salle n&apos;a pas activé le scan de son QR code. Présentez votre QR code à l&apos;accueil.
          </p>
        ) : (
          <GateCheckIn scanned={typeof c === "string" ? c : undefined} autoStart={scan === "1"} />
        )}
        <Link href="/member/qr" className="text-sm text-brand hover:underline">
          Afficher mon QR code
        </Link>
      </div>
    </>
  );
}
