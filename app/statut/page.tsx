import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Logo } from "@/components/shell/logo";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { platformHealth, type JobState, type OverallStatus } from "@/modules/operations/operations.service";

export const metadata: Metadata = { title: "État du service" };

const OVERALL: Record<OverallStatus, { label: string; className: string }> = {
  ok: { label: "Tous les services fonctionnent", className: "border-emerald-500/50 bg-emerald-500/10" },
  degraded: { label: "Service perturbé", className: "border-amber-500/50 bg-amber-500/10" },
  down: { label: "Service indisponible", className: "border-destructive/50 bg-destructive/10" },
};

const JOB_STATE: Record<JobState, { label: string; variant: "secondary" | "outline" | "destructive" }> = {
  ok: { label: "À jour", variant: "secondary" },
  late: { label: "En retard", variant: "destructive" },
  failing: { label: "En échec", variant: "destructive" },
  never: { label: "Jamais exécutée", variant: "outline" },
  unavailable: { label: "Suivi indisponible", variant: "destructive" },
};

/** Page de statut publique : l'état du service, sans donnée de salle. */
export default function StatusPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-10">
      <Logo />
      <h1 className="text-xl font-semibold">État du service ZAHFIT</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Vérification…</p>}>
        <Status />
      </Suspense>
    </main>
  );
}

async function Status() {
  await connection();
  const health = await platformHealth();
  const overall = OVERALL[health.status];

  return (
    <>
      <p role="status" className={cn("rounded-xl border p-4 font-medium", overall.className)}>
        {overall.label}
      </p>

      <section aria-labelledby="composants" className="rounded-xl border bg-card">
        <h2 id="composants" className="border-b px-4 py-3 text-sm font-medium">
          Composants
        </h2>
        <ul className="divide-y text-sm">
          <li className="flex items-center justify-between gap-3 px-4 py-3">
            <span>Application et base de données</span>
            <Badge variant={health.database.up ? "secondary" : "destructive"}>
              {health.database.up ? `Opérationnelle (${health.database.latencyMs} ms)` : "Indisponible"}
            </Badge>
          </li>
          <li className="flex items-center justify-between gap-3 px-4 py-3">
            <span>Paiement en ligne (Mobile Money)</span>
            <Badge variant={health.services.onlinePayments ? "secondary" : "outline"}>
              {health.services.onlinePayments ? "Actif" : "Non configuré"}
            </Badge>
          </li>
          <li className="flex items-center justify-between gap-3 px-4 py-3">
            <span>E-mails</span>
            <Badge variant={health.services.email ? "secondary" : "outline"}>
              {health.services.email ? "Actif" : "Non configuré"}
            </Badge>
          </li>
          <li className="flex items-center justify-between gap-3 px-4 py-3">
            <span>WhatsApp</span>
            <Badge variant={health.services.whatsapp ? "secondary" : "outline"}>
              {health.services.whatsapp ? "Actif" : "Non configuré"}
            </Badge>
          </li>
        </ul>
      </section>

      <section aria-labelledby="taches" className="rounded-xl border bg-card">
        <h2 id="taches" className="border-b px-4 py-3 text-sm font-medium">
          Tâches automatiques
        </h2>
        <ul className="divide-y text-sm">
          {health.jobs.map((job) => (
            <li key={job.name} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span>
                {job.label}
                <span className="block text-xs text-muted-foreground">
                  {job.every}
                  {job.lastSucceededAt && ` · dernière réussite le ${formatDateTime(job.lastSucceededAt)}`}
                </span>
              </span>
              <Badge variant={JOB_STATE[job.state].variant}>{JOB_STATE[job.state].label}</Badge>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-xs text-muted-foreground">
        Vérifié le {formatDateTime(health.checkedAt)} · version {health.version} · objectif de disponibilité 99,5 %.
      </p>
    </>
  );
}
