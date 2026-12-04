import * as z from "zod";
import { normalizePhone } from "@/lib/phone";
import { optionalEmail, optionalText, requiredEmail, requiredText } from "@/lib/validation";
import { BILLING_CYCLES } from "@/modules/billing/billing.rules";

export const DAYS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"] as const;
export type Day = (typeof DAYS)[number];
export const DAY_LABELS: Record<Day, string> = {
  lun: "Lundi",
  mar: "Mardi",
  mer: "Mercredi",
  jeu: "Jeudi",
  ven: "Vendredi",
  sam: "Samedi",
  dim: "Dimanche",
};
/** « 06:00-22:00 », ou null = fermé. */
export type OpeningHours = Record<Day, string | null>;

export const SOCIAL_KEYS = ["facebook", "instagram", "tiktok", "website"] as const;
export type Socials = Partial<Record<(typeof SOCIAL_KEYS)[number], string>>;

export const PUBLIC_LANDING_SECTION_TYPES = ["FAQ", "TESTIMONIALS"] as const;
export type PublicLandingSectionType = (typeof PUBLIC_LANDING_SECTION_TYPES)[number];
export type PublicLandingItem = { question: string; answer: string } | { quote: string; author: string };

const faqItemSchema = z.object({ question: z.string().min(1).max(160), answer: z.string().min(1).max(500) });
const testimonialItemSchema = z.object({ quote: z.string().min(1).max(500), author: z.string().min(1).max(80) });

export function readPublicLandingItems(section: PublicLandingSectionType, value: unknown): PublicLandingItem[] {
  const parsed =
    section === "FAQ" ? z.array(faqItemSchema).max(8).safeParse(value) : z.array(testimonialItemSchema).max(8).safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function formatPublicLandingEntries(section: PublicLandingSectionType, value: unknown): string {
  return readPublicLandingItems(section, value)
    .map((item) =>
      section === "FAQ" && "question" in item
        ? `${item.question} | ${item.answer}`
        : "quote" in item
          ? `${item.quote} | ${item.author}`
          : "",
    )
    .join("\n");
}

/** « Salle Pilote Cocody » → « salle-pilote-cocody » */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/;

const slugField = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => SLUG_RE.test(v), "3 à 40 caractères : lettres minuscules, chiffres et tirets.");

const optionalPhone = z
  .string()
  .optional()
  .transform((value, ctx) => {
    if (!value?.trim()) return null;
    const phone = normalizePhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Numéro invalide." });
      return z.NEVER;
    }
    return phone;
  });

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || /^https?:\/\/\S+\.\S+/.test(v), "Adresse web invalide (commence par https://).")
  .transform((v) => (v ? v : null));

const tenantIdentity = {
  name: requiredText("Le nom de la salle", 80),
  phone: optionalPhone,
  email: optionalEmail,
  address: optionalText(200),
  commune: optionalText(80),
  city: optionalText(80),
};

/** Super Admin : création d'une salle + de son administrateur. */
export const tenantCreateSchema = z.object({
  ...tenantIdentity,
  slug: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined)
    .pipe(slugField.optional()),
  adminName: requiredText("Le nom de l'administrateur", 80),
  adminEmail: requiredEmail,
  saasPlanId: z.uuid({ error: "Choisissez un forfait." }),
  billingCycle: z.enum(BILLING_CYCLES, { error: "Choisissez une formule." }).default("MONTHLY"),
});
export type TenantCreateInput = z.infer<typeof tenantCreateSchema>;

/** Super Admin : identité de la salle (le slug n'est modifiable que par lui). */
export const tenantUpdateSchema = z.object({ ...tenantIdentity, slug: slugField });
export type TenantUpdateInput = z.infer<typeof tenantUpdateSchema>;

/** Administrateur de salle : identité et contenu de la vitrine publique. */
const tenantSettingsBaseSchema = z.object({
  ...tenantIdentity,
  description: optionalText(1000),
  facebook: optionalUrl,
  instagram: optionalUrl,
  tiktok: optionalUrl,
  website: optionalUrl,
  publicHeroTitle: optionalText(160),
  publicLandingSectionType: z.enum(PUBLIC_LANDING_SECTION_TYPES),
  publicLandingEntries: z.string().max(8000, "8 000 caractères maximum.").optional().default(""),
});

export const tenantSettingsSchema = tenantSettingsBaseSchema
  .superRefine((input, ctx) => {
    const lines = input.publicLandingEntries
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length > 8) {
      ctx.addIssue({ code: "custom", path: ["publicLandingEntries"], message: "8 entrées maximum." });
    }

    for (const [index, line] of lines.entries()) {
      const separator = line.indexOf("|");
      const first = separator < 0 ? "" : line.slice(0, separator).trim();
      const second = separator < 0 ? "" : line.slice(separator + 1).trim();
      const valid =
        input.publicLandingSectionType === "FAQ" ? first.length <= 160 && second.length <= 500 : first.length <= 500 && second.length <= 80;
      if (!first || !second || !valid) {
        ctx.addIssue({
          code: "custom",
          path: ["publicLandingEntries"],
          message:
            input.publicLandingSectionType === "FAQ"
              ? `Ligne ${index + 1} : saisissez une question (160 caractères max) et une réponse (500 max), séparées par |.`
              : `Ligne ${index + 1} : saisissez un témoignage (500 caractères max) et un nom (80 max), séparés par |.`,
        });
      }
    }
  })
  .transform(({ publicLandingEntries, publicLandingSectionType, ...settings }) => {
    const items = publicLandingEntries
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf("|");
        const first = line.slice(0, separator).trim();
        const second = line.slice(separator + 1).trim();
        return publicLandingSectionType === "FAQ" ? { question: first, answer: second } : { quote: first, author: second };
      });
    return { ...settings, publicLandingSectionType, publicLandingItems: items };
  });
export type TenantSettingsInput = z.infer<typeof tenantSettingsSchema>;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Lit les horaires du formulaire : champs open_<jour>, close_<jour>,
 * closed_<jour>. Renvoie les horaires ou les erreurs par jour.
 */
export function parseOpeningHours(formData: FormData): { hours: OpeningHours; errors: Record<string, string[]> } {
  const hours = {} as OpeningHours;
  const errors: Record<string, string[]> = {};
  for (const day of DAYS) {
    if (formData.get(`closed_${day}`) === "on") {
      hours[day] = null;
      continue;
    }
    const open = String(formData.get(`open_${day}`) ?? "");
    const close = String(formData.get(`close_${day}`) ?? "");
    if (!TIME_RE.test(open) || !TIME_RE.test(close) || open >= close) {
      errors[`hours_${day}`] = [`${DAY_LABELS[day]} : horaires invalides (ouverture avant fermeture).`];
      continue;
    }
    hours[day] = `${open}-${close}`;
  }
  return { hours, errors };
}

export function readOpeningHours(value: unknown): OpeningHours {
  const fallback = Object.fromEntries(DAYS.map((d) => [d, d === "dim" ? null : "06:00-22:00"])) as OpeningHours;
  if (!value || typeof value !== "object") return fallback;
  const v = value as Record<string, unknown>;
  return Object.fromEntries(
    DAYS.map((d) => [d, typeof v[d] === "string" ? (v[d] as string) : v[d] === null ? null : fallback[d]]),
  ) as OpeningHours;
}

export function readSocials(value: unknown): Socials {
  if (!value || typeof value !== "object") return {};
  const v = value as Record<string, unknown>;
  return Object.fromEntries(
    SOCIAL_KEYS.filter((k) => typeof v[k] === "string").map((k) => [k, v[k] as string]),
  ) as Socials;
}
