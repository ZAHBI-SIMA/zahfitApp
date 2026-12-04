import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActivateForm, BillingTerms, FunnelSteps } from "@/components/signup/signup-forms";
import { readSignup } from "@/modules/signup/signup.service";

export const metadata: Metadata = { title: "Ouvrir ma salle", robots: { index: false } };

/**
 * Étape 3, ouverte depuis l'e-mail. L'affichage ne consomme rien : un
 * antivirus qui visite le lien ne crée pas la salle.
 */
export default function ConfirmPage({ searchParams }: PageProps<"/souscrire/confirmer">) {
  return (
    <>
      <FunnelSteps current={3} />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Vérification du lien…</p>}>
        <Confirm searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Confirm({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const token = (await searchParams).jeton;
  const signup = typeof token === "string" ? await readSignup(token) : null;
  if (!signup || typeof token !== "string") {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4 rounded-xl border bg-card p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Ce lien n&apos;est plus valable</h1>
        <p className="text-sm">Il a expiré ou a déjà servi. Si votre salle est ouverte, connectez-vous.</p>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link href="/souscrire" className="text-brand hover:underline">
            Recommencer la souscription
          </Link>
          <Link href="/connexion" className="text-brand hover:underline">
            Se connecter
          </Link>
        </div>
      </div>
    );
  }
  return (
    <div className="grid gap-6 md:grid-cols-2 md:items-start">
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{signup.gymName}</h1>
          <p className="text-sm text-muted-foreground">{signup.email}</p>
        </div>
        <ActivateForm token={token} hasAccount={signup.hasAccount} />
      </div>
      <aside className="rounded-xl border bg-card p-5">
        <BillingTerms plan={signup.saasPlan} cycle={signup.billingCycle} />
      </aside>
    </div>
  );
}
