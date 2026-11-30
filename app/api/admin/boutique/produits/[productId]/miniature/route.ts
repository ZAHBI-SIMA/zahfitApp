import * as z from "zod";
import { connection } from "next/server";
import { can } from "@/lib/rbac/permissions";
import { withTenant } from "@/lib/db";
import { requireSpace } from "@/lib/session";

export async function GET(_request: Request, { params }: { params: Promise<{ productId: string }> }) {
  await connection();
  const { productId } = await params;
  if (!z.uuid().safeParse(productId).success) return new Response(null, { status: 404 });

  const ctx = await requireSpace("admin", "SHOP");
  if (!can(ctx.role, "shop.manage")) return new Response(null, { status: 404 });
  const image = await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
    tx.productThumbnail.findUnique({
      where: { productId },
      select: { data: true, mimeType: true },
    }),
  );
  if (!image) return new Response(null, { status: 404 });

  return new Response(Buffer.from(image.data), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": image.mimeType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
