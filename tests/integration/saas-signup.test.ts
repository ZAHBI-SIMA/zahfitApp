/**
 * Souscription en ligne d'une salle, sans Super Admin : demande, lien à usage
 * unique, ouverture de la salle et de sa facturation, contre PostgreSQL (RLS
 * actif).
 */
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auth } from "@/lib/auth";
import { createPrismaClient, prisma, withDbContext, withTenant } from "@/lib/db";
import { activationSchema, signupRequestSchema } from "@/modules/signup/signup.schema";
import {
  activateSignup,
  ALREADY_ADMIN,
  listOfferedPlans,
  readSignup,
  requestSignup,
  SIGNUP_TTL_HOURS,
} from "@/modules/signup/signup.service";
import { addDays, todayCalendar } from "@/modules/subscriptions/dates";

// Aucun e-mail réel depuis les tests.
delete process.env.RESEND_API_KEY;
delete process.env.SUPPORT_EMAIL;

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const suffix = run.toUpperCase();
const PLAN = { id: randomUUID(), code: `SIGN_${suffix}` };
const CLOSED_PLAN = { id: randomUUID(), code: `OLD_${suffix}` };
const email = (who: string) => `signup-${who}-${run}@test.local`;
const GYM = `Salle Souscription ${run}`;
const PASSWORD = `essai-${randomUUID()}`;

function request(who: string, over: Record<string, string> = {}) {
  return signupRequestSchema.parse({
    planCode: PLAN.code,
    gymName: GYM,
    ownerName: `Gérant ${who}`,
    email: email(who),
    phone: "07 01 02 03 04",
    commune: "Cocody",
    city: "Abidjan",
    conditions: "on",
    ...over,
  });
}
const activation = (token: string, password: string | undefined) => ({ token, password, passwordConfirm: password });

const credential = (userId: string) => owner.account.findFirst({ where: { userId, providerId: "credential" } });

beforeAll(async () => {
  await owner.saasPlan.createMany({
    data: [
      { ...PLAN, name: "Souscription test", monthlyPriceXof: 30_000, features: [] },
      { ...CLOSED_PLAN, name: "Retiré", monthlyPriceXof: 1_000, features: [], isActive: false },
    ],
  });
});

afterAll(async () => {
  const users = await owner.user.findMany({ where: { email: { endsWith: `-${run}@test.local` } }, select: { id: true } });
  const userIds = users.map((u) => u.id);
  const tenants = await owner.tenant.findMany({ where: { saasPlanId: PLAN.id }, select: { id: true } });
  const where = { tenantId: { in: tenants.map((t) => t.id) } };
  await owner.saasSignup.deleteMany({ where: { saasPlanId: PLAN.id } });
  await owner.saasInvoice.deleteMany({ where });
  await owner.tenantSubscription.deleteMany({ where });
  await owner.auditLog.deleteMany({ where });
  await owner.tenantMembership.deleteMany({ where });
  await owner.tenant.deleteMany({ where: { saasPlanId: PLAN.id } });
  await owner.saasPlan.deleteMany({ where: { id: { in: [PLAN.id, CLOSED_PLAN.id] } } });
  await owner.account.deleteMany({ where: { userId: { in: userIds } } });
  await owner.user.deleteMany({ where: { id: { in: userIds } } });
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Formulaires publics", () => {
  it("exigent l'acceptation des conditions et un mot de passe confirmé de 10 caractères", () => {
    const raw = { planCode: PLAN.code, gymName: GYM, ownerName: "A B", email: email("x"), phone: "0701020304", city: "Abidjan" };
    expect(signupRequestSchema.safeParse(raw).success).toBe(false);
    expect(signupRequestSchema.safeParse({ ...raw, conditions: "on" }).success).toBe(true);
    const token = "a".repeat(43);
    expect(activationSchema.safeParse(activation(token, "court")).success).toBe(false);
    expect(activationSchema.safeParse({ token, password: PASSWORD, passwordConfirm: "autre chose" }).success).toBe(false);
    expect(activationSchema.safeParse(activation(token, PASSWORD)).success).toBe(true);
  });

  it("ne proposent que les forfaits en vente", async () => {
    const codes = (await listOfferedPlans()).map((p) => p.code);
    expect(codes).toContain(PLAN.code);
    expect(codes).not.toContain(CLOSED_PLAN.code);
    await expect(requestSignup(request("ferme", { planCode: CLOSED_PLAN.code }))).rejects.toThrow("n'est plus proposé");
  });
});

describe("Parcours complet", () => {
  let token = "";

  it("une demande ne crée ni compte ni salle, et ne garde que l'empreinte du jeton", async () => {
    ({ token } = await requestSignup(request("neuf")));
    const [stored] = await owner.saasSignup.findMany({ where: { email: email("neuf") } });
    expect(stored.tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(await owner.user.count({ where: { email: email("neuf") } })).toBe(0);
    expect(await owner.tenant.count({ where: { saasPlanId: PLAN.id } })).toBe(0);
    expect(await readSignup(token)).toMatchObject({ gymName: GYM, hasAccount: false, userId: null });
    expect(await readSignup("b".repeat(43))).toBeNull();
  });

  it("la demande est invisible hors contexte plateforme (RLS)", async () => {
    expect(await withDbContext({}, (tx) => tx.saasSignup.count())).toBe(0);
    expect(await withTenant(randomUUID(), "inconnu", (tx) => tx.saasSignup.count())).toBe(0);
  });

  it("le lien ouvre la salle, son administrateur et le mois offert, sans aucune facture", async () => {
    const result = await activateSignup(activation(token, PASSWORD));
    expect(result).toMatchObject({ email: email("neuf"), passwordWasSet: true });

    const user = await owner.user.findUniqueOrThrow({ where: { id: result.userId } });
    expect(user.emailVerified).toBe(true);
    const ctx = await auth.$context;
    const hash = (await credential(result.userId))!.password!;
    expect(await ctx.password.verify({ hash, password: PASSWORD })).toBe(true);

    const tenant = await owner.tenant.findUniqueOrThrow({ where: { id: result.tenantId } });
    expect(tenant).toMatchObject({ name: GYM, saasPlanId: PLAN.id, commune: "Cocody", status: "ACTIVE" });
    expect(await owner.tenantMembership.findFirst({ where: { tenantId: tenant.id } })).toMatchObject({
      userId: result.userId,
      role: "ADMIN",
    });
    expect(await owner.tenantSubscription.findUniqueOrThrow({ where: { tenantId: tenant.id } })).toMatchObject({
      status: "TRIALING",
      billingCycle: "MONTHLY",
      trialEndsOn: addDays(todayCalendar(), 30),
    });
    expect(await owner.saasInvoice.count({ where: { tenantId: tenant.id } })).toBe(0);
    expect(await owner.auditLog.count({ where: { tenantId: tenant.id, action: "tenant.self_signup" } })).toBe(1);
    expect(await owner.saasSignup.findFirst({ where: { createdTenantId: tenant.id } })).not.toBeNull();
  });

  it("le lien ne sert qu'une fois", async () => {
    expect(await readSignup(token)).toBeNull();
    await expect(activateSignup(activation(token, PASSWORD))).rejects.toThrow("n'est plus valable");
  });

  it("un administrateur n'obtient pas un second essai", async () => {
    const second = await requestSignup(request("neuf", { gymName: "Deuxième salle" }));
    await expect(activateSignup(activation(second.token, undefined))).rejects.toThrow(ALREADY_ADMIN);
    expect(await owner.tenant.count({ where: { saasPlanId: PLAN.id } })).toBe(1);
  });
});

describe("Cas limites", () => {
  it("un lien périmé n'ouvre rien", async () => {
    const past = new Date(Date.now() - (SIGNUP_TTL_HOURS + 1) * 3_600_000);
    const { token } = await requestSignup(request("tard"), past);
    expect(await readSignup(token)).toBeNull();
    await expect(activateSignup(activation(token, PASSWORD))).rejects.toThrow("n'est plus valable");
    expect(await owner.user.count({ where: { email: email("tard") } })).toBe(0);
  });

  it("le mot de passe d'un compte existant n'est jamais remplacé", async () => {
    const ctx = await auth.$context;
    const user = await ctx.internalAdapter.createUser(
      { email: email("connu"), name: "Déjà là", emailVerified: true },
      { method: "admin" },
    );
    const original = await ctx.password.hash(`ancien-${PASSWORD}`);
    await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: original });

    const { token } = await requestSignup(request("connu"));
    expect(await readSignup(token)).toMatchObject({ hasAccount: true });
    const result = await activateSignup(activation(token, `autre-${PASSWORD}`));
    expect(result).toMatchObject({ userId: user.id, passwordWasSet: false });
    expect((await credential(user.id))!.password).toBe(original);
  });

  it("deux salles du même nom reçoivent des adresses différentes", async () => {
    const { token } = await requestSignup(request("homonyme"));
    const { tenantId } = await activateSignup(activation(token, PASSWORD));
    const slugs = (await owner.tenant.findMany({ where: { saasPlanId: PLAN.id, name: GYM }, select: { slug: true } })).map(
      (t) => t.slug,
    );
    expect(new Set(slugs).size).toBe(slugs.length);
    expect((await owner.tenant.findUniqueOrThrow({ where: { id: tenantId } })).slug).toMatch(/-\d+$/);
  });

  it("la formule annuelle choisie suit la demande jusqu'à l'abonnement, avec le même mois offert", async () => {
    expect(signupRequestSchema.safeParse({ ...request("x"), conditions: "on", billingCycle: "WEEKLY" }).success).toBe(false);
    const { token } = await requestSignup(request("annuel", { gymName: `Annuelle ${run}`, billingCycle: "ANNUAL" }));
    expect(await readSignup(token)).toMatchObject({ billingCycle: "ANNUAL" });
    const { tenantId } = await activateSignup(activation(token, PASSWORD));
    expect(await owner.tenantSubscription.findUniqueOrThrow({ where: { tenantId } })).toMatchObject({
      status: "TRIALING",
      billingCycle: "ANNUAL",
      trialEndsOn: addDays(todayCalendar(), 30),
    });
    expect(await owner.saasInvoice.count({ where: { tenantId } })).toBe(0);
  });

  it("un double clic sur le même lien n'ouvre qu'une salle", async () => {
    const { token } = await requestSignup(request("double", { gymName: `Double ${run}` }));
    const results = await Promise.allSettled([
      activateSignup(activation(token, PASSWORD)),
      activateSignup(activation(token, PASSWORD)),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await owner.tenant.count({ where: { name: `Double ${run}` } })).toBe(1);
    const user = await owner.user.findUniqueOrThrow({ where: { email: email("double") } });
    expect(await owner.account.count({ where: { userId: user.id } })).toBe(1);
  });
});
