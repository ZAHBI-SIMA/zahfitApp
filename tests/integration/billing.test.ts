/**
 * Sprint 13 — Facturation ZahDigit : premier mois offert, abonnement mensuel ou
 * annuel, relances, lecture seule, suspension et réactivation au paiement,
 * contre PostgreSQL (RLS actif).
 * Les journées sont simulées en passant la date du jour au cycle quotidien.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withDbContext, withTenant, type Tx } from "@/lib/db";
import {
  applySaasPaymentStatus,
  markInvoicePaid,
  platformDashboard,
  runBillingCycle,
  setBillingCycle,
  startInvoicePayment,
  startTenantBilling,
  voidSaasInvoice,
} from "@/modules/billing/billing.service";
import { getProvider } from "@/modules/payments/providers";
import { addDays, parseCalendarDate } from "@/modules/subscriptions/dates";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const PLAN = randomUUID();
const T = { tenantId: randomUUID(), userId: `bill-${run}` };
const A = { tenantId: randomUUID(), userId: `bill-a-${run}` };
const PLATFORM_USER = `bill-p-${run}`;
const T0 = parseCalendarDate("2027-03-01")!;
const day = (n: number) => addDays(T0, n);
const platform = <R>(fn: (tx: Tx) => Promise<R>) => withDbContext({ platform: true }, fn);
const sub = (tenantId = T.tenantId) => owner.tenantSubscription.findUniqueOrThrow({ where: { tenantId } });
const invoices = (tenantId = T.tenantId) => owner.saasInvoice.findMany({ where: { tenantId }, orderBy: { number: "asc" } });

async function createGym(gym: typeof T, name: string, slug: string) {
  await owner.tenant.create({ data: { id: gym.tenantId, slug, name, saasPlanId: PLAN } });
  await owner.tenantMembership.create({ data: { tenantId: gym.tenantId, userId: gym.userId, role: "ADMIN" } });
}

/** Paiement Mobile Money d'une facture par la salle, confirmé le jour donné. */
async function payOnline(gym: typeof T, invoiceId: string, amountXof: number, on: Date) {
  const sandbox = getProvider("sandbox")!;
  const { paymentId } = await withTenant(gym.tenantId, gym.userId, (tx) =>
    startInvoicePayment(tx, gym, invoiceId, sandbox, () => ({ returnUrl: "http://test", notifyUrl: "http://test/webhook" })),
  );
  expect((await applySaasPaymentStatus(paymentId, "SUCCEEDED", amountXof, on)).outcome).toBe("confirmed");
  return paymentId;
}

beforeAll(async () => {
  await owner.user.createMany({
    data: [T.userId, A.userId, PLATFORM_USER].map((id) => ({ id, name: id, email: `${id}@test.local` })),
  });
  await owner.saasPlan.create({
    data: {
      id: PLAN,
      code: `BILL_${run.toUpperCase().replace(/[^A-Z0-9]/g, "X")}`,
      name: "Facturation test",
      monthlyPriceXof: 30_000,
      features: [],
    },
  });
  await createGym(T, "Salle facturée", `bill-${run}`);
  await platform((tx) => startTenantBilling(tx, PLATFORM_USER, T.tenantId, T0));
});

afterAll(async () => {
  const where = { tenantId: { in: [T.tenantId, A.tenantId] } };
  await owner.saasPayment.deleteMany({ where });
  await owner.saasInvoice.deleteMany({ where });
  await owner.tenantSubscription.deleteMany({ where });
  await owner.auditLog.deleteMany({ where });
  await owner.auditLog.deleteMany({ where: { actorUserId: PLATFORM_USER } });
  await owner.tenantMembership.deleteMany({ where });
  await owner.tenant.deleteMany({ where: { id: { in: [T.tenantId, A.tenantId] } } });
  await owner.saasPlan.delete({ where: { id: PLAN } });
  await owner.user.deleteMany({ where: { id: { in: [T.userId, A.userId, PLATFORM_USER] } } });
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Premier mois offert, puis abonnement mensuel", () => {
  it("à l'ouverture : formule mensuelle, aucune facture, rien à payer pendant 30 jours", async () => {
    expect(await sub()).toMatchObject({ status: "TRIALING", billingCycle: "MONTHLY", trialEndsOn: day(30) });
    await runBillingCycle(day(30));
    expect((await sub()).status).toBe("TRIALING");
    expect(await invoices()).toEqual([]);
  });

  it("fin du mois offert : première période facturée d'avance, sans frais d'installation", async () => {
    await runBillingCycle(day(31));
    expect(await sub()).toMatchObject({ status: "ACTIVE", currentPeriodStart: day(31) });
    const all = await invoices();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: "MONTHLY", amountXof: 30_000, status: "OPEN", periodStart: day(31), dueOn: day(38) });
    expect(all[0].number).toMatch(/^ZD-\d{6,}$/);
  });
});

describe("Retard et règlement", () => {
  let paymentId = "";

  it("J+1 en retard, J+7 lecture seule, J+15 suspension (avec relances)", async () => {
    await runBillingCycle(day(35)); // J-3 : relance avant échéance
    await runBillingCycle(day(39));
    expect((await sub()).status).toBe("PAST_DUE");
    await runBillingCycle(day(45));
    expect((await sub()).status).toBe("READ_ONLY");
    await runBillingCycle(day(53));
    expect((await sub()).status).toBe("SUSPENDED");
    const tenant = await owner.tenant.findUniqueOrThrow({ where: { id: T.tenantId } });
    expect(tenant.status).toBe("SUSPENDED");
    expect(tenant.suspendedReason).toMatch(/^Facture ZD-\d+ impayée/);
    expect((await invoices())[0].remindersSent).toEqual(["J-3", "J+1", "J+7", "J+15"]);
  });

  it("paiement Mobile Money : salle réactivée, nouvelle période dès le jour même", async () => {
    const [first] = await invoices();
    paymentId = await payOnline(T, first.id, 30_000, day(53));
    const all = await invoices();
    expect(all[0]).toMatchObject({ status: "PAID", paymentMethod: "MOBILE_MONEY" });
    expect(all[1]).toMatchObject({ kind: "MONTHLY", status: "OPEN", periodStart: day(53) });
    expect(await sub()).toMatchObject({ status: "ACTIVE", currentPeriodStart: day(53) });
    expect((await owner.tenant.findUniqueOrThrow({ where: { id: T.tenantId } })).status).toBe("ACTIVE");
  });

  it("notification rejouée : sans effet", async () => {
    expect((await applySaasPaymentStatus(paymentId, "SUCCEEDED", 30_000, day(53))).outcome).toBe("already_processed");
  });

  it("rattrapage des périodes, sans doublon si la tâche repasse", async () => {
    const open = (await invoices()).find((i) => i.status === "OPEN")!;
    await platform((tx) =>
      markInvoicePaid(tx, PLATFORM_USER, { invoiceId: open.id, method: "TRANSFER", reference: "VIR-1" }, day(55)),
    );
    await runBillingCycle(day(95));
    await runBillingCycle(day(95));
    const all = await invoices();
    expect(all.length).toBe(3);
    expect(new Set(all.map((i) => i.periodStart?.toISOString())).size).toBe(3);
  });

  it("annulation d'une facture par ZahDigit : plus due, statut recalculé", async () => {
    const open = (await invoices()).filter((i) => i.status === "OPEN");
    for (const i of open) {
      await platform((tx) => voidSaasInvoice(tx, PLATFORM_USER, { invoiceId: i.id, reason: "Geste commercial" }, day(95)));
    }
    expect((await sub()).status).toBe("ACTIVE");
    await expect(
      platform((tx) => voidSaasInvoice(tx, PLATFORM_USER, { invoiceId: open[0].id, reason: "Encore" }, day(95))),
    ).rejects.toThrow(/ouverte/);
  });
});

describe("Garanties de la base", () => {
  it("une salle ne peut ni régler, ni supprimer une facture, ni changer son abonnement", async () => {
    const [first] = await invoices();
    await expect(
      withTenant(T.tenantId, T.userId, (tx) =>
        tx.saasInvoice.update({ where: { id: first.id }, data: { status: "VOID", voidReason: "x" } }),
      ),
    ).rejects.toThrow();
    await expect(withTenant(T.tenantId, T.userId, (tx) => tx.saasInvoice.deleteMany({ where: { id: first.id } }))).rejects.toThrow();
    await expect(
      withTenant(T.tenantId, T.userId, (tx) =>
        tx.tenantSubscription.update({ where: { tenantId: T.tenantId }, data: { billingCycle: "ANNUAL" } }),
      ),
    ).rejects.toThrow();
  });

  it("une facture émise est figée, même pour la plateforme", async () => {
    const [first] = await invoices();
    await expect(platform((tx) => tx.saasInvoice.update({ where: { id: first.id }, data: { amountXof: 1 } }))).rejects.toThrow();
  });

  it("tableau de bord : MRR et salles payantes", async () => {
    const kpi = await platform((tx) => platformDashboard(tx));
    expect(kpi.mrrXof).toBeGreaterThanOrEqual(30_000);
    expect(kpi.payingTenants).toBeGreaterThanOrEqual(1);
  });
});

// En dernier : le cycle quotidien parcourt toutes les salles, y compris la mensuelle.
describe("Abonnement annuel", () => {
  const U0 = parseCalendarDate("2028-01-10")!;
  const on = (n: number) => addDays(U0, n);
  const bills = () => invoices(A.tenantId);

  beforeAll(async () => {
    await createGym(A, "Salle annuelle", `bill-a-${run}`);
    await platform((tx) => startTenantBilling(tx, PLATFORM_USER, A.tenantId, U0, "ANNUAL"));
  });

  it("premier mois offert, puis la première année avec 2 mois de réduction", async () => {
    expect(await sub(A.tenantId)).toMatchObject({ status: "TRIALING", billingCycle: "ANNUAL", trialEndsOn: on(30) });
    expect(await bills()).toEqual([]);
    await runBillingCycle(on(31));
    const all = await bills();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ kind: "ANNUAL", amountXof: 300_000, periodStart: on(31), dueOn: on(38) });
  });

  it("suspendue puis réglée : l'année payée n'est pas facturée une seconde fois", async () => {
    await runBillingCycle(on(53));
    expect((await sub(A.tenantId)).status).toBe("SUSPENDED");
    const [first] = await bills();
    await payOnline(A, first.id, 300_000, on(53));
    expect(await sub(A.tenantId)).toMatchObject({ status: "ACTIVE", currentPeriodStart: on(31) });
    expect(await bills()).toHaveLength(1);
  });

  it("deuxième année : plein tarif (12 mois), une seule facture", async () => {
    const next = addDays((await sub(A.tenantId)).currentPeriodEnd!, 1);
    await runBillingCycle(next);
    await runBillingCycle(next);
    const all = await bills();
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ kind: "ANNUAL", amountXof: 360_000, periodStart: next });
  });

  it("passage en mensuel par ZahDigit : appliqué à la facture suivante", async () => {
    const second = (await bills())[1];
    await platform((tx) =>
      markInvoicePaid(tx, PLATFORM_USER, { invoiceId: second.id, method: "TRANSFER", reference: "VIR-2" }, second.issuedOn),
    );
    const change = () =>
      platform((tx) => setBillingCycle(tx, PLATFORM_USER, { tenantId: A.tenantId, billingCycle: "MONTHLY" }));
    await change();
    await expect(change()).rejects.toThrow(/déjà/);
    expect(await bills()).toHaveLength(2);
    const next = addDays((await sub(A.tenantId)).currentPeriodEnd!, 1);
    await runBillingCycle(next);
    expect((await bills())[2]).toMatchObject({ kind: "MONTHLY", amountXof: 30_000, periodStart: next });
  });
});
