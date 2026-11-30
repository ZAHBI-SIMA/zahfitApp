/**
 * Phase 5 — Exploitation, contre PostgreSQL : tâches planifiées (accès,
 * suivi des exécutions), sonde de santé, limitation des parcours publics.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withTenant } from "@/lib/db";
import { consumeRateLimit } from "@/lib/rate-limit";
import { jobState, overallStatus, platformHealth, runCronJob } from "@/modules/operations/operations.service";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const SECRET = `cron-${run}`;
const call = (secret?: string) =>
  new Request("http://test/api/cron/planning", secret ? { headers: { authorization: `Bearer ${secret}` } } : undefined);

beforeAll(async () => {
  process.env.CRON_SECRET = SECRET;
  await owner.jobRun.deleteMany({ where: { job: { in: ["planning", "paiements"] } } });
});

afterAll(async () => {
  await owner.jobRun.deleteMany({ where: { job: { in: ["planning", "paiements"] } } });
  await owner.rateLimit.deleteMany({ where: { key: { startsWith: `zf:test-${run}` } } });
  delete process.env.CRON_SECRET;
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Tâches planifiées", () => {
  it("refuse sans le bon secret, sans rien enregistrer", async () => {
    expect((await runCronJob(call(), "planning", async () => ({}))).status).toBe(401);
    expect((await runCronJob(call("faux-secret-de-meme-longueur"), "planning", async () => ({}))).status).toBe(401);
    expect(await owner.jobRun.findUnique({ where: { job: "planning" } })).toBeNull();
  });

  it("exécution réussie : résultat renvoyé, réussite et durée enregistrées", async () => {
    const res = await runCronJob(call(SECRET), "planning", async () => ({ extended: 3 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ extended: 3 });
    const row = await owner.jobRun.findUniqueOrThrow({ where: { job: "planning" } });
    expect(row.lastSucceededAt).not.toBeNull();
    expect(row.lastDurationMs).toBeGreaterThanOrEqual(0);
  });

  it("échec : 500 sans détail interne, erreur enregistrée, tâche « en échec »", async () => {
    const res = await runCronJob(call(SECRET), "paiements", async () => {
      throw new Error("connexion au prestataire refusée");
    });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("prestataire");
    const row = await owner.jobRun.findUniqueOrThrow({ where: { job: "paiements" } });
    expect(row.lastError).toContain("prestataire");
    expect(jobState("paiements", row)).toBe("failing");
  });

  it("une salle ne lit ni ne modifie le suivi des tâches", async () => {
    const tenant = randomUUID();
    expect(await withTenant(tenant, "x", (tx) => tx.jobRun.findMany())).toEqual([]);
    await expect(
      withTenant(tenant, "x", (tx) => tx.jobRun.create({ data: { job: "forge", lastSucceededAt: new Date() } })),
    ).rejects.toThrow();
  });
});

describe("Sonde de santé", () => {
  it("base opérationnelle ; service dégradé tant qu'une tâche n'est pas à jour", async () => {
    const health = await platformHealth();
    expect(health.database.up).toBe(true);
    expect(health.status).toBe("degraded"); // « paiements » est en échec
    expect(health.jobs.find((j) => j.name === "planning")?.state).toBe("ok");
    expect(JSON.stringify(health)).not.toContain("prestataire"); // pas de message d'erreur public
  });

  it("règles d'état", () => {
    const now = new Date("2027-03-01T12:00:00Z");
    const ok = { lastSucceededAt: new Date("2027-03-01T11:58:00Z"), lastFailedAt: null };
    expect(jobState("paiements", ok, now)).toBe("ok");
    expect(jobState("paiements", { ...ok, lastSucceededAt: new Date("2027-03-01T11:00:00Z") }, now)).toBe("late");
    expect(jobState("facturation", { ...ok, lastSucceededAt: new Date("2027-03-01T00:00:00Z") }, now)).toBe("ok");
    expect(jobState("planning", undefined, now)).toBe("never");
    expect(jobState("planning", undefined, now, false)).toBe("unavailable");
    expect(overallStatus(false, ["ok"])).toBe("down");
    expect(overallStatus(true, ["ok", "late"])).toBe("degraded");
    expect(overallStatus(true, ["unavailable"])).toBe("degraded");
    expect(overallStatus(true, ["ok", "ok"])).toBe("ok");
  });
});

describe("Limitation des parcours publics", () => {
  it("bloque au-delà de la limite, puis repart à zéro avec une nouvelle fenêtre", async () => {
    const key = `test-${run}:signup`;
    const rule = { limit: 3, windowSeconds: 60 };
    const t0 = Date.now();
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit(key, rule, t0 + i * 1000));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect((await consumeRateLimit(key, rule, t0 + 61_000)).allowed).toBe(true);
  });

  it("appels simultanés : jamais plus que la limite", async () => {
    const key = `test-${run}:burst`;
    const rule = { limit: 5, windowSeconds: 60 };
    const now = Date.now();
    const results = await Promise.all(Array.from({ length: 12 }, () => consumeRateLimit(key, rule, now)));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });
});
