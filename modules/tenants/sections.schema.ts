/**
 * Sections libres de la page publique : types, libellés, limites et validation.
 * Module pur, partagé par les formulaires (navigateur) et le serveur.
 */
import * as z from "zod";
import { checkbox, optionalText, requiredText } from "@/lib/validation";

export const SECTION_KINDS = ["TEXT", "CARDS", "GALLERY", "FAQ", "TESTIMONIALS", "CTA"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const KINDS: Record<SectionKind, { label: string; description: string; defaultTitle: string }> = {
  TEXT: { label: "Texte et image", description: "Un paragraphe, avec une photo facultative.", defaultTitle: "Notre histoire" },
  CARDS: { label: "Cartes", description: "Services, coachs, équipements, avantages.", defaultTitle: "Nos services" },
  GALLERY: { label: "Galerie photos", description: "Jusqu'à 8 photos de la salle.", defaultTitle: "La salle en images" },
  FAQ: { label: "Questions fréquentes", description: "Questions et réponses repliables.", defaultTitle: "Questions fréquentes" },
  TESTIMONIALS: { label: "Témoignages", description: "Avis de vos adhérents.", defaultTitle: "Ils témoignent" },
  CTA: { label: "Appel à l'action", description: "Une offre ou une annonce avec un bouton.", defaultTitle: "Offre du moment" },
};

export const BACKGROUNDS = { PLAIN: "Clair", MUTED: "Grisé", BRAND: "Couleur de la salle" } as const;
export const PLACEMENTS = { BEFORE_PLANS: "Avant les formules", AFTER_PLANS: "Après les formules" } as const;
export const BUTTON_TARGETS = {
  formules: "Les formules",
  boutique: "La boutique",
  contact: "Le contact et les horaires",
  url: "Une adresse web",
} as const;

export const MAX_SECTIONS = 8;
export const MAX_ENTRIES = 12;
export const MAX_SECTION_IMAGE_BYTES = 2_000_000;
/** Photos acceptées par type (0 : pas de photo). */
export const IMAGE_LIMIT: Record<SectionKind, number> = { TEXT: 1, CARDS: 0, GALLERY: 8, FAQ: 0, TESTIMONIALS: 0, CTA: 1 };

/** Types saisis en lignes « A | B » (même convention que la page de paramètres). */
export const ENTRY_FIELDS: Partial<
  Record<SectionKind, { label: string; hint: string; placeholder: string; max: [number, number] }>
> = {
  CARDS: {
    label: "Cartes",
    hint: "Une carte par ligne : Titre | Description",
    placeholder: "Coaching personnalisé | Un coach vous accompagne chaque semaine.",
    max: [80, 300],
  },
  FAQ: {
    label: "Questions et réponses",
    hint: "Une entrée par ligne : Question | Réponse",
    placeholder: "Faut-il réserver ? | Oui, depuis votre espace adhérent.",
    max: [160, 500],
  },
  TESTIMONIALS: {
    label: "Témoignages",
    hint: "Une entrée par ligne : Témoignage | Nom",
    placeholder: "Une salle accueillante. | Awa",
    max: [500, 80],
  },
};

export type Entry = [string, string];
const entriesSchema = z.array(z.tuple([z.string(), z.string()]));

export function readEntries(value: unknown): Entry[] {
  const parsed = entriesSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

export const formatEntries = (value: unknown) =>
  readEntries(value)
    .map(([first, second]) => `${first} | ${second}`)
    .join("\n");

/** Lignes « A | B » → paires, ou le message d'erreur à afficher. */
export function parseEntries(kind: SectionKind, text: string): { entries: Entry[] } | { error: string } {
  const fields = ENTRY_FIELDS[kind];
  if (!fields) return { entries: [] };
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > MAX_ENTRIES) return { error: `${MAX_ENTRIES} entrées maximum.` };
  const entries: Entry[] = [];
  for (const [index, line] of lines.entries()) {
    const separator = line.indexOf("|");
    const first = separator < 0 ? "" : line.slice(0, separator).trim();
    const second = separator < 0 ? "" : line.slice(separator + 1).trim();
    if (!first || !second || first.length > fields.max[0] || second.length > fields.max[1]) {
      return {
        error: `Ligne ${index + 1} : deux textes séparés par | (${fields.max[0]} puis ${fields.max[1]} caractères maximum).`,
      };
    }
    entries.push([first, second]);
  }
  return { entries };
}

const keys = <T extends string>(record: Record<T, unknown>) => Object.keys(record) as [T, ...T[]];

export const newSectionSchema = z.object({ kind: z.enum(SECTION_KINDS, { error: "Choisissez un type de section." }) });

export const sectionSchema = z
  .object({
    title: requiredText("Le titre", 120),
    eyebrow: optionalText(60),
    body: optionalText(2000),
    entries: z.string().max(8000, "8 000 caractères maximum.").optional().default(""),
    background: z.enum(keys(BACKGROUNDS)),
    placement: z.enum(keys(PLACEMENTS)),
    buttonLabel: optionalText(40),
    buttonTarget: z.enum(["", ...keys(BUTTON_TARGETS)]).optional().default(""),
    buttonUrl: z.string().trim().max(500).optional().default(""),
    isVisible: checkbox,
    showInMenu: checkbox,
  })
  .superRefine((input, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (input.buttonTarget && !input.buttonLabel) issue("buttonLabel", "Donnez un texte au bouton.");
    if (input.buttonLabel && !input.buttonTarget) issue("buttonTarget", "Choisissez où mène le bouton.");
    // Uniquement https : un lien « javascript: » ne doit jamais atteindre la page publique.
    if (input.buttonTarget === "url" && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(input.buttonUrl)) {
      issue("buttonUrl", "Adresse complète commençant par https://");
    }
  })
  .transform(({ buttonUrl, buttonTarget, ...section }) => ({
    ...section,
    buttonTarget: buttonTarget === "url" ? buttonUrl : buttonTarget || null,
  }));
export type SectionInput = z.infer<typeof sectionSchema>;
