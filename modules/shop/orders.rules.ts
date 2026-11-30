import type { ShopOrderPayment, ShopOrderStatus } from "@/lib/generated/prisma/enums";

/**
 * Règles des commandes boutique (pures, utilisables aussi par le navigateur).
 * Les mêmes bornes sont reprises par la base (migration 20270121080900).
 */
export const ORDER_RULES = {
  /** Au-delà, un adhérent doit retirer ou annuler une commande avant d'en passer une autre. */
  maxOpenPerMember: 3,
  maxQuantityPerLine: 20,
  maxLines: 20,
  /** Paiement en ligne non confirmé : la réservation tombe. */
  onlineTtlMinutes: 30,
  /** Commande « à payer à l'accueil » non retirée : elle expire. */
  pickupDays: 7,
} as const;

export const ORDER_STATUS_LABELS: Record<ShopOrderStatus, string> = {
  AWAITING_PAYMENT: "Paiement en attente",
  TO_COLLECT: "À retirer",
  COMPLETED: "Remise",
  CANCELLED: "Annulée",
  EXPIRED: "Expirée",
};

export const ORDER_PAYMENT_LABELS: Record<ShopOrderPayment, string> = {
  ONLINE: "Payée en ligne",
  AT_DESK: "À payer à l'accueil",
};

export const orderNumber = (seq: number) => `CMD-${String(seq).padStart(6, "0")}`;

/** Une commande « à retirer » payée en ligne n'expire jamais : l'argent est reçu. */
export function isOrderOpen(
  order: { status: ShopOrderStatus; paymentMode: ShopOrderPayment; expiresAt: Date },
  now = new Date(),
) {
  if (order.status !== "AWAITING_PAYMENT" && order.status !== "TO_COLLECT") return false;
  return (order.paymentMode === "ONLINE" && order.status === "TO_COLLECT") || order.expiresAt > now;
}

/** L'adhérent annule seul tant qu'aucun argent n'a été reçu. */
export const memberCanCancel = (order: { status: ShopOrderStatus; paymentMode: ShopOrderPayment }) =>
  order.status === "AWAITING_PAYMENT" || (order.status === "TO_COLLECT" && order.paymentMode === "AT_DESK");
