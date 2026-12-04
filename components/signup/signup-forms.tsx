"use client";

import { useState } from "react";
import { Checkbox, Field, FormMessage } from "@/components/forms/form-feedback";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatXof } from "@/lib/format";
import type { SaasBillingCycle } from "@/lib/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { annualPriceXof, BILLING_CYCLE_LABELS, BILLING_CYCLES, BILLING_RULES } from "@/modules/billing/billing.rules";
import { activateSignupAction, requestSignupAction } from "@/modules/signup/signup.actions";
import { PASSWORD_MIN } from "@/modules/signup/signup.schema";

type Plan = { code: string; name: string; monthlyPriceXof: number };

const CTA = "h-12 w-full bg-brand text-base font-semibold text-brand-foreground hover:bg-brand/90";

const STEPS = ["Forfait", "E-mail", "Mot de passe", "Votre espace"];

/** Où en est le prospect dans le tunnel (1 à 4). */
export function FunnelSteps({ current }: { current: 1 | 2 | 3 | 4 }) {
  return (
    <ol className="mb-8 grid grid-cols-4 gap-2" aria-label={`Étape ${current} sur ${STEPS.length}`}>
      {STEPS.map((label, i) => (
        <li key={label} aria-current={i + 1 === current ? "step" : undefined} className="flex flex-col gap-1.5">
          <span className={cn("h-1.5 rounded-full", i < current ? "bg-brand" : "bg-border")} />
          <span className={cn("text-xs", i + 1 === current ? "font-semibold" : "text-muted-foreground")}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

function Term({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="shrink-0 font-semibold">{value}</dd>
    </div>
  );
}

/** Ce que le prospect paiera, et quand. Montants et délais viennent des règles de facturation. */
export function BillingTerms({ plan, cycle }: { plan: { name: string; monthlyPriceXof: number }; cycle: SaasBillingCycle }) {
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-base font-semibold">
        Forfait {plan.name}, formule {BILLING_CYCLE_LABELS[cycle].toLowerCase()}
      </p>
      <dl className="flex flex-col gap-2">
        <Term label="À payer maintenant" value={formatXof(0)} />
        <Term label={`Premier mois (${BILLING_RULES.trialDays} jours)`} value="Offert" />
        <div className="flex flex-col gap-2 border-t pt-2">
          {cycle === "ANNUAL" ? (
            <>
              <Term
                label={`Ensuite, la première année (${BILLING_RULES.annualDiscountMonths} mois de réduction)`}
                value={formatXof(annualPriceXof(plan.monthlyPriceXof, true))}
              />
              <Term label="Puis chaque année" value={formatXof(annualPriceXof(plan.monthlyPriceXof, false))} />
            </>
          ) : (
            <Term label="Ensuite, chaque mois d'avance" value={formatXof(plan.monthlyPriceXof)} />
          )}
        </div>
      </dl>
      <p className="text-xs text-muted-foreground">
        Aucun frais d&apos;installation. Chaque facture se règle en Mobile Money sous {BILLING_RULES.paymentTermsDays} jours.
        Retard : lecture seule après {BILLING_RULES.readOnlyAfterDays} jours, suspension après{" "}
        {BILLING_RULES.suspendAfterDays} jours ; vos données sont conservées.
      </p>
    </div>
  );
}

const CHOICE =
  "flex cursor-pointer flex-col rounded-lg border p-3 has-checked:border-brand has-checked:bg-brand/10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50";

const CYCLE_HINTS: Record<SaasBillingCycle, string> = {
  MONTHLY: "Vous payez chaque mois",
  ANNUAL: `${BILLING_RULES.annualDiscountMonths} mois de réduction la première année`,
};

export function SubscribeForm({
  plans,
  initialPlan,
  initialCycle,
}: {
  plans: Plan[];
  initialPlan: string;
  initialCycle: SaasBillingCycle;
}) {
  const { state, pending, onSubmit } = useFormAction(requestSignupAction);
  const [code, setCode] = useState(initialPlan);
  const [cycle, setCycle] = useState(initialCycle);
  const plan = plans.find((p) => p.code === code) ?? plans[0];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px] lg:items-start">
      <form onSubmit={onSubmit} className="flex flex-col gap-5 rounded-xl border bg-card p-5" noValidate>
        <FormMessage state={state} />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Votre formule de paiement</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {BILLING_CYCLES.map((c) => (
              <label key={c} className={CHOICE}>
                <input
                  type="radio"
                  name="billingCycle"
                  value={c}
                  checked={c === cycle}
                  onChange={() => setCycle(c)}
                  className="sr-only"
                />
                <span className="font-semibold">{BILLING_CYCLE_LABELS[c]}</span>
                <span className="text-xs text-muted-foreground">{CYCLE_HINTS[c]}</span>
              </label>
            ))}
          </div>
          {state.errors?.billingCycle && <p className="text-xs text-destructive">{state.errors.billingCycle[0]}</p>}
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Votre forfait</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {plans.map((p) => (
              <label key={p.code} className={CHOICE}>
                <input
                  type="radio"
                  name="planCode"
                  value={p.code}
                  checked={p.code === code}
                  onChange={() => setCode(p.code)}
                  className="sr-only"
                />
                <span className="font-semibold">{p.name}</span>
                <span className="text-xs text-muted-foreground">
                  {cycle === "ANNUAL"
                    ? `${formatXof(annualPriceXof(p.monthlyPriceXof, true))} la 1re année`
                    : `${formatXof(p.monthlyPriceXof)} / mois`}
                </span>
              </label>
            ))}
          </div>
          {state.errors?.planCode && <p className="text-xs text-destructive">{state.errors.planCode[0]}</p>}
        </fieldset>
        {/* Piège à robots : invisible pour un humain, ignoré par les lecteurs d'écran. */}
        <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="gymName" label="Nom de la salle *" state={state} className="sm:col-span-2">
            <Input id="gymName" name="gymName" autoComplete="organization" required className="h-11" />
          </Field>
          <Field name="ownerName" label="Votre nom *" state={state}>
            <Input id="ownerName" name="ownerName" autoComplete="name" required className="h-11" />
          </Field>
          <Field name="phone" label="Téléphone *" state={state} hint="Ex. 07 01 02 03 04">
            <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required className="h-11" />
          </Field>
          <Field name="email" label="E-mail *" state={state} hint="Votre identifiant de connexion" className="sm:col-span-2">
            <Input id="email" name="email" type="email" autoComplete="email" required className="h-11" />
          </Field>
          <Field name="city" label="Ville *" state={state}>
            <Input id="city" name="city" autoComplete="address-level2" defaultValue="Abidjan" required className="h-11" />
          </Field>
          <Field name="commune" label="Commune ou quartier" state={state}>
            <Input id="commune" name="commune" className="h-11" />
          </Field>
        </div>
        <div className="flex flex-col gap-1">
          <Checkbox name="conditions" label="J'accepte les conditions de facturation du forfait choisi." />
          {state.errors?.conditions && <p className="text-xs text-destructive">{state.errors.conditions[0]}</p>}
        </div>
        <Button type="submit" disabled={pending} className={CTA}>
          {pending ? "Envoi…" : "Recevoir mon lien d'ouverture"}
        </Button>
        <p className="text-xs text-muted-foreground">
          Vos coordonnées servent uniquement à ouvrir et gérer votre espace ZAHFIT.
        </p>
      </form>
      <aside className="rounded-xl border bg-card p-5 lg:sticky lg:top-6" aria-live="polite">
        <BillingTerms plan={plan} cycle={cycle} />
      </aside>
    </div>
  );
}

export function ActivateForm({ token, hasAccount }: { token: string; hasAccount: boolean }) {
  const { state, pending, onSubmit } = useFormAction(activateSignupAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="token" value={token} />
      {hasAccount ? (
        <p className="rounded-lg border p-3 text-sm">
          Cette adresse a déjà un compte ZAHFIT : votre mot de passe ne change pas.
        </p>
      ) : (
        <>
          <Field name="password" label="Choisissez un mot de passe" state={state} hint={`${PASSWORD_MIN} caractères minimum`}>
            <Input id="password" name="password" type="password" autoComplete="new-password" required className="h-11" />
          </Field>
          <Field name="passwordConfirm" label="Confirmez le mot de passe" state={state}>
            <Input id="passwordConfirm" name="passwordConfirm" type="password" autoComplete="new-password" required className="h-11" />
          </Field>
        </>
      )}
      <Button type="submit" disabled={pending} className={CTA}>
        {pending ? "Ouverture de votre salle…" : "Ouvrir ma salle"}
      </Button>
    </form>
  );
}
