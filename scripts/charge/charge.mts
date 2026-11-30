/**
 * Test de charge ZAHFIT (Phase 5) — objectif du plan : 50 salles × 2 000
 * adhérents, scan < 1 s, pages < 3 s.
 *
 *   pnpm charge                         # 50 salles × 2 000 adhérents, puis nettoyage
 *   pnpm charge -- --salles=10 --adherents=500 --garder
 *
 * S'exécute UNIQUEMENT sur la base de TEST (refus sinon). Les données sont
 * insérées en masse avec le rôle propriétaire, puis TOUTES les mesures
 * passent par le rôle applicatif, RLS actif, comme en production :
 *  - scans QR simultanés (10 accueils à la fois) — chemin complet du contrôle d'accès ;
 *  - requêtes des pages les plus lourdes (tableau de bord, recherche, listes, statistiques).
 * Une page = requêtes mesurées ici + rendu (quelques dizaines de ms) : la
 * cible « page < 3 s » se vérifie donc avec une marge large sur ces durées.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";

// --- Arguments et garde-fous --------------------------------------------------------
const arg = (name: string, fallback: number) => {
  const raw = process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
  const n = raw ? Number(raw) : fallback;
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} invalide`);
  return n;
};
const TENANTS = arg("salles", 50);
const MEMBERS = arg("adherents", 2000);
const KEEP = process.argv.includes("--garder");
const SCANS = arg("scans", 500);
const CONCURRENCY = arg("simultanes", 10);

const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_MIGRATE_DATABASE_URL;
const dbName = (url?: string) => (url ? new URL(url).pathname.slice(1) : "");
if (!appUrl || !ownerUrl || !dbName(appUrl).includes("test") || dbName(appUrl) !== dbName(ownerUrl)) {
  console.error("Refus : TEST_DATABASE_URL et TEST_MIGRATE_DATABASE_URL doivent désigner la MÊME base de test.");
  process.exit(1);
}
// lib/db lit DATABASE_URL à l'import : on le pointe sur la base de test AVANT tout import.
process.env.DATABASE_URL = appUrl;
process.env.ACCESS_QR_SECRET ||= "charge-secret-charge-secret-charge-secret";

const { createPrismaClient, prisma, withTenant, withDbContext } = await import("@/lib/db");
const { checkAccess } = await import("@/modules/access/access.service");
const { tenantDayKey } = await import("@/modules/access/keys");
const { buildQrToken, dayOfWindow, deriveMemberKey, windowOf } = await import("@/modules/access/token");
const { dashboardStats, subscriptionReport } = await import("@/modules/subscriptions/subscriptions.service");
const { searchMembers } = await import("@/modules/members/members.service");
const { comparePeriods, revenueByPlan, retentionCohorts } = await import("@/modules/reports/reports.service");
const { listPayments } = await import("@/modules/payments/payments.service");
const { platformDashboard } = await import("@/modules/billing/billing.service");
const { addDays, todayCalendar } = await import("@/modules/subscriptions/dates");
type Tx = import("@/lib/db").Tx;

const owner = createPrismaClient(ownerUrl);
const run = randomUUID().slice(0, 6);
const today = todayCalendar();
const now = new Date();
const STAFF = `charge-${run}`;
const FIRST = ["Awa", "Koffi", "Aya", "Yao", "Fatou", "Moussa", "Mariam", "Ibrahim", "Adjoua", "Serge"];
const LAST = ["Koné", "Kouassi", "Traoré", "Bamba", "Diallo", "Ouattara", "Coulibaly", "Yao", "N'Guessan", "Touré"];

// --- Outils de mesure ------------------------------------------------------------------
const ms = (t0: number) => performance.now() - t0;
function stats(samples: number[]) {
  const s = [...samples].sort((a, b) => a - b);
  const q = (p: number) => s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
  return { n: s.length, p50: q(50), p95: q(95), max: s[s.length - 1] };
}
async function pool(count: number, size: number, fn: (i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < count) await fn(next++);
    }),
  );
}
async function chunked<T>(rows: T[], size: number, insert: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await insert(rows.slice(i, i + size));
}

// --- 1. Données synthétiques -----------------------------------------------------------
type Seeded = { tenantId: string; activeMembers: string[] };
const seeded: Seeded[] = [];

async function seed() {
  const t0 = performance.now();
  await owner.user.create({ data: { id: STAFF, name: "Accueil charge", email: `${STAFF}@charge.local` } });
  for (let t = 0; t < TENANTS; t++) {
    const tenantId = randomUUID();
    await owner.tenant.create({
      data: { id: tenantId, slug: `charge-${run}-${t}`, name: `Charge ${t + 1}`, memberSeq: MEMBERS, onboardingDoneAt: now },
    });
    await owner.tenantMembership.create({ data: { tenantId, userId: STAFF, role: "ADMIN" } });
    const plan = await owner.membershipPlan.create({
      data: { tenantId, name: "Mensuel", priceXof: 15_000, durationValue: 1, durationUnit: "MONTH" },
    });

    const members = Array.from({ length: MEMBERS }, (_, i) => ({
      id: randomUUID(),
      tenantId,
      code: `ADH-${String(i + 1).padStart(6, "0")}`,
      firstName: FIRST[i % FIRST.length],
      lastName: `${LAST[(i * 7) % LAST.length]} ${i}`,
      phone: `+22507${String(t).padStart(2, "0")}${String(i).padStart(6, "0")}`,
      consentSms: i % 3 === 0,
    }));
    await chunked(members, 2000, (part) => owner.member.createMany({ data: part }));

    // 85 % d'abonnés actifs (payés), 10 % expirés, 5 % sans abonnement.
    const subs: Prisma.SubscriptionCreateManyInput[] = [];
    const payments: Prisma.PaymentCreateManyInput[] = [];
    const logs: Prisma.AccessLogCreateManyInput[] = [];
    const activeMembers: string[] = [];
    members.forEach((m, i) => {
      const r = i % 20;
      if (r === 19) return;
      const active = r < 17;
      const start = active ? addDays(today, -(i % 25)) : addDays(today, -60);
      const subscriptionId = randomUUID();
      subs.push({
        id: subscriptionId,
        tenantId,
        memberId: m.id,
        planId: plan.id,
        planName: "Mensuel",
        priceXof: 15_000,
        durationValue: 1,
        durationUnit: "MONTH",
        startDate: start,
        endDate: addDays(start, 29),
        status: active ? "ACTIVE" : "EXPIRED",
        activatedAt: start,
      });
      payments.push({
        tenantId,
        memberId: m.id,
        subscriptionId,
        amountXof: 15_000,
        method: i % 2 ? "CASH" : "MOBILE_MONEY",
        status: "SUCCEEDED",
        paidAt: start,
      });
      if (active) activeMembers.push(m.id);
      // Historique : 3 passages sur les 30 derniers jours (aucun aujourd'hui : anti-retour libre).
      for (let k = 1; k <= 3; k++) {
        logs.push({
          tenantId,
          memberId: m.id,
          subscriptionId,
          method: "QR",
          granted: true,
          reason: "GRANTED",
          occurredAt: new Date(now.getTime() - (k * 7 + (i % 5)) * 86_400_000),
        });
      }
    });
    await chunked(subs, 5000, (part) => owner.subscription.createMany({ data: part }));
    await chunked(payments, 5000, (part) => owner.payment.createMany({ data: part }));
    await chunked(logs, 5000, (part) => owner.accessLog.createMany({ data: part }));
    seeded.push({ tenantId, activeMembers });
    process.stdout.write(`\r  salles créées : ${t + 1}/${TENANTS}`);
  }
  await owner.$executeRawUnsafe("ANALYZE");
  console.log(`\n  ${TENANTS * MEMBERS} adhérents, ~${TENANTS * MEMBERS * 3} passages — ${(ms(t0) / 1000).toFixed(1)} s`);
}

// --- 2. Mesures -------------------------------------------------------------------------
const results: { label: string; target: number; s: ReturnType<typeof stats> }[] = [];

async function measure(label: string, target: number, samples: number, fn: (i: number) => Promise<unknown>, concurrency = 1) {
  const times: number[] = [];
  await pool(samples, concurrency, async (i) => {
    const t0 = performance.now();
    await fn(i);
    times.push(ms(t0));
  });
  results.push({ label, target, s: stats(times) });
}

const pick = <T,>(list: T[], i: number) => list[(i * 7919) % list.length];

async function qr(tenantId: string, memberId: string) {
  const window = windowOf(now.getTime());
  const key = await deriveMemberKey(tenantDayKey(tenantId, dayOfWindow(window)), memberId);
  return buildQrToken(key, memberId, window);
}

async function bench() {
  const inT = <T,>(tenantId: string, fn: (tx: Tx) => Promise<T>) => withTenant(tenantId, STAFF, fn);
  const range = { from: addDays(today, -30), to: addDays(today, 1) };

  // Chaque adhérent n'est scanné qu'une fois : aucun refus anti-retour ne fausse la mesure.
  const scans = Array.from({ length: SCANS }, (_, i) => {
    const t = seeded[i % seeded.length];
    return { tenantId: t.tenantId, memberId: t.activeMembers[Math.floor(i / seeded.length) % t.activeMembers.length] };
  });
  const credentials = await Promise.all(scans.map((s) => qr(s.tenantId, s.memberId)));
  let denied = 0;
  await measure(
    `Scan QR (${CONCURRENCY} accueils simultanés)`,
    1000,
    SCANS,
    async (i) => {
      const r = await inT(scans[i].tenantId, (tx) =>
        checkAccess(tx, { tenantId: scans[i].tenantId, userId: STAFF }, { credential: credentials[i] }, now),
      );
      if (!r.granted) denied++;
    },
    CONCURRENCY,
  );

  const tenants = seeded.map((s) => s.tenantId);
  await measure("Tableau de bord de la salle", 3000, 30, (i) => inT(pick(tenants, i), (tx) => dashboardStats(tx, today)));
  await measure("Recherche d'adhérent (« kou »)", 3000, 30, (i) => inT(pick(tenants, i), (tx) => searchMembers(tx, { q: "kou" })));
  await measure("Liste des adhérents (page 1)", 3000, 30, (i) => inT(pick(tenants, i), (tx) => searchMembers(tx, {})));
  await measure("Abonnements à renouveler", 3000, 30, (i) =>
    inT(pick(tenants, i), (tx) => subscriptionReport(tx, "a-renouveler", today)),
  );
  await measure("Paiements du mois", 3000, 30, (i) => inT(pick(tenants, i), (tx) => listPayments(tx, range)));
  await measure("Statistiques (périodes + formules)", 3000, 20, (i) =>
    inT(pick(tenants, i), async (tx) => {
      await comparePeriods(tx, range);
      await revenueByPlan(tx, range);
    }),
  );
  await measure("Cohortes de rétention (6 mois)", 3000, 10, (i) => inT(pick(tenants, i), (tx) => retentionCohorts(tx, today)));
  await measure("Tableau de bord ZahDigit (toutes salles)", 3000, 5, () =>
    withDbContext({ userId: STAFF, platform: true }, (tx) => platformDashboard(tx)),
  );
  return denied;
}

// --- 3. Nettoyage ------------------------------------------------------------------------
async function cleanup() {
  const ids = seeded.map((s) => s.tenantId);
  const where = { tenantId: { in: ids } };
  await owner.accessLog.deleteMany({ where });
  await owner.payment.deleteMany({ where });
  await owner.subscription.deleteMany({ where });
  await owner.member.deleteMany({ where });
  await owner.membershipPlan.deleteMany({ where });
  await owner.auditLog.deleteMany({ where });
  await owner.tenantMembership.deleteMany({ where });
  await owner.tenant.deleteMany({ where: { id: { in: ids } } });
  await owner.user.deleteMany({ where: { id: STAFF } });
}

// --- Exécution ---------------------------------------------------------------------------
console.log(`ZAHFIT — test de charge : ${TENANTS} salles × ${MEMBERS} adhérents (base ${dbName(appUrl)})`);
let failed = false;
try {
  await seed();
  const denied = await bench();
  console.log("\n| Mesure | Échantillons | p50 (ms) | p95 (ms) | max (ms) | Cible p95 | Résultat |");
  console.log("|---|---:|---:|---:|---:|---:|---|");
  for (const r of results) {
    const ok = r.s.p95 <= r.target;
    failed ||= !ok;
    const f = (v: number) => v.toFixed(0);
    console.log(`| ${r.label} | ${r.s.n} | ${f(r.s.p50)} | ${f(r.s.p95)} | ${f(r.s.max)} | < ${r.target} | ${ok ? "OK" : "DÉPASSÉ"} |`);
  }
  if (denied) {
    failed = true;
    console.log(`\n${denied} scan(s) refusé(s) alors que l'abonnement était actif : à analyser.`);
  }
} finally {
  if (KEEP) console.log(`\nDonnées conservées (salles « charge-${run}-* »).`);
  else {
    await cleanup();
    console.log("\nDonnées de charge supprimées.");
  }
  await owner.$disconnect();
  await prisma.$disconnect();
}
process.exit(failed ? 1 : 0);
