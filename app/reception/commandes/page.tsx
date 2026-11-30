import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopOrdersView } from "@/components/shop/shop-orders-view";
import { withTenant } from "@/lib/db";
import { can } from "@/lib/rbac/permissions";
import { requireSpace } from "@/lib/session";
import { listShopOrders } from "@/modules/shop/orders.service";

export const metadata: Metadata = { title: "Commandes" };

export default async function ReceptionOrdersPage() {
  const ctx = await requireSpace("reception", "SHOP");
  if (!can(ctx.role, "shop.sell")) redirect("/reception");
  const data = await withTenant(ctx.tenant.id, ctx.user.id, (tx) => listShopOrders(tx));
  return <ShopOrdersView data={data} canCancelPaid={can(ctx.role, "shop.manage")} />;
}
