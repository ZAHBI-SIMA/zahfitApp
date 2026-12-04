import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { InvoiceList } from "@/components/billing/invoice-list";
import { FunnelSteps } from "@/components/signup/signup-forms";
import { Button } from "@/components/ui/button";
import { withTenant } from "@/lib/db";
import { formatDate, formatXof } from "@/lib/format";
import { can } from "@/lib/rbac/permissions";
import { getSessionUser, getTenantContext } from "@/lib/session";
import { annualPriceXof, BILLING_RULES } from "@/modules/billing/billing.rules";
import { tenantBilling } from "@/modules/billing/billing.service";
import { addDays, todayCalendar } from "@/modules/subscriptions/dates";

export const metadata: Metadata = { title: "Bienvenue", robots: { index: false } };

/** Étape 4 : la salle est ouverte, le premier mois est offert. */
export default function WelcomePage({ searchParams }: PageProps<"/souscrire/bienvenue">) {
  return (
    <>
      <FunnelSteps current={4} />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Chargement…</p>}>
        <Welcome searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const CTA = "h-12 bg-brand px-6 text-base font-semibold text-brand-foreground hover:bg-brand/90";

async function Welcome({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const existing = (await searchParams).compte === "existant";
  const ctx = !existing && (await getSessionUser()) ? await getTenantContext() : null;

  if (!ctx) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4 rounded-xl border bg-card p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Votre salle est ouverte</h1>
        <p>Connectez-vous avec votre adresse e-mail et votre mot de passe pour entrer dans votre espace.</p>
        <div>
          <Button nativeButton={false} render={<Link href="/connexion" />} className={CTA}>
            Se connecter
          </Button>
        </div>
      </div>
    );
  }

  const billing = can(ctx.role, "billing.settings.manage")
    ? await withTenant(ctx.tenant.id, ctx.user.id, async (tx) => ({
        ...(await tenantBilling(tx, ctx.tenant.id)),
        plan: await tx.saasPlan.findUniqueOrThrow({ where: { id: ctx.plan.id }, select: { monthlyPriceXof: true } }),
      }))
    : null;
  const sub = billing?.subscription;
  // Pendant le mois offert : date et montant de la première facture.
  const firstInvoice =
    billing && sub?.status === "TRIALING" && sub.trialEndsOn
      ? {
          trialEndsOn: sub.trialEndsOn,
          issuedOn: addDays(sub.trialEndsOn, 1),
          amountXof:
            sub.billingCycle === "ANNUAL"
              ? annualPriceXof(billing.plan.monthlyPriceXof, true)
              : billing.plan.monthlyPriceXof,
          period: sub.billingCycle === "ANNUAL" ? "la première année" : "le premier mois payant",
        }
      : null;
  // La double authentification, quand elle est exigée, précède tout paiement.
  const needs2fa = process.env.ENFORCE_2FA !== "false" && !ctx.user.twoFactorEnabled;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{ctx.tenant.name} est ouverte</h1>
        <p className="text-sm text-muted-foreground">Forfait {ctx.plan.name} · votre espace est utilisable dès maintenant.</p>
      </div>

      {needs2fa && (
        <section className="rounded-xl border border-brand bg-card p-5" aria-labelledby="proteger">
          <h2 id="proteger" className="font-semibold">
            Protégez votre compte
          </h2>
          <p className="mb-3 text-sm text-muted-foreground">
            La double authentification est obligatoire pour un administrateur : activez-la avant de payer ou de gérer la salle.
          </p>
          <Button nativeButton={false} render={<Link href="/securite/2fa" />} className={CTA}>
            Activer la double authentification
          </Button>
        </section>
      )}

      {firstInvoice && (
        <section className="rounded-xl border bg-card p-5" aria-labelledby="mois-offert">
          <h2 id="mois-offert" className="font-semibold">
            Premier mois offert jusqu&apos;au {formatDate(firstInvoice.trialEndsOn)}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Rien à payer aujourd&apos;hui. Votre première facture, {formatXof(firstInvoice.amountXof)} pour{" "}
            {firstInvoice.period}, sera émise le {formatDate(firstInvoice.issuedOn)} et payable sous{" "}
            {BILLING_RULES.paymentTermsDays} jours en Mobile Money.
          </p>
        </section>
      )}

      {billing && billing.open.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="regler">
          <h2 id="regler" className="font-semibold">
            Factures à régler
          </h2>
          <InvoiceList invoices={billing.open} canPay={!needs2fa} today={todayCalendar()} />
        </section>
      )}

      <section className="rounded-xl border bg-card p-5" aria-labelledby="demarrer">
        <h2 id="demarrer" className="mb-3 font-semibold">
          Pour bien démarrer
        </h2>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>
            <Link href="/admin/formules" className="text-brand hover:underline">
              Créez vos formules d&apos;abonnement
            </Link>
          </li>
          <li>
            <Link href="/admin/adherents/import" className="text-brand hover:underline">
              Importez vos adhérents depuis Excel
            </Link>
          </li>
          <li>
            <Link href="/admin/equipe" className="text-brand hover:underline">
              Ajoutez votre équipe d&apos;accueil
            </Link>
          </li>
        </ol>
        <div className="mt-4">
          <Button nativeButton={false} render={<Link href="/admin" />} variant="outline">
            Entrer dans mon espace
          </Button>
        </div>
      </section>
    </div>
  );
}
