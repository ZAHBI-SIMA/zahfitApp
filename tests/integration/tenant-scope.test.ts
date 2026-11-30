/**
 * Filtre de salle explicite (lib/db.ts, docs/CHARGE.md). Les transactions
 * passent ici par le rôle PROPRIÉTAIRE, qui ignore le RLS : seul le filtre
 * ajouté par l'application peut donc restreindre les résultats.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, scopeArgs, withPlatform, withTenant, type Tx } from "@/lib/db";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const A = randomUUID();
const B = randomUUID();
const inA = <T>(fn: (tx: Tx) => Promise<T>) => withTenant(A, "scope-user", fn, owner);
const where = { tenantId: { in: [A, B] } };
let memberA = "";
let memberB = "";

beforeAll(async () => {
  await owner.tenant.createMany({
    data: [
      { id: A, slug: `scope-a-${run}`, name: "Salle A" },
      { id: B, slug: `scope-b-${run}`, name: "Salle B" },
    ],
  });
  const make = (tenantId: string, phone: string) =>
    owner.member.create({ data: { tenantId, code: "ADH-000001", firstName: "Awa", lastName: `Scope ${run}`, phone } });
  memberA = (await make(A, "+2250500000001")).id;
  memberB = (await make(B, "+2250500000002")).id;
});

afterAll(async () => {
  await owner.member.deleteMany({ where });
  await owner.tenant.deleteMany({ where: { id: { in: [A, B] } } });
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Contexte de salle : le filtre s'ajoute aux requêtes", () => {
  it("lectures multiples et comptages limités à la salle", async () => {
    const lastName = `Scope ${run}`;
    expect((await inA((tx) => tx.member.findMany({ where: { lastName } }))).map((m) => m.id)).toEqual([memberA]);
    expect(await inA((tx) => tx.member.count({ where: { lastName } }))).toBe(1);
    expect(await inA((tx) => tx.member.findFirst({ where: { id: memberB } }))).toBeNull();
    const grouped = await inA((tx) => tx.member.groupBy({ by: ["tenantId"], where: { lastName }, _count: true }));
    expect(grouped.map((g) => g.tenantId)).toEqual([A]);
  });

  it("lecture et écriture par identifiant d'une autre salle : sans effet", async () => {
    expect(await inA((tx) => tx.member.findUnique({ where: { id: memberB } }))).toBeNull();
    await expect(inA((tx) => tx.member.update({ where: { id: memberB }, data: { firstName: "Intrus" } }))).rejects.toThrow();
    expect((await inA((tx) => tx.member.updateMany({ where: { id: memberB }, data: { firstName: "Intrus" } }))).count).toBe(0);
    expect((await inA((tx) => tx.member.deleteMany({ where: { id: memberB } }))).count).toBe(0);
    expect((await owner.member.findUniqueOrThrow({ where: { id: memberB } })).firstName).toBe("Awa");
  });

  it("un filtre OU de la requête reste enfermé dans la salle", async () => {
    const found = await inA((tx) => tx.member.findMany({ where: { OR: [{ id: memberA }, { id: memberB }] } }));
    expect(found.map((m) => m.id)).toEqual([memberA]);
  });

  it("la plateforme n'est pas filtrée", async () => {
    const all = await withPlatform("scope-user", (tx) => tx.member.findMany({ where: { lastName: `Scope ${run}` } }), owner);
    expect(all.map((m) => m.id).sort()).toEqual([memberA, memberB].sort());
  });
});

describe("Règles de réécriture", () => {
  it("modèles sans tenantId, créations et absence de salle : arguments inchangés", () => {
    const args = { where: { id: "x" } };
    expect(scopeArgs("Tenant", "findMany", args, A)).toBe(args);
    expect(scopeArgs("Member", "create", args, A)).toBe(args);
    expect(scopeArgs("Member", "createMany", args, A)).toBe(args);
    expect(scopeArgs("Member", "findMany", args, null)).toBe(args);
  });

  it("filtre unique complété sans écraser la clé demandée", () => {
    expect(scopeArgs("Member", "findUnique", { where: { id: "x" } }, A)).toEqual({ where: { id: "x", tenantId: A } });
    expect(scopeArgs("Member", "count", undefined, A)).toEqual({ where: { tenantId: A } });
  });
});
