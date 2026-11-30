import { connection } from "next/server";
import { loadPublicLogo } from "@/modules/payments/online.service";

/** Logo public d'une salle active (adresse versionnée par ?v=, d'où le long cache). */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const logo = await loadPublicLogo(slug);
  if (!logo) return new Response(null, { status: 404 });

  return new Response(Buffer.from(logo.data), {
    headers: {
      "Cache-Control": "public, max-age=86400",
      "Content-Type": logo.mimeType,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
