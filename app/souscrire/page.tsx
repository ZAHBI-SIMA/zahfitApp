import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FunnelSteps, SubscribeForm } from "@/components/signup/signup-forms";
import { listOfferedPlans } from "@/modules/signup/signup.service";

export const metadata: Metadata = { title: "Ouvrir ma salle" };

/** Étape 1 : forfait et coordonnées. */
export default function SubscribePage({ searchParams }: PageProps<"/souscrire">) {
  return (
    <>
      <FunnelSteps current={1} />
      <h1 className="text-2xl font-semibold tracking-tight">Ouvrez votre salle sur ZAHFIT</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">
        2 minutes. Votre premier mois est offert, sans frais d&apos;installation.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Chargement des forfaits…</p>}>
        <Subscribe searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Subscribe({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { forfait: wanted, periode } = await searchParams;
  const plans = await listOfferedPlans();
  if (plans.length === 0) {
    return <p className="rounded-xl border border-dashed p-6 text-sm">Aucun forfait n&apos;est proposé pour le moment.</p>;
  }
  const initial = plans.find((p) => p.code === wanted) ?? plans[1] ?? plans[0];
  return (
    <SubscribeForm
      initialPlan={initial.code}
      initialCycle={periode === "annuel" ? "ANNUAL" : "MONTHLY"}
      plans={plans.map(({ code, name, monthlyPriceXof }) => ({ code, name, monthlyPriceXof }))}
    />
  );
}
