import { Check, Minus } from "lucide-react";
import Link from "next/link";
import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { formatXof } from "@/lib/format";
import { cn } from "@/lib/utils";
import { annualPriceXof, BILLING_RULES } from "@/modules/billing/billing.rules";
import { FEATURE_LABELS, SAAS_FEATURES } from "@/modules/saas/features";
import { listOfferedPlans, type OfferedPlan } from "@/modules/signup/signup.service";

/** Socle présent dans tous les forfaits (voir modules/saas/features.ts). */
const BASE = ["Adhérents et abonnements", "Caisse, reçus PDF et dépenses", "Import Excel ou CSV", "Page publique de votre salle"];

const count = (n: number) => n.toLocaleString("fr-FR");

function limits(plan: OfferedPlan) {
  return [
    plan.maxMembers === null ? "Adhérents illimités" : `Jusqu'à ${count(plan.maxMembers)} adhérents`,
    plan.maxStaff === null ? "Équipe illimitée" : `${count(plan.maxStaff)} comptes d'équipe`,
    ...(plan.features.includes("MESSAGING") && plan.maxWhatsappPerMonth
      ? [`Jusqu'à ${count(plan.maxWhatsappPerMonth)} messages WhatsApp par mois, facturés à l'usage`]
      : []),
  ];
}

/** Forfaits lus en direct : un prix changé par ZahDigit s'affiche aussitôt. */
export async function Pricing() {
  await connection();
  const plans = await listOfferedPlans().catch((error: unknown) => {
    // Base indisponible : la page de vente reste lisible, seuls les prix manquent.
    console.error("Forfaits illisibles sur la page d'accueil :", error);
    return null;
  });
  if (plans === null) {
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm">
        Les tarifs ne peuvent pas s&apos;afficher pour le moment. Réessayez dans quelques minutes.
      </p>
    );
  }
  if (plans.length === 0) {
    return <p className="rounded-xl border border-dashed p-6 text-center text-sm">Les forfaits seront bientôt disponibles.</p>;
  }
  const recommended = plans.find((p) => p.code === "BUSINESS")?.code ?? plans[Math.floor(plans.length / 2)].code;

  return (
    <ul className="grid gap-5 lg:grid-cols-3 lg:items-start">
      {plans.map((plan) => {
        const featured = plan.code === recommended;
        return (
          <li
            key={plan.code}
            className={cn("flex flex-col gap-5 rounded-2xl border bg-card p-6", featured && "border-2 border-brand shadow-lg")}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xl font-bold">{plan.name}</h3>
                {featured && (
                  <span className="rounded-full bg-brand px-3 py-1 text-xs font-semibold text-brand-foreground">Recommandé</span>
                )}
              </div>
              {plan.description && <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>}
            </div>
            <div>
              <p>
                <span className="text-3xl font-bold tabular-nums">{formatXof(plan.monthlyPriceXof)}</span>
                <span className="text-sm text-muted-foreground"> / mois</span>
              </p>
              <p className="text-sm font-medium text-brand">Premier mois offert, sans frais d&apos;installation</p>
              <p className="mt-2 text-sm text-muted-foreground">
                En annuel : {formatXof(annualPriceXof(plan.monthlyPriceXof, true))} la première année (
                {BILLING_RULES.annualDiscountMonths} mois de réduction), puis{" "}
                {formatXof(annualPriceXof(plan.monthlyPriceXof, false))} par an.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Button
                nativeButton={false}
                render={<Link href={`/souscrire?forfait=${plan.code}`} />}
                variant={featured ? "default" : "outline"}
                className={cn("h-12 text-base font-semibold", featured && "bg-brand text-brand-foreground hover:bg-brand/90")}
              >
                Choisir {plan.name}
              </Button>
              <Link
                href={`/souscrire?forfait=${plan.code}&periode=annuel`}
                className="py-1 text-center text-sm font-medium text-brand hover:underline pointer-coarse:py-2.5"
              >
                Payer à l&apos;année<span className="sr-only"> le forfait {plan.name}</span>
              </Link>
            </div>
            <ul className="space-y-2 border-t pt-4 text-sm">
              {[...limits(plan), ...BASE].map((line) => (
                <li key={line} className="flex gap-2">
                  <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-brand" />
                  {line}
                </li>
              ))}
              {SAAS_FEATURES.map((feature) => {
                const included = plan.features.includes(feature);
                const Icon = included ? Check : Minus;
                return (
                  <li key={feature} className={cn("flex gap-2", !included && "text-muted-foreground")}>
                    <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", included && "text-brand")} />
                    <span>
                      {FEATURE_LABELS[feature]}
                      {!included && <span className="sr-only"> : non inclus</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
