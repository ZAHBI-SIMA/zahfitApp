"use server";

import { redirect } from "next/navigation";
import * as z from "zod";
import { ok, requireActionContext, toFormState } from "@/lib/actions";
import { withTenant } from "@/lib/db";
import { ForbiddenError, requirePermission } from "@/lib/rbac/guard";
import { parseForm, type FormState } from "@/lib/validation";
import { tenantPaymentProvider } from "@/modules/integrations/integrations.service";
import {
  cancelMyOrder,
  cancelOrderByStaff,
  cancelOrderSchema,
  cartSchema,
  collectOrder,
  collectSchema,
  createShopPayment,
  initiateShopCheckout,
  orderMoneyReceived,
  placeOrder,
} from "@/modules/shop/orders.service";

const appUrl = () => (process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");

/** Commande du panier : à payer à l'accueil, ou en ligne (redirection vers le prestataire). */
export async function checkoutCartAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let destination: string;
  try {
    const ctx = await requireActionContext("self.shop");
    const parsed = parseForm(cartSchema, formData);
    if (parsed.state) return { ok: false, message: parsed.state.errors?.lines?.[0] ?? "Panier invalide." };
    const actor = { tenantId: ctx.tenant.id, userId: ctx.user.id };

    const provider =
      parsed.data.mode === "ONLINE"
        ? await withTenant(actor.tenantId, actor.userId, (tx) => tenantPaymentProvider(tx, actor.tenantId))
        : null;
    if (parsed.data.mode === "ONLINE" && !provider) {
      return { ok: false, message: "Le paiement en ligne n'est pas disponible : choisissez « Payer à l'accueil »." };
    }

    const { order, member, payment } = await withTenant(actor.tenantId, actor.userId, async (tx) => {
      const placed = await placeOrder(tx, actor, parsed.data);
      const payment = provider ? await createShopPayment(tx, placed.order, provider.id) : null;
      return { ...placed, payment };
    });

    if (provider && payment) {
      const base = appUrl();
      destination = await initiateShopCheckout(actor, provider, {
        order,
        payment,
        member,
        returnUrl: `${base}/member/boutique/commandes?paiement=${payment.id}`,
        notifyUrl: `${base}/api/webhooks/paiements/${provider.id}`,
      });
    } else {
      destination = `/member/boutique/commandes?creee=${order.number}`;
    }
  } catch (error) {
    return toFormState(error);
  }
  redirect(destination);
}

export async function cancelMyOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const ctx = await requireActionContext("self.shop");
    const orderId = z.uuid().safeParse(formData.get("orderId"));
    if (!orderId.success) return { ok: false, message: "Commande introuvable." };
    await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
      cancelMyOrder(tx, { tenantId: ctx.tenant.id, userId: ctx.user.id }, orderId.data),
    );
    return ok("Commande annulée.");
  } catch (error) {
    return toFormState(error);
  }
}

export async function collectOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const ctx = await requireActionContext("shop.sell");
    const parsed = parseForm(collectSchema, formData);
    if (parsed.state) return parsed.state;
    await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
      collectOrder(tx, { tenantId: ctx.tenant.id, userId: ctx.user.id }, parsed.data),
    );
    return ok("Commande remise à l'adhérent.");
  } catch (error) {
    return toFormState(error);
  }
}

/** Annulation par la salle ; si de l'argent a été reçu, réservée à « shop.manage » (comme une annulation de vente). */
export async function cancelOrderAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const ctx = await requireActionContext("shop.sell");
    const parsed = parseForm(cancelOrderSchema, formData);
    if (parsed.state) return parsed.state;
    const refundDue = await withTenant(ctx.tenant.id, ctx.user.id, async (tx) => {
      const money = await orderMoneyReceived(tx, parsed.data.orderId);
      if (money.saleId || money.paidOnline) requirePermission(ctx, "shop.manage");
      await cancelOrderByStaff(tx, { tenantId: ctx.tenant.id, userId: ctx.user.id }, parsed.data);
      return money.paidOnline;
    });
    return ok(refundDue ? "Commande annulée. Remboursez l'adhérent par Mobile Money." : "Commande annulée.");
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return { ok: false, message: "Cette commande est payée : seul un gérant ou l'administrateur peut l'annuler." };
    }
    return toFormState(error);
  }
}
