import * as z from "zod";
import { connection } from "next/server";
import { loadPublicSectionImage } from "@/modules/payments/online.service";

/** Photo d'une section VISIBLE d'une salle active ; les brouillons restent privés. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; imageId: string }> }) {
  await connection();
  const { slug, imageId } = await params;
  if (!z.uuid().safeParse(imageId).success) return new Response(null, { status: 404 });

  const image = await loadPublicSectionImage(slug, imageId);
  if (!image) return new Response(null, { status: 404 });
  return new Response(Buffer.from(image.data), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": image.mimeType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
