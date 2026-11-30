/**
 * Charte graphique des salles : texte toujours lisible et aucune valeur
 * autre qu'une couleur #rrggbb n'entre dans la feuille de style.
 */
import { describe, expect, it } from "vitest";
import { brandingSchema, contrastRatio, textOn, themeCss } from "@/modules/tenants/branding";

describe("Lisibilité", () => {
  it("texte blanc sur fond foncé, foncé sur fond clair", () => {
    expect(textOn("#1f2e42")).toBe("#ffffff");
    expect(textOn("#fde047")).toBe("#111827");
    expect(textOn("#ffffff")).toBe("#111827");
    expect(textOn("#000000")).toBe("#ffffff");
  });

  it("quelle que soit la couleur choisie, le texte atteint un contraste d'au moins 4:1", () => {
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          const hex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
          expect(contrastRatio(hex, textOn(hex)), hex).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });
});

describe("Feuille de style", () => {
  it("sans couleur : couleurs ZAHFIT conservées", () => {
    expect(themeCss({ primary: null, accent: null })).toBeNull();
  });

  it("couleurs appliquées au thème et au menu", () => {
    const css = themeCss({ primary: "#14532d", accent: "#f59e0b" })!;
    expect(css).toContain("--primary:#14532d");
    expect(css).toContain("--sidebar:#14532d");
    expect(css).toContain("--brand:#f59e0b");
    expect(css.startsWith(".tenant-theme{")).toBe(true);
  });

  it("toute valeur douteuse est ignorée (pas d'injection CSS)", () => {
    const attack = "#000000;}body{display:none}";
    expect(themeCss({ primary: attack, accent: "red" })).toBeNull();
    expect(themeCss({ primary: attack, accent: "#f59e0b" })).not.toContain("display:none");
  });

  it("le formulaire n'accepte que #rrggbb", () => {
    expect(brandingSchema.safeParse({ primaryColor: "#ABCDEF", accentColor: "#123456" }).data?.primaryColor).toBe("#abcdef");
    expect(brandingSchema.safeParse({ primaryColor: "bleu", accentColor: "#123456" }).success).toBe(false);
    expect(brandingSchema.safeParse({ primaryColor: "#123456" }).success).toBe(false);
  });
});
