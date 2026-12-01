/**
 * Clés d'API propres à chaque salle, contre PostgreSQL (RLS actif) : stockage
 * chiffré, isolation entre salles et webhook Wave limité à sa salle.
 */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withTenant, type Tx } from "@/lib/db";
import {
  activeIntegration,
  integrationSummaries,
  removeIntegration,
  saveIntegration,
  tenantPaymentProvider,
  tenantSmsProvider,
} from "@/modules/integrations/integrations.service";
import { createWaveProvider } from "@/modules/integrations/wave";
import { inTenant, processTenantWebhook, startOnlineSignup } from "@/modules/payments/online.service";
import { InvalidWebhookError } from "@/modules/payments/providers";
import { createPlan } from "@/modules/plans/plans.service";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const A = { tenantId: randomUUID(), userId: `int-a-${run}` };
const B = { tenantId: randomUUID(), userId: `int-b-${run}` };
const keys = (who: string) => ({
  apiKey: `cle-api-test-${who}-${run}`,
  webhookSecret: `secret-webhook-${who}-${run}`,
  signingSecret: "",
});
const as = <T>(who: typeof A, fn: (tx: Tx) => Promise<T>) => withTenant(who.tenantId, who.userId, fn);
const plans: Record<string, string> = {};

beforeAll(async () => {
  for (const [index, who] of [A, B].entries()) {
    await owner.user.create({ data: { id: who.userId, name: "Admin", email: `${who.userId}@test.local` } });
    await owner.tenant.create({ data: { id: who.tenantId, slug: `int-${index}-${run}`, name: `Salle ${index}` } });
    await owner.tenantMembership.create({ data: { tenantId: who.tenantId, userId: who.userId, role: "ADMIN" } });
    plans[who.tenantId] = (
      await as(who, (tx) =>
        createPlan(tx, who, {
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
          maxFreezeDays: 0,
          isActive: true,
        }),
      )
    ).id;
  }
});

afterAll(async () => {
  for (const who of [A, B]) {
    const where = { tenantId: who.tenantId };
    await owner.paymentWebhookEvent.deleteMany({ where: { eventId: { startsWith: `${who.tenantId}:` } } });
    await owner.receipt.deleteMany({ where });
    await owner.payment.deleteMany({ where });
    await owner.subscription.deleteMany({ where });
    await owner.member.deleteMany({ where });
    await owner.membershipPlan.deleteMany({ where });
    await owner.auditLog.deleteMany({ where });
    await owner.tenantMembership.deleteMany({ where });
    await owner.tenant.delete({ where: { id: who.tenantId } });
    await owner.user.delete({ where: { id: who.userId } });
  }
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Configuration d'une salle", () => {
  it("sans clé : paiement en ligne et SMS désactivés", async () => {
    await as(A, async (tx) => {
      expect(await activeIntegration(tx, A.tenantId, "PAYMENT")).toBeNull();
      expect(await tenantPaymentProvider(tx, A.tenantId)).toBeNull();
      expect(await tenantSmsProvider(tx, A.tenantId)).toBeNull();
    });
  });

  it("clés chiffrées en base, jamais renvoyées, absentes du journal", async () => {
    await as(A, (tx) => saveIntegration(tx, A, "PAYMENT", "wave", keys("a")));
    const row = await owner.tenantIntegration.findFirstOrThrow({ where: { tenantId: A.tenantId } });
    const [summary] = await as(A, (tx) => integrationSummaries(tx, A.tenantId));
    const log = await owner.auditLog.findMany({ where: { tenantId: A.tenantId, action: "tenant.integration.save" } });
    expect(row.credentials).toMatch(/^v1:/);
    for (const exposed of [row, summary, log]) {
      expect(JSON.stringify(exposed)).not.toContain(keys("a").apiKey);
      expect(JSON.stringify(exposed)).not.toContain(keys("a").webhookSecret);
    }
    expect(summary).toMatchObject({ provider: "wave", hint: `••••${run.slice(-4)}`, publicValues: {}, unreadable: false });
  });

  it("un champ secret laissé vide est conservé ; un format invalide est refusé", async () => {
    const before = await owner.tenantIntegration.findFirstOrThrow({ where: { tenantId: A.tenantId } });
    await as(A, (tx) => saveIntegration(tx, A, "PAYMENT", "wave", { apiKey: "", webhookSecret: "" }));
    const after = await owner.tenantIntegration.findFirstOrThrow({ where: { tenantId: A.tenantId } });
    expect(after.hint).toBe(before.hint);
    await expect(
      as(A, (tx) => saveIntegration(tx, A, "PAYMENT", "wave", { apiKey: "court", webhookSecret: "" })),
    ).rejects.toMatchObject({ field: "apiKey" });
    // Une adresse hors infobip.com ferait appeler un serveur arbitraire.
    await expect(
      as(A, (tx) =>
        saveIntegration(tx, A, "SMS", "infobip", { baseUrl: "attaquant.example.com", apiKey: keys("a").apiKey }),
      ),
    ).rejects.toMatchObject({ field: "baseUrl" });
    await expect(as(A, (tx) => saveIntegration(tx, A, "SMS", "wave", {}))).rejects.toMatchObject({ field: "provider" });
  });

  it("isolation : une salle ne voit ni ne retire les clés d'une autre", async () => {
    await as(B, async (tx) => {
      expect(await integrationSummaries(tx, A.tenantId)).toEqual([]);
      await removeIntegration(tx, { ...B, tenantId: A.tenantId }, "PAYMENT");
    });
    expect(await owner.tenantIntegration.count({ where: { tenantId: A.tenantId } })).toBe(1);
  });
});

describe("Webhook Wave d'une salle", () => {
  async function pendingPayment(who: typeof A, ref: string) {
    const fakeFetch = (async () =>
      Response.json({ id: ref, wave_launch_url: "https://pay.wave.com/c/x" })) as typeof fetch;
    const { paymentId } = await startOnlineSignup(
      who.tenantId,
      {
        planId: plans[who.tenantId],
        firstName: "Web",
        lastName: "Wave",
        phone: `+22501888800${who === A ? "01" : "02"}`,
        email: `wave-${who.userId}@test.local`,
        consentWhatsapp: false,
        consentSms: false,
        consentEmail: false,
        acceptTerms: "on",
        website: undefined,
      },
      createWaveProvider(keys("x"), fakeFetch),
      () => ({ returnUrl: "https://salle.example/retour", notifyUrl: "https://salle.example/webhook" }),
    );
    return paymentId!;
  }

  function notify(tenantId: string, secret: string, ref: string, eventId: string) {
    const body = JSON.stringify({
      id: eventId,
      type: "checkout.session.completed",
      data: { id: ref, amount: "20000", payment_status: "succeeded" },
    });
    const t = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${t}${body}`).digest("hex");
    return processTenantWebhook(tenantId, body, new Headers({ "wave-signature": `t=${t},v1=${signature}` }));
  }

  it("le secret d'une salle ne confirme que ses propres paiements", async () => {
    await as(B, (tx) => saveIntegration(tx, B, "PAYMENT", "wave", keys("b")));
    const refA = `cos-a-${run}`;
    const refB = `cos-b-${run}`;
    await pendingPayment(A, refA);
    const paymentB = await pendingPayment(B, refB);

    // Secret de A à l'adresse de B : signature refusée.
    await expect(notify(B.tenantId, keys("a").webhookSecret, refB, "EV_X")).rejects.toBeInstanceOf(InvalidWebhookError);
    // A signe correctement chez elle, mais désigne la transaction de B : rien ne se passe.
    expect((await notify(A.tenantId, keys("a").webhookSecret, refB, `EV_${run}`)).outcome).toBe("unknown_payment");
    expect((await owner.payment.findUniqueOrThrow({ where: { id: paymentB } })).status).toBe("PENDING");

    // Le même identifiant d'événement reste utilisable par B.
    expect((await notify(B.tenantId, keys("b").webhookSecret, refB, `EV_${run}`)).outcome).toBe("confirmed");
    expect((await notify(B.tenantId, keys("b").webhookSecret, refB, `EV_${run}`)).outcome).toBe("duplicate");
    expect((await owner.payment.findUniqueOrThrow({ where: { id: paymentB } })).status).toBe("SUCCEEDED");
  });

  it("après retrait des clés, l'adresse ne répond plus", async () => {
    await as(A, (tx) => removeIntegration(tx, A, "PAYMENT"));
    expect((await notify(A.tenantId, keys("a").webhookSecret, "cos-x", "EV_Y")).outcome).toBe("unknown_provider");
    await inTenant(A.tenantId, async (tx) => expect(await activeIntegration(tx, A.tenantId, "PAYMENT")).toBeNull());
  });
});
