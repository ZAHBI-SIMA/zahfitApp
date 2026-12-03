import * as z from "zod";
import { connection } from "next/server";
import { withTenant } from "@/lib/db";
import { can } from "@/lib/rbac/permissions";
import { requireSpace } from "@/lib/session";

/** Aperçu d'une photo de section, y compris d'un brouillon : réservé à qui gère la page. */
export async function GET(_request: Request, { params }: { params: Promise<{ imageId: string }> }) {
  await connection();
  const { imageId } = await params;
  if (!z.uuid().safeParse(imageId).success) return new Response(null, { status: 404 });

  const ctx = await requireSpace("admin");
  if (!can(ctx.role, "tenant.settings.manage")) return new Response(null, { status: 404 });
  const image = await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
    tx.publicSectionImage.findUnique({ where: { id: imageId }, select: { data: true, mimeType: true } }),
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
