import * as z from "zod";

/**
 * Charte graphique d'une salle (pur, testé dans tests/unit/branding.test.ts) :
 * deux couleurs qui redéfinissent les variables CSS de l'interface, pour la
 * page publique et les espaces de la salle. La couleur du texte posé dessus
 * est CALCULÉE : quelle que soit la couleur choisie, il reste lisible.
 */

export const MAX_LOGO_BYTES = 1024 * 1024;
/** Couleurs ZAHFIT, proposées par défaut dans le formulaire. */
export const DEFAULT_COLORS = { primary: "#1f2e42", accent: "#e67334" } as const;

const HEX = /^#[0-9a-f]{6}$/;
export const isHexColor = (value: unknown): value is string => typeof value === "string" && HEX.test(value);

const color = (label: string) =>
  z
    .string({ error: `${label} est obligatoire.` })
    .trim()
    .toLowerCase()
    .refine((v) => HEX.test(v), `${label} : code couleur attendu, par exemple #1f2e42.`);

export const brandingSchema = z.object({
  primaryColor: color("La couleur principale"),
  accentColor: color("La couleur d'accent"),
});

/** Luminance relative (WCAG 2) d'une couleur #rrggbb. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const contrastRatio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const DARK_TEXT = "#111827";
const LIGHT_TEXT = "#ffffff";

/** Texte blanc ou foncé : celui qui contraste le plus avec le fond. */
export const textOn = (background: string) =>
  contrastRatio(background, LIGHT_TEXT) >= contrastRatio(background, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT;

export type BrandColors = { primary: string | null; accent: string | null };

/**
 * Feuille de style de la salle, limitée aux éléments `.tenant-theme`.
 * Seules des valeurs #rrggbb vérifiées y entrent (aucune injection possible) ;
 * renvoie null si la salle garde les couleurs ZAHFIT.
 */
export function themeCss({ primary, accent }: BrandColors): string | null {
  const light: string[] = [];
  const dark: string[] = [];

  if (isHexColor(primary)) {
    const on = textOn(primary);
    light.push(
      `--primary:${primary}`,
      `--primary-foreground:${on}`,
      `--sidebar:${primary}`,
      `--sidebar-foreground:${on}`,
      `--sidebar-accent:color-mix(in oklab, ${on} 14%, ${primary})`,
      `--sidebar-accent-foreground:${on}`,
      `--sidebar-border:color-mix(in oklab, ${on} 18%, ${primary})`,
    );
    // Mode sombre : le menu reste dans la couleur de la salle ; le reste suit
    // le thème ZAHFIT sombre, où la couleur d'accent sert de couleur principale.
    dark.push(
      `--sidebar:${primary}`,
      `--sidebar-foreground:${on}`,
      `--sidebar-accent:color-mix(in oklab, ${on} 14%, ${primary})`,
      `--sidebar-accent-foreground:${on}`,
      `--sidebar-border:color-mix(in oklab, ${on} 18%, ${primary})`,
    );
  }
  if (isHexColor(accent)) {
    const on = textOn(accent);
    const rules = [
      `--brand:${accent}`,
      `--brand-foreground:${on}`,
      `--ring:${accent}`,
      `--sidebar-primary:${accent}`,
      `--sidebar-primary-foreground:${on}`,
    ];
    light.push(...rules);
    dark.push(...rules, `--primary:${accent}`, `--primary-foreground:${on}`);
  }
  if (light.length === 0) return null;
  return `.tenant-theme{${light.join(";")}}.dark .tenant-theme{${dark.join(";")}}`;
}
