import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { MemberShop, type CartProduct } from "@/components/shop/member-cart";
import { withTenant } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { requireSpace } from "@/lib/session";
import { activeIntegration } from "@/modules/integrations/integrations.service";
import { listCatalogue } from "@/modules/shop/shop.service";

export const metadata: Metadata = { title: "Boutique" };

/** Boutique de la salle dans l'espace adhérent : catalogue, panier, commande. */
export default async function MemberShopPage() {
  const ctx = await requireSpace("member", "SHOP");
  const { tenant, products, onlinePayment } = await withTenant(ctx.tenant.id, ctx.user.id, async (tx) => ({
    onlinePayment: await activeIntegration(tx, ctx.tenant.id, "PAYMENT"),
    tenant: await tx.tenant.findUniqueOrThrow({ where: { id: ctx.tenant.id }, select: { phone: true, email: true } }),
    products: await listCatalogue(tx),
  }));
  // Les miniatures passent par la route publique, fermée pour une salle suspendue.
  const images = ctx.tenant.status === "ACTIVE";
  const cartProducts: CartProduct[] = products.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    priceXof: p.priceXof,
    imageSrc:
      images && p.thumbnail
        ? `/api/public/${ctx.tenant.slug}/products/${p.id}/thumbnail?v=${p.thumbnail.updatedAt.getTime()}`
        : null,
  }));
  const onlinePayments = ctx.features.includes("ONLINE_PAYMENTS") && onlinePayment !== null;

  return (
    <>
      <PageHeader
        title="Boutique"
        description={`Commandez les articles de ${ctx.tenant.name} et retirez-les à l'accueil.`}
      />
      <MemberShop slug={ctx.tenant.slug} products={cartProducts} onlinePayments={onlinePayments} />
      {(tenant.phone || tenant.email) && (
        <p className="mt-6 text-sm text-muted-foreground">
          Une question sur un article ?{" "}
          {tenant.phone && (
            <a href={`tel:${tenant.phone}`} className="font-medium text-foreground hover:underline">
              {formatPhone(tenant.phone)}
            </a>
          )}
          {tenant.phone && tenant.email && " · "}
          {tenant.email && (
            <a href={`mailto:${tenant.email}`} className="font-medium text-foreground hover:underline">
              {tenant.email}
            </a>
          )}
        </p>
      )}
    </>
  );
}
