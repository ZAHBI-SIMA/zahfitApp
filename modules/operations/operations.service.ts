import { timingSafeEqual } from "node:crypto";
import { prisma, withDbContext, type Tx } from "@/lib/db";
import { activeOnlineProvider } from "@/modules/payments/providers";
import { whatsappConfigured } from "@/modules/messaging/providers";

/**
 * Exploitation : tâches planifiées (contrôle d'accès commun, suivi des
 * exécutions) et état de santé de la plateforme (route /api/sante, page
 * /statut). Objectif de disponibilité : 99,5 % (≈ 3 h 39 d'indisponibilité
 * tolérée par mois).
 */

export const JOBS = {
  paiements: { label: "Rapprochement des paiements en ligne", every: "toutes les 5 minutes", staleAfterMinutes: 30 },
  notifications: { label: "Rappels et e-mails en attente", every: "toutes les heures", staleAfterMinutes: 3 * 60 },
  planning: { label: "Prolongation du planning des cours", every: "chaque jour", staleAfterMinutes: 26 * 60 },
  facturation: { label: "Facturation ZahDigit", every: "chaque jour", staleAfterMinutes: 26 * 60 },
} as const;
export type JobName = keyof typeof JOBS;

export type JobState = "ok" | "late" | "failing" | "never" | "unavailable";
export type OverallStatus = "ok" | "degraded" | "down";

type JobRow = { lastSucceededAt: Date | null; lastFailedAt: Date | null } | undefined;

/** État d'une tâche : en échec si sa dernière exécution a échoué, en retard si trop ancienne. */
export function jobState(job: JobName, run: JobRow, now = new Date(), trackingAvailable = true): JobState {
  if (!trackingAvailable) return "unavailable";
  if (!run || (!run.lastSucceededAt && !run.lastFailedAt)) return "never";
  if (run.lastFailedAt && (!run.lastSucceededAt || run.lastFailedAt > run.lastSucceededAt)) return "failing";
  const ageMinutes = (now.getTime() - run.lastSucceededAt!.getTime()) / 60_000;
  return ageMinutes > JOBS[job].staleAfterMinutes ? "late" : "ok";
}

/** État global : hors service si la base ne répond pas, dégradé si une tâche n'est pas à jour. */
export function overallStatus(databaseUp: boolean, jobs: JobState[]): OverallStatus {
  if (!databaseUp) return "down";
  return jobs.every((s) => s === "ok") ? "ok" : "degraded";
}

const platform = <T>(fn: (tx: Tx) => Promise<T>) => withDbContext({ platform: true }, fn);

const short = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300);

/**
 * Route planifiée : vérifie « Authorization: Bearer <CRON_SECRET> » (comparaison
 * à temps constant), exécute la tâche et enregistre son résultat. Une tâche
 * en échec répond 500 : le planificateur la signale, la page de statut aussi.
 */
export async function runCronJob(request: Request, job: JobName, task: () => Promise<unknown>): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET non configuré." }, { status: 503 });
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return Response.json({ error: "Non autorisé." }, { status: 401 });
  }

  const started = new Date();
  await platform((tx) =>
    tx.jobRun.upsert({ where: { job }, create: { job, lastStartedAt: started }, update: { lastStartedAt: started } }),
  );
  try {
    const result = await task();
    const durationMs = Date.now() - started.getTime();
    await platform((tx) =>
      tx.jobRun.update({ where: { job }, data: { lastSucceededAt: new Date(), lastDurationMs: durationMs } }),
    );
    return Response.json(result ?? { ok: true });
  } catch (error) {
    const durationMs = Date.now() - started.getTime();
    console.error(`[cron:${job}] échec`, short(error));
    try {
      await platform((tx) =>
        tx.jobRun.update({
          where: { job },
          data: { lastFailedAt: new Date(), lastError: short(error), lastDurationMs: durationMs },
        }),
      );
    } catch (recordingError) {
      console.error(`[cron:${job}] impossible d'enregistrer l'échec`, short(recordingError));
    }
    return Response.json({ error: "La tâche a échoué." }, { status: 500 });
  }
}

/**
 * État de santé, sans donnée sensible : base (temps de réponse), tâches
 * planifiées, services configurés. Les messages d'erreur des tâches ne sont
 * PAS exposés publiquement (ils peuvent contenir des détails internes).
 */
export async function platformHealth(now = new Date()) {
  let databaseUp = false;
  let databaseMs: number | null = null;
  let trackingAvailable = false;
  let runs: { job: string; lastSucceededAt: Date | null; lastFailedAt: Date | null; lastDurationMs: number | null }[] = [];
  const t0 = performance.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseMs = Math.round(performance.now() - t0);
    databaseUp = true;
  } catch {
    databaseUp = false;
  }
  if (databaseUp) {
    try {
      runs = await platform((tx) => tx.jobRun.findMany());
      trackingAvailable = true;
    } catch (error) {
      console.error("[health] suivi des tâches indisponible", short(error));
    }
  }
  const byName = new Map(runs.map((r) => [r.job, r]));
  const jobs = (Object.keys(JOBS) as JobName[]).map((name) => {
    const run = byName.get(name);
    return {
      name,
      label: JOBS[name].label,
      every: JOBS[name].every,
      state: jobState(name, run, now, databaseUp && trackingAvailable),
      lastSucceededAt: run?.lastSucceededAt ?? null,
      lastDurationMs: run?.lastDurationMs ?? null,
    };
  });
  return {
    status: overallStatus(databaseUp, jobs.map((j) => j.state)),
    checkedAt: now,
    version: process.env.APP_VERSION || process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "dev",
    database: { up: databaseUp, latencyMs: databaseMs },
    services: {
      onlinePayments: activeOnlineProvider() !== null,
      email: Boolean(process.env.RESEND_API_KEY),
      whatsapp: whatsappConfigured(),
    },
    jobs,
  };
}
