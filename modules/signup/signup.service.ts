import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { prisma, withDbContext, type Tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { sendMail } from "@/lib/mail";
import { BILLING_CYCLE_LABELS } from "@/modules/billing/billing.rules";
import type { ActivationInput, SignupRequest } from "@/modules/signup/signup.schema";
import { createTenant } from "@/modules/tenants/tenants.service";
import { slugify } from "@/modules/tenants/tenants.schema";

/**
 * Souscription en ligne d'une salle, SANS intervention du Super Admin :
 *  1. le prospect choisit un forfait et laisse ses coordonnées ;
 *  2. un lien à usage unique est envoyé à son adresse ;
 *  3. le lien ouvert, il choisit son mot de passe : la salle, son compte
 *     administrateur et sa facturation (premier mois offert) sont créés.
 *
 * Rien n'est créé avant la preuve que l'adresse lui appartient. Les écritures
 * se font en contexte PLATEFORME : ce fichier ne doit exposer aucune lecture
 * libre.
 */

export const SIGNUP_TTL_HOURS = 24;
/** Demandes périmées conservées une semaine (support), puis effacées. */
const KEEP_EXPIRED_DAYS = 7;

const INVALID_LINK = "Ce lien n'est plus valable. Recommencez la souscription.";
export const ALREADY_ADMIN =
  "Vous administrez déjà une salle sur ZAHFIT. Pour en ouvrir une autre, contactez ZahDigit.";

const platform = <T>(fn: (tx: Tx) => Promise<T>) => withDbContext({ platform: true }, fn);
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Forfaits en vente, avec leurs prix du moment (lecture publique). */
export function listOfferedPlans() {
  return withDbContext({}, (tx) =>
    tx.saasPlan.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { monthlyPriceXof: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        monthlyPriceXof: true,
        features: true,
        maxMembers: true,
        maxStaff: true,
        maxWhatsappPerMonth: true,
      },
    }),
  );
}
export type OfferedPlan = Awaited<ReturnType<typeof listOfferedPlans>>[number];

/** Enregistre la demande. Le jeton renvoyé ne part que par e-mail. */
export async function requestSignup(input: SignupRequest, now = new Date()) {
  const token = randomBytes(32).toString("base64url");
  const planName = await platform(async (tx) => {
    const plan = await tx.saasPlan.findFirst({
      where: { code: input.planCode, isActive: true },
      select: { id: true, name: true },
    });
    if (!plan) throw new BusinessError("Ce forfait n'est plus proposé.", "planCode");
    await tx.saasSignup.deleteMany({
      where: { expiresAt: { lt: new Date(now.getTime() - KEEP_EXPIRED_DAYS * 86_400_000) } },
    });
    await tx.saasSignup.create({
      data: {
        tokenHash: hashToken(token),
        email: input.email,
        ownerName: input.ownerName,
        gymName: input.gymName,
        phone: input.phone,
        commune: input.commune,
        city: input.city,
        saasPlanId: plan.id,
        billingCycle: input.billingCycle,
        createdAt: now,
        expiresAt: new Date(now.getTime() + SIGNUP_TTL_HOURS * 3_600_000),
      },
    });
    return plan.name;
  });
  return { token, planName };
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendSignupConfirmation(to: string, name: string, planName: string, link: string) {
  const warning = "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : rien ne sera créé.";
  await sendMail({
    to,
    subject: "ZAHFIT — Confirmez l'ouverture de votre salle",
    text: `Bonjour ${name}, pour ouvrir votre salle avec le forfait ${planName} : ${link} (lien valable ${SIGNUP_TTL_HOURS} heures, utilisable une seule fois). ${warning}`,
    html: `<p>Bonjour ${escapeHtml(name)},</p><p><a href="${escapeHtml(link)}">Ouvrir ma salle avec le forfait ${escapeHtml(planName)}</a></p><p>Lien valable ${SIGNUP_TTL_HOURS} heures, utilisable une seule fois. ${warning}</p>`,
  });
}

const hasPassword = async (userId: string) =>
  (await prisma.account.count({ where: { userId, providerId: "credential", password: { not: null } } })) > 0;

/** Demande encore activable, ou null (lien inconnu, périmé ou déjà utilisé). Ne consomme rien. */
export async function readSignup(token: string, now = new Date()) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const signup = await platform((tx) =>
    tx.saasSignup.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { saasPlan: { select: { name: true, monthlyPriceXof: true } } },
    }),
  );
  if (!signup || signup.consumedAt || signup.expiresAt <= now) return null;
  const user = await prisma.user.findUnique({ where: { email: signup.email }, select: { id: true } });
  return { ...signup, userId: user?.id ?? null, hasAccount: user ? await hasPassword(user.id) : false };
}
type PendingSignup = NonNullable<Awaited<ReturnType<typeof readSignup>>>;

const administeredGyms = (tx: Tx, userId: string) =>
  tx.tenantMembership.count({ where: { userId, role: "ADMIN", tenant: { deletedAt: null } } });

/** Premier identifiant d'URL libre tiré du nom de la salle. */
async function freeSlug(tx: Tx, gymName: string) {
  let base = slugify(gymName).slice(0, 32).replace(/-+$/, "");
  if (base.length < 3) base = base ? `salle-${base}` : "salle";
  for (let n = 1; n <= 20; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!(await tx.tenant.findUnique({ where: { slug }, select: { id: true } }))) return slug;
  }
  return `${base}-${randomBytes(3).toString("hex")}`;
}

/**
 * Compte du futur administrateur, l'adresse étant prouvée par le lien. Un
 * compte qui a déjà un mot de passe n'est JAMAIS modifié.
 */
async function ownerAccount(signup: PendingSignup, password: string | undefined) {
  if (signup.userId && signup.hasAccount) return signup.userId;
  if (!password) throw new BusinessError("Choisissez un mot de passe.", "password");
  const ctx = await auth.$context;
  const userId =
    signup.userId ??
    (await ctx.internalAdapter.createUser({ email: signup.email, name: signup.ownerName, emailVerified: true }, { method: "admin" }))
      .id;
  const hash = await ctx.password.hash(password);
  const existing = await prisma.account.findFirst({ where: { userId, providerId: "credential" }, select: { id: true } });
  if (existing) await prisma.account.update({ where: { id: existing.id }, data: { password: hash } });
  else await ctx.internalAdapter.linkAccount({ userId, providerId: "credential", accountId: userId, password: hash });
  await prisma.user.update({ where: { id: userId }, data: { emailVerified: true } });
  return userId;
}

/** Ouvre la salle : compte administrateur, salle et abonnement (premier mois offert). */
export async function activateSignup(input: ActivationInput, now = new Date()) {
  const signup = await readSignup(input.token, now);
  if (!signup) throw new BusinessError(INVALID_LINK);
  // Un seul essai offert par administrateur : vérifié avant de créer quoi que ce soit.
  const { userId: knownUserId } = signup;
  if (knownUserId && (await platform((tx) => administeredGyms(tx, knownUserId))) > 0) {
    throw new BusinessError(ALREADY_ADMIN);
  }
  const userId = await ownerAccount(signup, input.password);

  const tenant = await platform(async (tx) => {
    // Deux activations simultanées pour la même adresse passent l'une après l'autre.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`signup:${signup.email}`}))`;
    const claimed = await tx.saasSignup.updateMany({
      where: { id: signup.id, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) throw new BusinessError(INVALID_LINK);
    if ((await administeredGyms(tx, userId)) > 0) throw new BusinessError(ALREADY_ADMIN);

    const created = await createTenant(
      tx,
      userId,
      {
        name: signup.gymName,
        slug: await freeSlug(tx, signup.gymName),
        phone: signup.phone,
        email: signup.email,
        address: null,
        commune: signup.commune,
        city: signup.city,
        adminName: signup.ownerName,
        adminEmail: signup.email,
        saasPlanId: signup.saasPlanId,
        billingCycle: signup.billingCycle,
      },
      userId,
    );
    await tx.saasSignup.update({ where: { id: signup.id }, data: { createdTenantId: created.id } });
    await audit(tx, {
      tenantId: created.id,
      actorUserId: userId,
      action: "tenant.self_signup",
      entityType: "tenant",
      entityId: created.id,
    });
    return created;
  });

  await notifyTeam(tenant.name, `${signup.saasPlan.name}, formule ${BILLING_CYCLE_LABELS[signup.billingCycle].toLowerCase()}`);
  return { tenantId: tenant.id, userId, email: signup.email, passwordWasSet: !signup.hasAccount };
}

/** Avis à l'équipe ZahDigit (SUPPORT_EMAIL). Un échec d'envoi n'annule pas une salle déjà ouverte. */
async function notifyTeam(gymName: string, planName: string) {
  const to = process.env.SUPPORT_EMAIL?.trim();
  if (!to) return;
  const text = `Nouvelle salle inscrite en ligne : ${gymName}, forfait ${planName}.`;
  try {
    await sendMail({ to, subject: "ZAHFIT — Nouvelle souscription en ligne", text, html: `<p>${escapeHtml(text)}</p>` });
  } catch (error) {
    console.error("[souscription] avis à l'équipe non envoyé", error instanceof Error ? error.message : error);
  }
}
