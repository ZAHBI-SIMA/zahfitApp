/**
 * Dans une transaction, une seule requête à la fois part sur la connexion,
 * même quand Prisma lance les sous-requêtes de plusieurs relations en
 * parallèle (`pg` le déprécie et le refusera en version 9).
 *
 * L'avertissement n'est émis qu'une fois par processus : ce fichier a le sien.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withDbContext } from "@/lib/db";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const tenantId = randomUUID();
const warnings: string[] = [];
const listen = (warning: Error) => warnings.push(warning.message);

beforeAll(async () => {
  process.on("warning", listen);
  await owner.tenant.create({ data: { id: tenantId, slug: `queue-${tenantId.slice(0, 8)}`, name: "Salle File" } });
});

afterAll(async () => {
  process.off("warning", listen);
  await owner.tenant.delete({ where: { id: tenantId } });
  await owner.$disconnect();
  await prisma.$disconnect();
});

const severalRelations = { saasPlan: true, logo: true, publicHeroImage: true, memberships: true } as const;

describe("Transaction : une requête à la fois", () => {
  it("plusieurs relations : résultat complet et aucun avertissement de concurrence", async () => {
    const tenant = await withDbContext({ tenantId }, (tx) =>
      tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, include: severalRelations }),
    );
    // Les avertissements de Node sont émis au tour de boucle suivant.
    await new Promise((resolve) => setImmediate(resolve));
    expect(tenant).toMatchObject({ id: tenantId, logo: null, memberships: [] });
    expect(warnings.filter((w) => w.includes("client.query()"))).toEqual([]);
  });

  it("une requête en échec n'immobilise pas la file : la transaction se termine", async () => {
    await expect(
      withDbContext({ tenantId }, async (tx) => {
        await tx.$queryRaw`SELECT 1 / 0`;
      }),
    ).rejects.toThrow();
    await expect(
      withDbContext({ tenantId }, (tx) => tx.tenant.count({ where: { id: tenantId } })),
    ).resolves.toBe(1);
  });
});
