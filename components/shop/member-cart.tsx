"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { FormMessage } from "@/components/forms/form-feedback";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { formatXof } from "@/lib/format";
import { checkoutCartAction } from "@/modules/shop/orders.actions";
import { ORDER_RULES } from "@/modules/shop/orders.rules";

export type CartProduct = {
  id: string;
  name: string;
  category: string | null;
  priceXof: number;
  imageSrc: string | null;
};

type Cart = Record<string, number>;

const cartKey = (slug: string) => `zahfit:panier:${slug}`;

/** Panier mémorisé dans ce navigateur (simple confort : le serveur revérifie tout). */
function readCart(key: string): Cart {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? "{}");
    if (!value || typeof value !== "object") return {};
    return Object.fromEntries(
      Object.entries(value).filter(([, q]) => Number.isInteger(q) && (q as number) > 0),
    ) as Cart;
  } catch {
    return {};
  }
}

function writeCart(key: string, cart: Cart) {
  try {
    window.localStorage.setItem(key, JSON.stringify(cart));
  } catch {
    // stockage indisponible (navigation privée) : le panier vaut pour la page
  }
}

/** Boutique de l'adhérent : catalogue, panier et commande. */
export function MemberShop({
  slug,
  products,
  onlinePayments,
}: {
  slug: string;
  products: CartProduct[];
  onlinePayments: boolean;
}) {
  const key = cartKey(slug);
  const [cart, setCart] = useState<Cart>({});
  const [loaded, setLoaded] = useState(false);
  const { state, pending, onSubmit } = useFormAction(checkoutCartAction);

  // Lecture après le premier rendu : le serveur ne connaît pas le panier du navigateur.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setCart(readCart(key));
      setLoaded(true);
    }, 0);
    return () => window.clearTimeout(id);
  }, [key]);

  const update = (productId: string, quantity: number) => {
    setCart((current) => {
      const next = { ...current };
      if (quantity <= 0) delete next[productId];
      else next[productId] = Math.min(quantity, ORDER_RULES.maxQuantityPerLine);
      writeCart(key, next);
      return next;
    });
  };

  // Un article retiré de la vente disparaît du panier affiché et de la commande.
  const lines = products.filter((p) => cart[p.id]).map((p) => ({ ...p, quantity: cart[p.id] }));
  const total = lines.reduce((sum, l) => sum + l.priceXof * l.quantity, 0);
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);

  if (products.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        Aucun article n&apos;est actuellement disponible.
      </p>
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <ul className="grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
        {products.map((p) => (
          <li key={p.id} className="flex flex-col rounded-xl border bg-card p-5">
            {p.imageSrc ? (
              <Image
                src={p.imageSrc}
                alt={`Miniature de ${p.name}`}
                width={640}
                height={360}
                className="mb-4 aspect-video w-full rounded-lg object-cover"
                unoptimized
              />
            ) : (
              <div
                role="img"
                aria-label={`Aucune miniature disponible pour ${p.name}`}
                className="mb-4 flex aspect-video items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground"
              >
                Aucune image
              </div>
            )}
            <p className="text-xs text-muted-foreground">{p.category ?? "Article de la salle"}</p>
            <h2 className="mt-2 font-medium">{p.name}</h2>
            <p className="mt-2 mb-4 text-xl font-semibold">{formatXof(p.priceXof)}</p>
            <Button
              type="button"
              className="mt-auto bg-brand text-brand-foreground hover:bg-brand/90"
              disabled={!loaded || (cart[p.id] ?? 0) >= ORDER_RULES.maxQuantityPerLine}
              onClick={() => update(p.id, (cart[p.id] ?? 0) + 1)}
              aria-label={`Ajouter ${p.name} au panier`}
            >
              <Plus className="size-4" aria-hidden />
              Ajouter au panier{cart[p.id] ? ` (${cart[p.id]})` : ""}
            </Button>
          </li>
        ))}
      </ul>

      <aside aria-labelledby="panier" className="h-fit rounded-xl border bg-card p-5 xl:sticky xl:top-20">
        <h2 id="panier" className="mb-3 flex items-center gap-2 font-medium">
          <ShoppingCart className="size-4" aria-hidden />
          Mon panier {count > 0 && <span className="text-sm text-muted-foreground">({count} article(s))</span>}
        </h2>
        <FormMessage state={state} />
        {lines.length === 0 ? (
          <p className="text-sm text-muted-foreground">Votre panier est vide.</p>
        ) : (
          <>
            <ul className="divide-y text-sm">
              {lines.map((l) => (
                <li key={l.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{l.name}</p>
                    <p className="text-xs text-muted-foreground">{formatXof(l.priceXof * l.quantity)}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => update(l.id, l.quantity - 1)}
                    aria-label={`Retirer un ${l.name}`}
                  >
                    <Minus className="size-3" aria-hidden />
                  </Button>
                  <span className="w-6 text-center tabular-nums">{l.quantity}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={l.quantity >= ORDER_RULES.maxQuantityPerLine}
                    onClick={() => update(l.id, l.quantity + 1)}
                    aria-label={`Ajouter un ${l.name}`}
                  >
                    <Plus className="size-3" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => update(l.id, 0)}
                    aria-label={`Supprimer ${l.name} du panier`}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex justify-between border-t pt-3 font-semibold">
              <span>Total</span>
              <span>{formatXof(total)}</span>
            </p>
            <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-2">
              <input
                type="hidden"
                name="lines"
                value={JSON.stringify(lines.map((l) => ({ productId: l.id, quantity: l.quantity })))}
              />
              {onlinePayments && (
                <Button
                  type="submit"
                  name="mode"
                  value="ONLINE"
                  disabled={pending}
                  className="bg-brand text-brand-foreground hover:bg-brand/90"
                >
                  {pending ? "Un instant…" : "Payer en ligne (Mobile Money)"}
                </Button>
              )}
              <Button type="submit" name="mode" value="AT_DESK" variant="outline" disabled={pending}>
                {pending ? "Un instant…" : "Commander et payer à l'accueil"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Retrait à l&apos;accueil. Une commande à payer sur place est gardée {ORDER_RULES.pickupDays} jours.
              </p>
            </form>
          </>
        )}
        <Link href="/member/boutique/commandes" className="mt-4 inline-block text-sm text-primary hover:underline">
          Mes commandes →
        </Link>
      </aside>
    </div>
  );
}

/** Vide le panier une fois la commande enregistrée (page « Mes commandes »). */
export function ClearCart({ slug }: { slug: string }) {
  useEffect(() => writeCart(cartKey(slug), {}), [slug]);
  return null;
}
