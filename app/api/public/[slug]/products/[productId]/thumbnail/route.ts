import * as z from "zod";
import { connection } from "next/server";
import { loadPublicProductThumbnail } from "@/modules/payments/online.service";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; productId: string }> }) {
  await connection();
  const { slug, productId } = await params;
  if (!z.uuid().safeParse(productId).success) return new Response(null, { status: 404 });

  const image = await loadPublicProductThumbnail(slug, productId);
  if (!image) return new Response(null, { status: 404 });
  return new Response(Buffer.from(image.bytes), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": image.mimeType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
