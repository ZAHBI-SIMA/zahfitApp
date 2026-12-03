/**
 * Sections libres de la page publique, contre PostgreSQL (RLS actif) :
 * brouillons, contenu, ordre, photos, limites et isolation entre salles.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withTenant, type Tx } from "@/lib/db";
import { loadPublicSectionImage, loadPublicTenant } from "@/modules/payments/online.service";
import { formatEntries, MAX_SECTIONS, sectionSchema } from "@/modules/tenants/sections.schema";
import {
  addSectionImage,
  createSection,
  deleteSection,
  listSections,
  moveSection,
  updateSection,
} from "@/modules/tenants/sections.service";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const A = { tenantId: randomUUID(), userId: `sec-a-${run}` };
const B = { tenantId: randomUUID(), userId: `sec-b-${run}` };
const slug = `sections-a-${run}`;
const as = <T>(who: typeof A, fn: (tx: Tx) => Promise<T>) => withTenant(who.tenantId, who.userId, fn);
const png = { bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]), mimeType: "image/png" as const };

/** Valeurs telles que les envoie le formulaire. */
const form = (over: Record<string, string> = {}) => ({
  title: "Nos services",
  eyebrow: "",
  body: "",
  entries: "",
  background: "PLAIN",
  placement: "AFTER_PLANS",
  buttonLabel: "",
  buttonTarget: "",
  buttonUrl: "",
  isVisible: "on",
  showInMenu: "on",
  ...over,
});

beforeAll(async () => {
  for (const [who, tenantSlug] of [
    [A, slug],
    [B, `sections-b-${run}`],
  ] as const) {
    await owner.user.create({ data: { id: who.userId, name: "Admin", email: `${who.userId}@test.local` } });
    await owner.tenant.create({ data: { id: who.tenantId, slug: tenantSlug, name: "Salle Sections" } });
    await owner.tenantMembership.create({ data: { tenantId: who.tenantId, userId: who.userId, role: "ADMIN" } });
  }
});

afterAll(async () => {
  for (const who of [A, B]) {
    const where = { tenantId: who.tenantId };
    await owner.publicSection.deleteMany({ where });
    await owner.auditLog.deleteMany({ where });
    await owner.tenantMembership.deleteMany({ where });
    await owner.tenant.delete({ where: { id: who.tenantId } });
    await owner.user.delete({ where: { id: who.userId } });
  }
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Validation", () => {
  it("un bouton exige un texte et une destination sûre", () => {
    for (const buttonUrl of ["javascript:alert(1)", "http://exemple.ci", "https://", "exemple.ci"]) {
      expect(sectionSchema.safeParse(form({ buttonLabel: "Voir", buttonTarget: "url", buttonUrl })).success).toBe(false);
    }
    expect(sectionSchema.safeParse(form({ buttonTarget: "formules" })).success).toBe(false);
    expect(sectionSchema.safeParse(form({ buttonLabel: "Voir" })).success).toBe(false);
    expect(
      sectionSchema.parse(form({ buttonLabel: "Voir", buttonTarget: "url", buttonUrl: "https://exemple.ci/offre" }))
        .buttonTarget,
    ).toBe("https://exemple.ci/offre");
  });

  it("la base refuse elle aussi un lien dangereux", async () => {
    await expect(
      owner.publicSection.create({
        data: { tenantId: A.tenantId, kind: "CTA", title: "x", position: 99, buttonTarget: "javascript:alert(1)" },
      }),
    ).rejects.toThrow();
  });
});

describe("Cycle d'une section", () => {
  it("brouillon invisible, puis publiée avec son contenu ; photo privée tant qu'elle est masquée", async () => {
    const section = await as(A, (tx) => createSection(tx, A, "TEXT"));
    expect(section.isVisible).toBe(false);
    await as(A, (tx) => addSectionImage(tx, A, section.id, png));
    const imageId = (await owner.publicSectionImage.findFirstOrThrow({ where: { sectionId: section.id } })).id;
    expect((await loadPublicTenant(slug))?.sections).toEqual([]);
    expect(await loadPublicSectionImage(slug, imageId)).toBeNull();

    const input = sectionSchema.parse(form({ title: "Histoire", body: "Depuis 2020" }));
    await as(A, (tx) => updateSection(tx, A, section.id, input));
    const [published] = (await loadPublicTenant(slug))!.sections;
    expect(published).toMatchObject({ title: "Histoire", body: "Depuis 2020", images: [{ id: imageId }] });
    expect((await loadPublicSectionImage(slug, imageId))?.mimeType).toBe("image/png");
    await as(A, (tx) => deleteSection(tx, A, section.id));
    expect(await owner.publicSectionImage.count({ where: { tenantId: A.tenantId } })).toBe(0);
  });

  it("entrées enregistrées et relues ; ligne incomplète refusée", async () => {
    const section = await as(A, (tx) => createSection(tx, A, "CARDS"));
    const entries = "Coaching | Un suivi chaque semaine\nSauna | Ouvert le soir";
    await as(A, (tx) => updateSection(tx, A, section.id, sectionSchema.parse(form({ entries }))));
    expect(formatEntries((await owner.publicSection.findUniqueOrThrow({ where: { id: section.id } })).items)).toBe(entries);
    await expect(
      as(A, (tx) => updateSection(tx, A, section.id, sectionSchema.parse(form({ entries: "Sans séparateur" })))),
    ).rejects.toMatchObject({ field: "entries" });
    await expect(as(A, (tx) => addSectionImage(tx, A, section.id, png))).rejects.toMatchObject({ field: "image" });
  });

  it("une seule photo remplacée ; galerie limitée à 8", async () => {
    const cta = await as(A, (tx) => createSection(tx, A, "CTA"));
    await as(A, (tx) => addSectionImage(tx, A, cta.id, png));
    await as(A, (tx) => addSectionImage(tx, A, cta.id, png));
    expect(await owner.publicSectionImage.count({ where: { sectionId: cta.id } })).toBe(1);

    const gallery = await as(A, (tx) => createSection(tx, A, "GALLERY"));
    for (let i = 0; i < 8; i++) await as(A, (tx) => addSectionImage(tx, A, gallery.id, png));
    await expect(as(A, (tx) => addSectionImage(tx, A, gallery.id, png))).rejects.toThrow(/8 photos maximum/);
  });

  it("monter et descendre ; limite du nombre de sections", async () => {
    const kinds = async () => (await as(A, (tx) => listSections(tx))).map((s) => s.kind);
    expect(await kinds()).toEqual(["CARDS", "CTA", "GALLERY"]);
    const [first, , third] = await as(A, (tx) => listSections(tx));
    await as(A, (tx) => moveSection(tx, A, third.id, "up"));
    expect(await kinds()).toEqual(["CARDS", "GALLERY", "CTA"]);
    await as(A, (tx) => moveSection(tx, A, first.id, "up")); // déjà en tête
    expect(await kinds()).toEqual(["CARDS", "GALLERY", "CTA"]);

    for (let i = (await kinds()).length; i < MAX_SECTIONS; i++) await as(A, (tx) => createSection(tx, A, "FAQ"));
    await expect(as(A, (tx) => createSection(tx, A, "FAQ"))).rejects.toThrow(/sections maximum/);
  });
});

describe("Isolation entre salles", () => {
  it("une salle ne voit, ne modifie ni n'enrichit les sections d'une autre", async () => {
    const [target] = await as(A, (tx) => listSections(tx));
    expect(await as(B, (tx) => listSections(tx))).toEqual([]);
    for (const attempt of [
      (tx: Tx) => updateSection(tx, B, target.id, sectionSchema.parse(form())),
      (tx: Tx) => deleteSection(tx, B, target.id),
      (tx: Tx) => addSectionImage(tx, B, target.id, png),
    ]) {
      await expect(as(B, attempt)).rejects.toThrow(/introuvable/);
    }
    // Même en contournant le service : la clé composite interdit de rattacher une photo à la section d'autrui.
    await expect(
      as(B, (tx) =>
        tx.publicSectionImage.create({
          data: { tenantId: B.tenantId, sectionId: target.id, mimeType: png.mimeType, data: png.bytes },
        }),
      ),
    ).rejects.toThrow();
  });
});
