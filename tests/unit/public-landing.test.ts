import { describe, expect, it } from "vitest";
import { formatPublicLandingEntries, readPublicLandingItems, tenantSettingsSchema } from "@/modules/tenants/tenants.schema";

const settings = (overrides: Record<string, unknown> = {}) => ({
  name: "Salle Test",
  phone: "",
  email: "",
  address: "",
  commune: "",
  city: "",
  description: "",
  facebook: "",
  instagram: "",
  tiktok: "",
  website: "",
  publicHeroTitle: "Bougez avec nous",
  publicLandingSectionType: "FAQ",
  publicLandingEntries: "",
  ...overrides,
});

describe("Personnalisation de la page publique", () => {
  it("convertit les lignes FAQ en entrées structurées et les reformate", () => {
    const result = tenantSettingsSchema.safeParse(
      settings({
        publicLandingEntries: "Quels horaires ? | Du lundi au samedi.\nOù ? | À Cocody.",
      }),
    );

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.publicLandingItems).toEqual([
      { question: "Quels horaires ?", answer: "Du lundi au samedi." },
      { question: "Où ?", answer: "À Cocody." },
    ]);
    expect(formatPublicLandingEntries("FAQ", result.data.publicLandingItems)).toBe(
      "Quels horaires ? | Du lundi au samedi.\nOù ? | À Cocody.",
    );
  });

  it("valide les témoignages et rejette une entrée sans séparateur", () => {
    const testimonial = tenantSettingsSchema.safeParse(
      settings({
        publicLandingSectionType: "TESTIMONIALS",
        publicLandingEntries: "Une super équipe. | Awa",
      }),
    );
    expect(testimonial.success && testimonial.data.publicLandingItems).toEqual([{ quote: "Une super équipe.", author: "Awa" }]);

    const invalid = tenantSettingsSchema.safeParse(settings({ publicLandingEntries: "Question sans réponse" }));
    expect(invalid.success).toBe(false);
  });

  it("limite le nombre d'entrées éditables à huit", () => {
    const entries = Array.from({ length: 9 }, (_, index) => `Question ${index + 1} | Réponse`).join("\n");
    expect(tenantSettingsSchema.safeParse(settings({ publicLandingEntries: entries })).success).toBe(false);
  });

  it("ne lit pas les entrées stockées dans un format incompatible avec la section", () => {
    expect(readPublicLandingItems("FAQ", [{ quote: "Avis", author: "Awa" }])).toEqual([]);
  });
});
