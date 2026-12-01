import * as z from "zod";
import { audit } from "@/lib/audit";
import { withDbContext, type Tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { requiredText } from "@/lib/validation";
import { myMember } from "@/modules/members/member-space.service";
import type { PaymentProvider, ProviderStatus } from "@/modules/payments/providers";
import { assertTenantFeature } from "@/modules/saas/saas.service";
import { ORDER_RULES, isOrderOpen, memberCanCancel, orderNumber } from "@/modules/shop/orders.rules";
import { ONLINE_SELLER, createSale, lockProducts, reservedQuantities, voidSale } from "@/modules/shop/shop.service";

/**
 * Commandes boutique des adhérents. Une commande est une intention : elle
 * réserve le stock mais n'enregistre ni argent ni sortie. Ceux-ci passent
 * toujours par une VENTE (`createSale`) : au paiement en ligne confirmé, ou à
 * l'encaissement au comptoir. La caisse et les statistiques restent justes.
 */

type Actor = { tenantId: string; userId: string };

export const cartSchema = z.object({
  lines: z
    .string({ error: "Le panier est vide." })
    .transform((v, ctx) => {
      try {
        return JSON.parse(v) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Panier illisible." });
        return z.NEVER;
      }
    })
    .pipe(
      z
        .array(z.object({ productId: z.uuid(), quantity: z.number().int().min(1).max(ORDER_RULES.maxQuantityPerLine) }))
        .min(1, "Le panier est vide.")
        .max(ORDER_RULES.maxLines, `${ORDER_RULES.maxLines} articles différents au maximum.`),
    ),
  mode: z.enum(["AT_DESK", "ONLINE"], { error: "Choisissez comment payer." }),
});

export const collectSchema = z.object({
  orderId: z.uuid(),
  method: z.enum(["CASH", "MOBILE_MONEY", "CARD"]).default("CASH"),
});

export const cancelOrderSchema = z.object({ orderId: z.uuid(), reason: requiredText("Le motif", 120) });

async function lockOrder(tx: Tx, id: string) {
  await tx.$executeRaw`SELECT 1 FROM shop_orders WHERE id = ${id}::uuid FOR UPDATE`;
  const order = await tx.shopOrder.findUnique({ where: { id }, include: { lines: true } });
  if (!order) throw new BusinessError("Commande introuvable.");
  return order;
}

type OrderWithLines = Awaited<ReturnType<typeof lockOrder>>;

/** Enregistre la vente d'une commande aux prix figés à la commande. */
function sellOrder(
  tx: Tx,
  actor: Actor,
  order: OrderWithLines,
  method: "CASH" | "MOBILE_MONEY" | "CARD",
  reference: string | null,
) {
  return createSale(
    tx,
    actor,
    { lines: order.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })), method, reference, memberCode: null },
    { id: order.id, memberId: order.memberId, prices: new Map(order.lines.map((l) => [l.productId, l.unitPriceXof])) },
  );
}

// --- Adhérent --------------------------------------------------------------------

/** Passe la commande du panier (contexte de la salle, adhérent connecté). */
export async function placeOrder(tx: Tx, actor: Actor, input: z.infer<typeof cartSchema>, now = new Date()) {
  await assertTenantFeature(tx, actor.tenantId, "SHOP");
  if (input.mode === "ONLINE") await assertTenantFeature(tx, actor.tenantId, "ONLINE_PAYMENTS");
  const member = await myMember(tx, actor.userId);
  if (!member) throw new BusinessError("Votre compte n'est rattaché à aucune fiche adhérent : passez à l'accueil.");

  const quantities = new Map<string, number>();
  for (const l of input.lines) quantities.set(l.productId, (quantities.get(l.productId) ?? 0) + l.quantity);

  // Verrou sur les produits : deux commandes simultanées ne se partagent pas le dernier article.
  await lockProducts(tx, [...quantities.keys()]);

  const mine = await tx.shopOrder.findMany({
    where: { memberId: member.id, status: { in: ["AWAITING_PAYMENT", "TO_COLLECT"] } },
    select: { status: true, paymentMode: true, expiresAt: true },
  });
  if (mine.filter((o) => isOrderOpen(o, now)).length >= ORDER_RULES.maxOpenPerMember) {
    throw new BusinessError(
      `Vous avez déjà ${ORDER_RULES.maxOpenPerMember} commandes en cours : retirez-les ou annulez-en une.`,
    );
  }

  const products = await tx.product.findMany({ where: { id: { in: [...quantities.keys()] }, isActive: true } });
  if (products.length !== quantities.size) {
    throw new BusinessError("Un article du panier n'est plus en vente : retirez-le.");
  }
  const reserved = await reservedQuantities(tx, [...quantities.keys()], undefined, now);
  for (const p of products) {
    const qty = quantities.get(p.id)!;
    if (qty > ORDER_RULES.maxQuantityPerLine) {
      throw new BusinessError(`« ${p.name} » : ${ORDER_RULES.maxQuantityPerLine} unités au maximum.`);
    }
    const available = Math.max(0, p.stockQty - (reserved.get(p.id) ?? 0));
    if (p.trackStock && available < qty) {
      throw new BusinessError(`Stock insuffisant pour « ${p.name} » : ${available} disponible(s).`);
    }
  }
  const total = products.reduce((s, p) => s + p.priceXof * quantities.get(p.id)!, 0);
  if (total <= 0) throw new BusinessError("Le total de la commande doit être supérieur à 0.");

  const { orderSeq } = await tx.tenant.update({
    where: { id: actor.tenantId },
    data: { orderSeq: { increment: 1 } },
    select: { orderSeq: true },
  });
  const ttlMs =
    input.mode === "ONLINE" ? ORDER_RULES.onlineTtlMinutes * 60_000 : ORDER_RULES.pickupDays * 86_400_000;
  const order = await tx.shopOrder.create({
    data: {
      tenantId: actor.tenantId,
      number: orderNumber(orderSeq),
      memberId: member.id,
      status: input.mode === "ONLINE" ? "AWAITING_PAYMENT" : "TO_COLLECT",
      paymentMode: input.mode,
      totalXof: total,
      expiresAt: new Date(now.getTime() + ttlMs),
    },
  });
  await tx.shopOrderLine.createMany({
    data: products.map((p) => ({
      tenantId: actor.tenantId,
      orderId: order.id,
      productId: p.id,
      productName: p.name,
      unitPriceXof: p.priceXof,
      quantity: quantities.get(p.id)!,
      lineTotalXof: p.priceXof * quantities.get(p.id)!,
    })),
  });
  await audit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "shop_order.create",
    entityType: "shop_order",
    entityId: order.id,
    after: { number: order.number, totalXof: total, mode: input.mode },
  });
  return { order, member };
}

async function markCancelled(tx: Tx, actor: Actor, order: { id: string; number: string }, reason: string) {
  await tx.shopPayment.updateMany({ where: { orderId: order.id, status: "PENDING" }, data: { status: "EXPIRED" } });
  await tx.shopOrder.update({ where: { id: order.id }, data: { status: "CANCELLED", cancelReason: reason } });
  await audit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "shop_order.cancel",
    entityType: "shop_order",
    entityId: order.id,
    after: { number: order.number, reason },
  });
}

/** L'adhérent annule SA commande, tant qu'aucun argent n'a été reçu. */
export async function cancelMyOrder(tx: Tx, actor: Actor, orderId: string) {
  const member = await myMember(tx, actor.userId);
  const order = await lockOrder(tx, orderId);
  if (!member || order.memberId !== member.id) throw new BusinessError("Commande introuvable.");
  if (!memberCanCancel(order)) {
    throw new BusinessError("Cette commande ne peut plus être annulée en ligne : adressez-vous à l'accueil.");
  }
  await markCancelled(tx, actor, order, "Annulée par l'adhérent");
}

/** Commandes de l'adhérent connecté, les plus récentes d'abord. */
export async function listMyOrders(tx: Tx, userId: string) {
  const member = await myMember(tx, userId);
  if (!member) return [];
  return tx.shopOrder.findMany({
    where: { memberId: member.id },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { lines: { select: { productName: true, quantity: true, lineTotalXof: true } } },
  });
}

/** Paiement d'un adhérent (pour la page de retour) : jamais celui d'un autre. */
export async function myShopPayment(tx: Tx, userId: string, paymentId: string) {
  const member = await myMember(tx, userId);
  if (!member) return null;
  return tx.shopPayment.findFirst({
    where: { id: paymentId, order: { memberId: member.id } },
    select: { status: true, amountXof: true, order: { select: { number: true } } },
  });
}

// --- Comptoir ---------------------------------------------------------------------

/** Commandes à traiter, puis l'historique récent. */
export async function listShopOrders(tx: Tx, now = new Date()) {
  const include = {
    lines: { select: { productName: true, quantity: true, lineTotalXof: true } },
    member: { select: { code: true, firstName: true, lastName: true, phone: true } },
  } as const;
  const open = await tx.shopOrder.findMany({
    where: { status: "TO_COLLECT" },
    orderBy: { createdAt: "asc" },
    take: 100,
    include,
  });
  const recent = await tx.shopOrder.findMany({
    where: { status: { in: ["COMPLETED", "CANCELLED", "EXPIRED"] } },
    orderBy: { updatedAt: "desc" },
    take: 20,
    include,
  });
  return { open: open.filter((o) => isOrderOpen(o, now)), recent };
}

/**
 * Remet la commande à l'adhérent. À payer à l'accueil : la vente est
 * encaissée ici, avec le moyen choisi. Déjà payée en ligne : la remise seule
 * (la vente est créée maintenant si le stock manquait au paiement).
 */
export async function collectOrder(tx: Tx, actor: Actor, input: z.infer<typeof collectSchema>, now = new Date()) {
  const order = await lockOrder(tx, input.orderId);
  if (order.status !== "TO_COLLECT" || !isOrderOpen(order, now)) {
    throw new BusinessError("Cette commande n'est plus à retirer.");
  }
  let saleId = order.saleId;
  if (!saleId) {
    const method = order.paymentMode === "ONLINE" ? "MOBILE_MONEY" : input.method;
    saleId = (await sellOrder(tx, actor, order, method, order.number)).id;
  }
  await tx.shopOrder.update({ where: { id: order.id }, data: { saleId, status: "COMPLETED", completedAt: now } });
  await audit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "shop_order.complete",
    entityType: "shop_order",
    entityId: order.id,
    after: { number: order.number },
  });
}

/** La commande a-t-elle déjà encaissé de l'argent (vente à contre-passer, ou paiement à rembourser) ? */
export async function orderMoneyReceived(tx: Tx, orderId: string) {
  const paid = await tx.shopPayment.count({ where: { orderId, status: "SUCCEEDED" } });
  const order = await tx.shopOrder.findUnique({ where: { id: orderId }, select: { saleId: true } });
  return { saleId: order?.saleId ?? null, paidOnline: paid > 0 };
}

/**
 * Annulation par la salle. Si une vente existe (paiement en ligne), elle est
 * annulée (articles remis en stock) ; le remboursement Mobile Money reste à
 * faire par la salle.
 */
export async function cancelOrderByStaff(tx: Tx, actor: Actor, input: z.infer<typeof cancelOrderSchema>) {
  const order = await lockOrder(tx, input.orderId);
  if (order.status !== "TO_COLLECT" && order.status !== "AWAITING_PAYMENT") {
    throw new BusinessError("Cette commande est déjà terminée.");
  }
  if (order.saleId) await voidSale(tx, actor, { saleId: order.saleId, reason: input.reason });
  await markCancelled(tx, actor, order, input.reason);
}

// --- Paiement en ligne ------------------------------------------------------------

/** Crée la tentative de paiement d'une commande (même transaction que la commande). */
export function createShopPayment(
  tx: Tx,
  order: { id: string; tenantId: string; totalXof: number; expiresAt: Date },
  providerId: string,
) {
  return tx.shopPayment.create({
    data: {
      tenantId: order.tenantId,
      orderId: order.id,
      amountXof: order.totalXof,
      provider: providerId,
      expiresAt: order.expiresAt,
    },
  });
}

const inShop = <T>(tenantId: string, fn: (tx: Tx) => Promise<T>) => withDbContext({ tenantId }, fn);

/**
 * Appel au prestataire HORS transaction (une API lente ne bloque pas la
 * base). En cas d'échec, la commande est annulée et libère le stock.
 */
export async function initiateShopCheckout(
  actor: Actor,
  provider: PaymentProvider,
  checkout: {
    order: { id: string; number: string };
    payment: { id: string; amountXof: number };
    member: { firstName: string; lastName: string; phone: string; email: string | null };
    returnUrl: string;
    notifyUrl: string;
  },
) {
  const { order, payment, member } = checkout;
  try {
    const created = await provider.initiate({
      paymentId: payment.id,
      amountXof: payment.amountXof,
      description: `Commande ${order.number}`,
      customer: { name: `${member.firstName} ${member.lastName}`, phone: member.phone, email: member.email },
      returnUrl: checkout.returnUrl,
      notifyUrl: checkout.notifyUrl,
    });
    await inShop(actor.tenantId, (tx) =>
      tx.shopPayment.update({ where: { id: payment.id }, data: { providerRef: created.providerRef } }),
    );
    return created.checkoutUrl;
  } catch (error) {
    await inShop(actor.tenantId, (tx) => markCancelled(tx, actor, order, "Paiement indisponible"));
    throw error instanceof BusinessError
      ? error
      : new BusinessError("Le service de paiement est indisponible. Réessayez dans un instant.");
  }
}

/**
 * Applique le statut du prestataire à un paiement en attente. Idempotent.
 * Confirmé : la vente est créée aussitôt (l'argent est reçu) et la commande
 * passe « à retirer ».
 */
export async function applyShopPaymentStatus(
  tenantId: string,
  paymentId: string,
  status: ProviderStatus,
  amountXof: number | null,
) {
  return inShop(tenantId, async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM shop_payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
    const payment = await tx.shopPayment.findUniqueOrThrow({ where: { id: paymentId } });
    const log = (action: string, after: Record<string, string | number | null>) =>
      audit(tx, { tenantId, action, entityType: "shop_payment", entityId: paymentId, after });

    if (payment.status !== "PENDING") {
      // Argent reçu après une expiration ou une annulation : à signaler pour remboursement.
      if (status === "SUCCEEDED" && payment.status !== "SUCCEEDED") {
        await log("shop_payment.late", { amountXof: payment.amountXof });
      }
      return { outcome: "already" as const };
    }
    if (status === "PENDING") return { outcome: "pending" as const };

    const order = await lockOrder(tx, payment.orderId);
    if (status === "FAILED" || (amountXof !== null && amountXof !== payment.amountXof)) {
      const mismatch = status === "SUCCEEDED";
      await tx.shopPayment.update({ where: { id: paymentId }, data: { status: "FAILED" } });
      if (order.status === "AWAITING_PAYMENT") {
        await tx.shopOrder.update({
          where: { id: order.id },
          data: { status: "CANCELLED", cancelReason: "Paiement non abouti" },
        });
      }
      await log(mismatch ? "shop_payment.amount_mismatch" : "shop_payment.failed", {
        expected: payment.amountXof,
        received: amountXof,
      });
      return { outcome: mismatch ? ("amount_mismatch" as const) : ("failed" as const) };
    }

    await tx.shopPayment.update({ where: { id: paymentId }, data: { status: "SUCCEEDED", paidAt: new Date() } });
    let saleId: string | null = null;
    try {
      const actor = { tenantId, userId: ONLINE_SELLER };
      saleId = (await sellOrder(tx, actor, order, "MOBILE_MONEY", payment.providerRef)).id;
    } catch (error) {
      // Stock manquant malgré la réservation (ajustement d'inventaire) : le paiement
      // reste acquis, la salle complète le stock puis remet, ou annule et rembourse.
      if (!(error instanceof BusinessError)) throw error;
      await log("shop_payment.stock_issue", { reason: error.message });
    }
    await tx.shopOrder.update({ where: { id: order.id }, data: { status: "TO_COLLECT", saleId } });
    await log("shop_payment.confirmed", { amountXof: payment.amountXof, order: order.number });
    return { outcome: "confirmed" as const };
  });
}

/**
 * Filet de sécurité (tâche « paiements », toutes les 5 minutes) : interroge le
 * prestataire pour les paiements en attente, puis fait expirer les paiements
 * abandonnés et les commandes non retirées.
 */
export async function reconcileShopOrders(
  getProvider: (id: string, tenantId: string) => PaymentProvider | null | Promise<PaymentProvider | null>,
  now = new Date(),
) {
  const pending = await withDbContext({ platform: true }, (tx) =>
    tx.shopPayment.findMany({
      where: { status: "PENDING", createdAt: { lt: new Date(now.getTime() - 2 * 60_000) } },
      select: { id: true, tenantId: true, provider: true, providerRef: true },
      take: 200,
    }),
  );
  const summary = { checked: pending.length, confirmed: 0, expiredOrders: 0 };
  for (const p of pending) {
    if (!p.providerRef) continue;
    try {
      const provider = await getProvider(p.provider, p.tenantId);
      if (!provider) continue;
      const remote = await provider.fetchStatus(p.providerRef);
      if (remote.status !== "PENDING") {
        const { outcome } = await applyShopPaymentStatus(p.tenantId, p.id, remote.status, remote.amountXof);
        if (outcome === "confirmed") summary.confirmed++;
      }
    } catch {
      // Prestataire injoignable : on réessaiera au prochain passage.
    }
  }

  const stale = await withDbContext({ platform: true }, (tx) =>
    tx.shopOrder.findMany({
      where: {
        expiresAt: { lt: now },
        saleId: null,
        OR: [{ status: "AWAITING_PAYMENT" }, { status: "TO_COLLECT", paymentMode: "AT_DESK" }],
      },
      select: { id: true, tenantId: true },
      take: 200,
    }),
  );
  for (const o of stale) {
    await inShop(o.tenantId, async (tx) => {
      await tx.shopPayment.updateMany({ where: { orderId: o.id, status: "PENDING" }, data: { status: "EXPIRED" } });
      const updated = await tx.shopOrder.updateMany({
        where: { id: o.id, saleId: null, status: { in: ["AWAITING_PAYMENT", "TO_COLLECT"] } },
        data: { status: "EXPIRED" },
      });
      if (updated.count) {
        summary.expiredOrders++;
        await audit(tx, { tenantId: o.tenantId, action: "shop_order.expire", entityType: "shop_order", entityId: o.id });
      }
    });
  }
  return summary;
}
