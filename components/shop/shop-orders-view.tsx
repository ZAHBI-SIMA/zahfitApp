import { PageHeader } from "@/components/shell/page-header";
import { ShopOrderActions } from "@/components/shop/order-actions";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatXof } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { ORDER_PAYMENT_LABELS, ORDER_STATUS_LABELS } from "@/modules/shop/orders.rules";
import type { listShopOrders } from "@/modules/shop/orders.service";

type Data = Awaited<ReturnType<typeof listShopOrders>>;
type Order = Data["open"][number];

function OrderSummary({ order }: { order: Order }) {
  return (
    <>
      <p className="font-medium">
        <span className="font-mono">{order.number}</span> · {order.member.firstName} {order.member.lastName}{" "}
        <span className="font-mono text-xs text-muted-foreground">{order.member.code}</span>
      </p>
      <p className="text-xs text-muted-foreground">
        {formatDateTime(order.createdAt)} · {formatPhone(order.member.phone)}
      </p>
      <ul className="mt-2">
        {order.lines.map((l) => (
          <li key={l.productName}>
            {l.quantity} × {l.productName} — {formatXof(l.lineTotalXof)}
          </li>
        ))}
      </ul>
      <p className="mt-1 font-semibold">{formatXof(order.totalXof)}</p>
    </>
  );
}

/** Commandes des adhérents, pour la réception et l'administration. */
export function ShopOrdersView({ data, canCancelPaid }: { data: Data; canCancelPaid: boolean }) {
  return (
    <>
      <PageHeader title="Commandes" description="Commandes passées par les adhérents, à encaisser et remettre." />

      {data.open.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          Aucune commande à remettre.
        </div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {data.open.map((o) => (
            <li key={o.id} className="rounded-xl border bg-card p-4 text-sm">
              <div className="mb-2">
                <Badge variant={o.paymentMode === "ONLINE" ? "secondary" : "outline"}>
                  {ORDER_PAYMENT_LABELS[o.paymentMode]}
                </Badge>
              </div>
              <OrderSummary order={o} />
              {o.paymentMode === "ONLINE" && !o.saleId && (
                <p role="alert" className="mt-2 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-2">
                  Stock manquant au moment du paiement : complétez le stock puis remettez, ou annulez et remboursez.
                </p>
              )}
              <div className="mt-3 border-t pt-3">
                <ShopOrderActions
                  orderId={o.id}
                  totalXof={o.totalXof}
                  paidOnline={o.paymentMode === "ONLINE"}
                  canCancelPaid={canCancelPaid}
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {data.recent.length > 0 && (
        <section aria-labelledby="historique" className="mt-8">
          <h2 id="historique" className="mb-3 text-sm font-medium">
            Dernières commandes terminées
          </h2>
          <ul className="flex flex-col gap-2">
            {data.recent.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-2 text-sm">
                <span className="font-mono">{o.number}</span>
                <span className="flex-1">
                  {o.member.firstName} {o.member.lastName}
                </span>
                <span>{formatXof(o.totalXof)}</span>
                <Badge variant="outline">{ORDER_STATUS_LABELS[o.status]}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
