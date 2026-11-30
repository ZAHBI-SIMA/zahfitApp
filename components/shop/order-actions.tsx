"use client";

import { FormMessage, NativeSelect } from "@/components/forms/form-feedback";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatXof } from "@/lib/format";
import { cancelMyOrderAction, cancelOrderAction, collectOrderAction } from "@/modules/shop/orders.actions";

export function CancelMyOrderButton({ orderId }: { orderId: string }) {
  const { state, pending, onSubmit } = useFormAction(cancelMyOrderAction);
  return (
    <form
      onSubmit={(event) => {
        if (!confirm("Annuler cette commande ?")) {
          event.preventDefault();
          return;
        }
        onSubmit(event);
      }}
      className="flex flex-col gap-2"
    >
      <FormMessage state={state} />
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          Annuler la commande
        </Button>
      </div>
    </form>
  );
}

/** Au comptoir : encaisser (si à payer sur place) et remettre, ou annuler avec motif. */
export function ShopOrderActions({
  orderId,
  totalXof,
  paidOnline,
  canCancelPaid,
}: {
  orderId: string;
  totalXof: number;
  paidOnline: boolean;
  canCancelPaid: boolean;
}) {
  const collect = useFormAction(collectOrderAction);
  const cancel = useFormAction(cancelOrderAction);
  return (
    <div className="flex flex-col gap-3">
      <FormMessage state={collect.state} />
      <FormMessage state={cancel.state} />
      <form onSubmit={collect.onSubmit} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="orderId" value={orderId} />
        {!paidOnline && (
          <NativeSelect name="method" defaultValue="CASH" aria-label="Moyen de paiement" className="w-40">
            <option value="CASH">Espèces</option>
            <option value="MOBILE_MONEY">Mobile Money</option>
            <option value="CARD">Carte</option>
          </NativeSelect>
        )}
        <Button type="submit" size="sm" disabled={collect.pending} className="bg-brand text-brand-foreground hover:bg-brand/90">
          {paidOnline ? "Remettre la commande" : `Encaisser ${formatXof(totalXof)} et remettre`}
        </Button>
      </form>
      {(!paidOnline || canCancelPaid) && (
        <form onSubmit={cancel.onSubmit} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="orderId" value={orderId} />
          <Input name="reason" placeholder="Motif d'annulation" aria-label="Motif d'annulation" className="max-w-56" />
          <Button type="submit" variant="outline" size="sm" disabled={cancel.pending}>
            Annuler
          </Button>
        </form>
      )}
    </div>
  );
}
