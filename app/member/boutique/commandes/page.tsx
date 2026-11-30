import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { AutoRefresh } from "@/components/public/public-forms";
import { ClearCart } from "@/components/shop/member-cart";
import { CancelMyOrderButton } from "@/components/shop/order-actions";
import { Badge } from "@/components/ui/badge";
import { withTenant } from "@/lib/db";
import { formatDateTime, formatXof } from "@/lib/format";
import { requireSpace } from "@/lib/session";
import { ORDER_PAYMENT_LABELS, ORDER_STATUS_LABELS, isOrderOpen, memberCanCancel } from "@/modules/shop/orders.rules";
import { listMyOrders, myShopPayment } from "@/modules/shop/orders.service";

export const metadata: Metadata = { title: "Mes commandes" };

export default async function MyOrdersPage({ searchParams }: PageProps<"/member/boutique/commandes">) {
  const ctx = await requireSpace("member", "SHOP");
  const params = await searchParams;
  const paymentId =
    typeof params.paiement === "string" && /^[0-9a-f-]{36}$/.test(params.paiement) ? params.paiement : null;
  const created = typeof params.creee === "string" && /^CMD-\d{6,}$/.test(params.creee) ? params.creee : null;

  const { orders, payment } = await withTenant(ctx.tenant.id, ctx.user.id, async (tx) => ({
    orders: await listMyOrders(tx, ctx.user.id),
    payment: paymentId ? await myShopPayment(tx, ctx.user.id, paymentId) : null,
  }));
  const now = new Date();

  return (
    <>
      <PageHeader title="Mes commandes" description="Vos commandes à la boutique, à retirer à l'accueil." />
      <p className="mb-4 text-sm">
        <Link href="/member/boutique" className="text-primary hover:underline">
          ← Retour à la boutique
        </Link>
      </p>

      {(created || payment?.status === "SUCCEEDED") && <ClearCart slug={ctx.tenant.slug} />}
      {created && (
        <p role="status" className="mb-4 rounded-lg border border-brand/40 bg-brand/10 px-4 py-3 text-sm">
          Commande {created} enregistrée. Retirez-la et réglez-la à l&apos;accueil.
        </p>
      )}
      {payment && (
        <p role="status" className="mb-4 rounded-lg border px-4 py-3 text-sm">
          {payment.status === "PENDING" && (
            <>
              <AutoRefresh />
              Paiement de {formatXof(payment.amountXof)} en cours de confirmation…
            </>
          )}
          {payment.status === "SUCCEEDED" && <>Paiement reçu : commande {payment.order.number} à retirer à l&apos;accueil.</>}
          {(payment.status === "FAILED" || payment.status === "EXPIRED") && (
            <>Le paiement n&apos;a pas abouti. Vos articles sont toujours dans le panier.</>
          )}
        </p>
      )}

      {orders.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          Vous n&apos;avez pas encore de commande.
        </div>
      ) : (
        <ul className="flex max-w-3xl flex-col gap-3">
          {orders.map((o) => {
            const open = isOrderOpen(o, now);
            // Une commande non retirée à temps est expirée même avant le passage de la tâche.
            const label = !open && (o.status === "TO_COLLECT" || o.status === "AWAITING_PAYMENT") ? "EXPIRED" : o.status;
            return (
              <li key={o.id} className="rounded-xl border bg-card p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    <span className="font-mono">{o.number}</span> · {formatXof(o.totalXof)}
                  </p>
                  <Badge variant={label === "TO_COLLECT" ? "default" : "outline"}>{ORDER_STATUS_LABELS[label]}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatDateTime(o.createdAt)} · {ORDER_PAYMENT_LABELS[o.paymentMode]}
                  {open && o.paymentMode === "AT_DESK" && ` · à retirer avant le ${formatDateTime(o.expiresAt)}`}
                  {o.status === "CANCELLED" && o.cancelReason && ` · ${o.cancelReason}`}
                </p>
                <ul className="mt-2">
                  {o.lines.map((l) => (
                    <li key={l.productName}>
                      {l.quantity} × {l.productName}
                    </li>
                  ))}
                </ul>
                {open && memberCanCancel(o) && (
                  <div className="mt-3">
                    <CancelMyOrderButton orderId={o.id} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
