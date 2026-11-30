/**
 * Commandes boutique des adhérents contre PostgreSQL (RLS actif) : réservation
 * du stock, encaissement au comptoir aux prix figés, paiement en ligne,
 * annulations, expiration et garanties de la base.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, prisma, withTenant, type Tx } from "@/lib/db";
import {
  applyShopPaymentStatus,
  cancelMyOrder,
  cancelOrderByStaff,
  collectOrder,
  createShopPayment,
  listMyOrders,
  placeOrder,
  reconcileShopOrders,
} from "@/modules/shop/orders.service";
import { createSale } from "@/modules/shop/shop.service";

const owner = createPrismaClient(process.env.TEST_OWNER_DATABASE_URL!);
const run = randomUUID().slice(0, 8);
const T = randomUUID();
const OTHER = randomUUID();
const AWA = { tenantId: T, userId: `cmd-awa-${run}` };
const KOFFI = { tenantId: T, userId: `cmd-koffi-${run}` };
const STAFF = { tenantId: T, userId: `cmd-staff-${run}` };
const asUser = <R>(a: { tenantId: string; userId: string }, fn: (tx: Tx) => Promise<R>) => withTenant(a.tenantId, a.userId, fn);
let water = "";
let towel = "";

const stock = async (id: string) => (await owner.product.findUniqueOrThrow({ where: { id } })).stockQty;
const orderOf = (id: string) => owner.shopOrder.findUniqueOrThrow({ where: { id } });
const cart = (productId: string, quantity: number) => [{ productId, quantity }];

beforeAll(async () => {
  await owner.user.createMany({
    data: [AWA, KOFFI, STAFF].map((a) => ({ id: a.userId, name: a.userId, email: `${a.userId}@test.local` })),
  });
  await owner.tenant.createMany({
    data: [
      { id: T, slug: `cmd-${run}`, name: "Salle commandes" },
      { id: OTHER, slug: `cmd-o-${run}`, name: "Autre salle" },
    ],
  });
  await owner.member.createMany({
    data: [
      { tenantId: T, userId: AWA.userId, code: "ADH-000001", firstName: "Awa", lastName: "Koné", phone: "+2250700000011" },
      { tenantId: T, userId: KOFFI.userId, code: "ADH-000002", firstName: "Koffi", lastName: "Yao", phone: "+2250700000012" },
    ],
  });
  water = (await owner.product.create({ data: { tenantId: T, name: "Eau", priceXof: 500 } })).id;
  towel = (await owner.product.create({ data: { tenantId: T, name: "Serviette", priceXof: 1000, trackStock: false } })).id;
  await owner.stockMovement.create({ data: { tenantId: T, productId: water, kind: "RESTOCK", quantity: 5 } });
});

afterAll(async () => {
  const where = { tenantId: { in: [T, OTHER] } };
  await owner.shopPayment.deleteMany({ where });
  await owner.shopOrderLine.deleteMany({ where });
  await owner.shopOrder.deleteMany({ where });
  await owner.stockMovement.deleteMany({ where });
  await owner.saleLine.deleteMany({ where });
  await owner.sale.deleteMany({ where });
  await owner.product.deleteMany({ where });
  await owner.member.deleteMany({ where });
  await owner.auditLog.deleteMany({ where });
  await owner.tenant.deleteMany({ where: { id: { in: [T, OTHER] } } });
  await owner.user.deleteMany({ where: { id: { in: [AWA.userId, KOFFI.userId, STAFF.userId] } } });
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("Commande à payer à l'accueil", () => {
  let orderId = "";

  it("enregistrée à retirer, stock réservé sans sortie", async () => {
    const { order } = await asUser(AWA, (tx) => placeOrder(tx, AWA, { lines: cart(water, 3), mode: "AT_DESK" }));
    orderId = order.id;
    expect(order).toMatchObject({ status: "TO_COLLECT", totalXof: 1500, number: "CMD-000001" });
    expect(await stock(water)).toBe(5);
  });

  it("la réservation protège l'article : ni autre commande ni vente au comptoir au-delà de 2", async () => {
    await expect(asUser(KOFFI, (tx) => placeOrder(tx, KOFFI, { lines: cart(water, 3), mode: "AT_DESK" }))).rejects.toThrow(
      /2 disponible/,
    );
    await expect(
      asUser(STAFF, (tx) => createSale(tx, STAFF, { lines: cart(water, 3), method: "CARD", reference: null, memberCode: null })),
    ).rejects.toThrow(/réservé/);
  });

  it("un adhérent ne voit ni n'annule la commande d'un autre", async () => {
    expect(await asUser(KOFFI, (tx) => listMyOrders(tx, KOFFI.userId))).toEqual([]);
    await expect(asUser(KOFFI, (tx) => cancelMyOrder(tx, KOFFI, orderId))).rejects.toThrow(/introuvable/);
  });

  it("encaissée au prix figé à la commande, stock sorti, commande figée", async () => {
    await owner.product.update({ where: { id: water }, data: { priceXof: 900 } });
    await asUser(STAFF, (tx) => collectOrder(tx, STAFF, { orderId, method: "CARD" }));
    const order = await orderOf(orderId);
    expect(order.status).toBe("COMPLETED");
    const sale = await owner.sale.findUniqueOrThrow({ where: { id: order.saleId! }, include: { lines: true } });
    expect(sale).toMatchObject({ totalXof: 1500, method: "CARD", soldById: STAFF.userId });
    expect(sale.lines[0].unitPriceXof).toBe(500);
    expect(await stock(water)).toBe(2);
    await expect(asUser(STAFF, (tx) => collectOrder(tx, STAFF, { orderId, method: "CARD" }))).rejects.toThrow();
  });

  it("au plus 3 commandes en cours ; l'adhérent annule la sienne", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      ids.push((await asUser(AWA, (tx) => placeOrder(tx, AWA, { lines: cart(towel, 1), mode: "AT_DESK" }))).order.id);
    }
    await expect(asUser(AWA, (tx) => placeOrder(tx, AWA, { lines: cart(towel, 1), mode: "AT_DESK" }))).rejects.toThrow(
      /3 commandes/,
    );
    for (const id of ids) await asUser(AWA, (tx) => cancelMyOrder(tx, AWA, id));
    expect((await orderOf(ids[0])).status).toBe("CANCELLED");
  });
});

describe("Paiement en ligne", () => {
  const start = (lines: { productId: string; quantity: number }[]) =>
    asUser(KOFFI, async (tx) => {
      const { order } = await placeOrder(tx, KOFFI, { lines, mode: "ONLINE" });
      const payment = await createShopPayment(tx, order, "sandbox");
      return { order, payment };
    });

  it("confirmé : vente « en ligne » créée aussitôt, à retirer, notification rejouée sans effet", async () => {
    const { order, payment } = await start(cart(water, 1));
    expect(order.status).toBe("AWAITING_PAYMENT");
    expect((await applyShopPaymentStatus(T, payment.id, "SUCCEEDED", 900)).outcome).toBe("confirmed");
    const confirmed = await orderOf(order.id);
    expect(confirmed.status).toBe("TO_COLLECT");
    const sale = await owner.sale.findUniqueOrThrow({ where: { id: confirmed.saleId! } });
    expect(sale).toMatchObject({ soldById: "online", method: "MOBILE_MONEY", totalXof: 900 });
    expect(await stock(water)).toBe(1);
    expect((await applyShopPaymentStatus(T, payment.id, "SUCCEEDED", 900)).outcome).toBe("already");

    await expect(asUser(KOFFI, (tx) => cancelMyOrder(tx, KOFFI, order.id))).rejects.toThrow(/accueil/);
    await asUser(STAFF, (tx) => cancelOrderByStaff(tx, STAFF, { orderId: order.id, reason: "Rupture" }));
    expect((await orderOf(order.id)).status).toBe("CANCELLED");
    expect(await stock(water)).toBe(2); // vente annulée : article remis en stock
  });

  it("montant différent : rien n'est vendu, commande annulée", async () => {
    const { order, payment } = await start(cart(water, 1));
    expect((await applyShopPaymentStatus(T, payment.id, "SUCCEEDED", 1)).outcome).toBe("amount_mismatch");
    expect(await orderOf(order.id)).toMatchObject({ status: "CANCELLED", saleId: null });
    expect(await stock(water)).toBe(2);
  });

  it("abandonné : la commande expire et libère le stock", async () => {
    const { order } = await start(cart(water, 2));
    await reconcileShopOrders(() => null, new Date(Date.now() + 31 * 60_000));
    expect((await orderOf(order.id)).status).toBe("EXPIRED");
    await asUser(STAFF, (tx) => createSale(tx, STAFF, { lines: cart(water, 2), method: "CARD", reference: null, memberCode: null }));
    expect(await stock(water)).toBe(0);
  });
});

describe("Garanties de la base", () => {
  it("montant non modifiable, aucune suppression, paiement au mauvais montant refusé, rien d'une autre salle", async () => {
    const { order } = await asUser(AWA, (tx) => placeOrder(tx, AWA, { lines: cart(towel, 1), mode: "AT_DESK" }));
    await expect(asUser(STAFF, (tx) => tx.shopOrder.update({ where: { id: order.id }, data: { totalXof: 1 } }))).rejects.toThrow();
    await expect(asUser(STAFF, (tx) => tx.shopOrder.deleteMany({ where: { id: order.id } }))).rejects.toThrow();
    await expect(asUser(STAFF, (tx) => createShopPayment(tx, { ...order, totalXof: 1 }, "sandbox"))).rejects.toThrow();
    expect(await withTenant(OTHER, "x", (tx) => tx.shopOrder.findMany())).toEqual([]);
  });
});
