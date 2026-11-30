/**
 * Charte graphique et logo contre PostgreSQL : enregistrement journalisé,
 * contraintes de la base, cloisonnement entre salles, catalogue sans
 * données internes.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withTenant, type Tx } from "@/lib/db";
import { loadPublicBranding, loadPublicLogo } from "@/modules/payments/online.service";
import { listCatalogue } from "@/modules/shop/shop.service";
import { updateTenantBranding } from "@/modules/tenants/tenants.service";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const A = { tenantId: randomUUID(), userId: `brand-a-${run}` };
const B = { tenantId: randomUUID(), userId: `brand-b-${run}` };
const slugA = `brand-a-${run}`;
const inA = <T>(fn: (tx: Tx) => Promise<T>) => withTenant(A.tenantId, A.userId, fn);
const inB = <T>(fn: (tx: Tx) => Promise<T>) => withTenant(B.tenantId, B.userId, fn);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const where = { tenantId: { in: [A.tenantId, B.tenantId] } };

beforeAll(async () => {
  await owner.tenant.createMany({
    data: [
      { id: A.tenantId, slug: slugA, name: "Salle A" },
      { id: B.tenantId, slug: `brand-b-${run}`, name: "Salle B" },
    ],
  });
  await owner.product.createMany({
    data: [
      { tenantId: A.tenantId, name: "Gourde", priceXof: 3000, costXof: 1000 },
      { tenantId: A.tenantId, name: "Retiré", priceXof: 500, isActive: false },
    ],
  });
});

afterAll(async () => {
  await owner.product.deleteMany({ where });
  await owner.tenantLogo.deleteMany({ where });
  await owner.auditLog.deleteMany({ where });
  await owner.tenant.deleteMany({ where: { id: { in: [A.tenantId, B.tenantId] } } });
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Charte graphique et logo", () => {
  it("enregistrés, journalisés et servis à la page publique de la salle", async () => {
    await inA((tx) =>
      updateTenantBranding(tx, A, { primaryColor: "#14532d", accentColor: "#f59e0b" }, { bytes: PNG, mimeType: "image/png" }),
    );
    expect(await loadPublicBranding(slugA)).toEqual({ brandPrimaryColor: "#14532d", brandAccentColor: "#f59e0b" });
    const logo = await loadPublicLogo(slugA);
    expect(logo?.mimeType).toBe("image/png");
    expect(Array.from(logo!.data)).toEqual(Array.from(PNG));
    const log = await owner.auditLog.findFirst({ where: { tenantId: A.tenantId, action: "tenant.branding.update" } });
    expect(log).not.toBeNull();
  });

  it("logo inchangé sans nouveau fichier, retiré sur demande ; retour aux couleurs ZAHFIT", async () => {
    await inA((tx) => updateTenantBranding(tx, A, null));
    expect(await loadPublicLogo(slugA)).not.toBeNull();
    expect(await loadPublicBranding(slugA)).toEqual({ brandPrimaryColor: null, brandAccentColor: null });
    await inA((tx) => updateTenantBranding(tx, A, null, null));
    expect(await loadPublicLogo(slugA)).toBeNull();
  });

  it("la base refuse une couleur hors format, un SVG et un logo de plus de 1 Mo", async () => {
    await expect(inA((tx) => updateTenantBranding(tx, A, { primaryColor: "red;}", accentColor: "#f59e0b" }))).rejects.toThrow();
    await expect(
      inA((tx) => tx.tenantLogo.create({ data: { tenantId: A.tenantId, mimeType: "image/svg+xml", data: PNG } })),
    ).rejects.toThrow();
    await expect(
      inA((tx) => tx.tenantLogo.create({ data: { tenantId: A.tenantId, mimeType: "image/png", data: new Uint8Array(1_048_577) } })),
    ).rejects.toThrow();
  });

  it("une salle ne peut pas écrire le logo d'une autre", async () => {
    await expect(
      inB((tx) => tx.tenantLogo.create({ data: { tenantId: A.tenantId, mimeType: "image/png", data: PNG } })),
    ).rejects.toThrow();
  });

  it("catalogue : articles en vente seulement, sans coût d'achat ; rien d'une autre salle", async () => {
    const products = await inA((tx) => listCatalogue(tx));
    expect(products.map((p) => p.name)).toEqual(["Gourde"]);
    expect(products[0]).not.toHaveProperty("costXof");
    expect(await inB((tx) => listCatalogue(tx))).toEqual([]);
  });
});
