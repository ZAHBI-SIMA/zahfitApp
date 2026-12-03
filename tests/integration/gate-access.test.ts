/**
 * Entrée par le QR code de la salle (scanné par l'adhérent), contre
 * PostgreSQL (RLS actif). « Maintenant » : mercredi 10 mars 2027, 10:00.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withTenant, type Tx } from "@/lib/db";
import {
  checkAccess,
  getGate,
  recentGatePassages,
  renewGateCode,
  selfCheckIn,
  updateGateMode,
} from "@/modules/access/access.service";
import { GATE_WINDOW_SECONDS, gateUrl, posterCode, readGateCode, screenCode } from "@/modules/access/gate";
import { tenantDayKey } from "@/modules/access/keys";
import { buildQrToken, dayOfWindow, deriveMemberKey, windowOf } from "@/modules/access/token";
import { createMember } from "@/modules/members/members.service";
import { createPlan } from "@/modules/plans/plans.service";
import { parseCalendarDate } from "@/modules/subscriptions/dates";
import { assignSubscription, recordManualPayment } from "@/modules/subscriptions/subscriptions.service";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const d = (iso: string) => parseCalendarDate(iso)!;
const TODAY = d("2027-03-10");
const NOW = new Date("2027-03-10T10:00:00Z");
const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

const run = randomUUID().slice(0, 8);
const A = { tenantId: randomUUID(), userId: `gate-a-${run}` };
const B = { tenantId: randomUUID(), userId: `gate-b-${run}` };
const inA = <T>(fn: (tx: Tx) => Promise<T>) => withTenant(A.tenantId, A.userId, fn);
const inB = <T>(fn: (tx: Tx) => Promise<T>) => withTenant(B.tenantId, B.userId, fn);

let planId = "";
let seq = 0;
const memberUsers: string[] = [];

/** Adhérent de la salle A disposant d'un compte, avec ou sans abonnement payé. */
async function memberAccount({ subscribed = true } = {}) {
  seq++;
  const userId = `gate-m${seq}-${run}`;
  memberUsers.push(userId);
  await owner.user.create({ data: { id: userId, name: `Adhérent ${seq}`, email: `${userId}@test.local` } });
  const member = await inA((tx) =>
    createMember(tx, A, {
      firstName: "Porte",
      lastName: `M${seq}`,
      phone: `+22505432100${String(seq).padStart(2, "0")}`,
      email: null,
      birthDate: null,
      consentWhatsapp: false,
      consentSms: false,
      consentEmail: false,
    }),
  );
  await owner.member.update({ where: { id: member.id }, data: { userId } });
  if (subscribed) {
    const sub = await inA((tx) =>
      assignSubscription(tx, A, { memberId: member.id, planId, startDate: d("2027-03-05") }, TODAY),
    );
    await inA((tx) => recordManualPayment(tx, A, sub.id, { method: "CASH", providerRef: null }));
  }
  return { member, actor: { tenantId: A.tenantId, userId } };
}

type MemberActor = Awaited<ReturnType<typeof memberAccount>>["actor"];
const enter = (actor: MemberActor, code: string, at: Date = NOW, clientEventId: string = randomUUID()) =>
  withTenant(actor.tenantId, actor.userId, (tx) => selfCheckIn(tx, actor, { code, clientEventId }, at));

const poster = async () => posterCode(A.tenantId, (await inA((tx) => getGate(tx, A.tenantId))).gateQrVersion);

beforeAll(async () => {
  for (const [who, slug] of [
    [A, `ga-${run}`],
    [B, `gb-${run}`],
  ] as const) {
    await owner.user.create({ data: { id: who.userId, name: "Gérant", email: `${who.userId}@test.local` } });
    await owner.tenant.create({ data: { id: who.tenantId, slug, name: "Salle Porte" } });
  }
  planId = (
    await inA((tx) =>
      createPlan(tx, A, {
        name: "Mensuel",
        description: null,
        priceXof: 20_000,
        durationValue: 1,
        durationUnit: "MONTH",
        benefits: [],
        allowedDays: [],
        accessFrom: null,
        accessUntil: null,
        maxEntries: null,
        maxFreezeDays: 10,
        isActive: true,
      }),
    )
  ).id;
});

afterAll(async () => {
  const tenants = { in: [A.tenantId, B.tenantId] };
  await owner.accessLog.deleteMany({ where: { tenantId: tenants } });
  await owner.cashMovement.deleteMany({ where: { tenantId: tenants } });
  await owner.receipt.deleteMany({ where: { tenantId: tenants } });
  await owner.payment.deleteMany({ where: { tenantId: tenants } });
  await owner.subscription.deleteMany({ where: { tenantId: tenants } });
  await owner.notification.deleteMany({ where: { tenantId: tenants } }); // avis envoyés aux comptes adhérents
  await owner.member.deleteMany({ where: { tenantId: tenants } });
  await owner.membershipPlan.deleteMany({ where: { tenantId: tenants } });
  await owner.auditLog.deleteMany({ where: { tenantId: tenants } });
  await owner.tenant.deleteMany({ where: { id: tenants } });
  await owner.user.deleteMany({ where: { id: { in: [A.userId, B.userId, ...memberUsers] } } });
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Salle sans QR d'entrée", () => {
  it("désactivé par défaut : aucun passage n'est enregistré", async () => {
    const { actor, member } = await memberAccount();
    await expect(enter(actor, posterCode(A.tenantId, 1))).rejects.toThrow(/pas activée/);
    expect(await owner.accessLog.count({ where: { memberId: member.id } })).toBe(0);
  });
});

describe("Affiche imprimée", () => {
  beforeAll(() => inA((tx) => updateGateMode(tx, A, "POSTER")));

  it("adhérent à jour : entrée autorisée, journalisée au nom de son compte", async () => {
    const { actor, member } = await memberAccount();
    const result = await enter(actor, gateUrl("https://zahfit.test", await poster()));
    expect(result).toMatchObject({ granted: true, reason: "GRANTED", method: "GATE" });
    expect(result.member?.code).toBe(member.code);
    const logs = await owner.accessLog.findMany({ where: { memberId: member.id } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ method: "GATE", scannedById: actor.userId });
  });

  it("sans abonnement : refusé avec le motif, et journalisé", async () => {
    const { actor, member } = await memberAccount({ subscribed: false });
    expect(await enter(actor, await poster())).toMatchObject({ granted: false, reason: "NO_SUBSCRIPTION" });
    expect(await owner.accessLog.count({ where: { memberId: member.id } })).toBe(1);
  });

  it("anti-passback commun aux deux sens : le QR de l'adhérent est refusé juste après", async () => {
    const { actor, member } = await memberAccount();
    await enter(actor, await poster());
    const window = windowOf(later(60).getTime());
    const key = await deriveMemberKey(tenantDayKey(A.tenantId, dayOfWindow(window)), member.id);
    const credential = await buildQrToken(key, member.id, window);
    expect(await inA((tx) => checkAccess(tx, A, { credential }, later(60)))).toMatchObject({ reason: "PASSBACK" });
  });

  it("demande renvoyée : un seul passage ; l'identifiant d'un autre ne révèle rien", async () => {
    const first = await memberAccount();
    const second = await memberAccount();
    const id = randomUUID();
    await enter(first.actor, await poster(), NOW, id);
    expect(await enter(first.actor, await poster(), later(5), id)).toMatchObject({ granted: true });
    expect(await owner.accessLog.count({ where: { memberId: first.member.id } })).toBe(1);
    await expect(enter(second.actor, await poster(), later(5), id)).rejects.toThrow(/déjà traitée/);
  });

  it("nouveau code : l'ancienne affiche est refusée immédiatement", async () => {
    const old = await poster();
    await inA((tx) => renewGateCode(tx, A));
    const { actor } = await memberAccount();
    expect(await enter(actor, old)).toMatchObject({ granted: false, reason: "INVALID_CODE" });
    expect(await enter(actor, await poster())).toMatchObject({ granted: true });
  });

  it("signature falsifiée refusée", async () => {
    const { actor } = await memberAccount();
    const forged = (await poster()).replace(/.{4}$/, "AAAA");
    expect(await enter(actor, forged)).toMatchObject({ granted: false, reason: "INVALID_CODE" });
  });

  it("autre salle, texte quelconque, compte sans fiche : refus sans passage", async () => {
    const { actor, member } = await memberAccount();
    await expect(enter(actor, posterCode(B.tenantId, 1))).rejects.toThrow(/autre salle/);
    await expect(enter(actor, "https://exemple.ci/promo")).rejects.toThrow(/QR code d'entrée/);
    await expect(enter({ tenantId: A.tenantId, userId: A.userId }, await poster())).rejects.toThrow(/fiche adhérent/);
    expect(await owner.accessLog.count({ where: { memberId: member.id } })).toBe(0);
  });
});

describe("Écran à l'accueil", () => {
  let version = 0;
  beforeAll(async () => {
    await inA((tx) => updateGateMode(tx, A, "SCREEN"));
    version = (await inA((tx) => getGate(tx, A.tenantId))).gateQrVersion;
  });

  it("code affiché à l'instant : autorisé", async () => {
    const { actor } = await memberAccount();
    expect(await enter(actor, screenCode(A.tenantId, version, NOW.getTime()))).toMatchObject({ granted: true });
  });

  it("photo rescannée plus tard : code expiré", async () => {
    const { actor } = await memberAccount();
    const code = screenCode(A.tenantId, version, NOW.getTime());
    expect(await enter(actor, code, later(4 * GATE_WINDOW_SECONDS))).toMatchObject({
      granted: false,
      reason: "EXPIRED_CODE",
    });
  });

  it("l'affiche imprimée ne vaut rien en mode écran ; un code en avance non plus", async () => {
    const { actor } = await memberAccount();
    expect(await enter(actor, posterCode(A.tenantId, version))).toMatchObject({ reason: "INVALID_CODE" });
    const future = screenCode(A.tenantId, version, later(5 * GATE_WINDOW_SECONDS).getTime());
    expect(await enter(actor, future)).toMatchObject({ reason: "INVALID_CODE" });
  });
});

describe("Accueil et isolation", () => {
  it("l'accueil voit les passages par le QR de SA salle seulement", async () => {
    const mine = await inA((tx) => recentGatePassages(tx, A.tenantId, later(-60)));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((p) => p.result.method === "GATE" && p.result.member)).toBe(true);
    expect(await inB((tx) => recentGatePassages(tx, B.tenantId, later(-60)))).toEqual([]);
  });

  it("lecture d'un code : brut, ou contenu dans l'adresse affichée par la salle", () => {
    const code = posterCode(A.tenantId, 3);
    expect(readGateCode(gateUrl("https://zahfit.test/", code))).toEqual(readGateCode(code));
    expect(readGateCode("ZB-23456789AB")).toBeNull();
  });
});
