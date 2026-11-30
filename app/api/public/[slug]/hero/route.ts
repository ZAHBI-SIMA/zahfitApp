import { connection } from "next/server";
import { loadPublicHeroImage } from "@/modules/payments/online.service";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const image = await loadPublicHeroImage(slug);
  if (!image) return new Response(null, { status: 404 });

  return new Response(Buffer.from(image.bytes), {
    headers: {
      "Cache-Control": "public, max-age=86400",
      "Content-Type": image.mimeType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
