import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatXof } from "@/lib/format";
import { loadPublicShop } from "@/modules/payments/online.service";

export const metadata: Metadata = { title: "Boutique" };

export default function PublicShopPage({ params }: PageProps<"/s/[slug]/boutique">) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Chargement…</p>}>
      <PublicShop params={params} />
    </Suspense>
  );
}

async function PublicShop({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const data = await loadPublicShop(slug);
  if (!data) notFound();

  return (
    <main className="flex flex-1 flex-col">
      <header className="border-b bg-background px-6 py-5 sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div>
            <Link href={`/s/${data.tenant.slug}`} className="text-sm text-muted-foreground hover:text-foreground">
              ← Retour à la page de {data.tenant.name}
            </Link>
            <h1 className="mt-2 text-2xl font-semibold">Boutique de {data.tenant.name}</h1>
          </div>
          <p className="text-sm text-muted-foreground">Catalogue des articles proposés par la salle</p>
        </div>
      </header>

      <section className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 sm:px-10" aria-label="Catalogue">
        {data.products.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            Aucun article n&apos;est actuellement disponible.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.products.map((product) => (
              <li key={product.id} className="rounded-xl border bg-card p-5">
                  {product.thumbnail ? (
                    <Image
                      src={`/api/public/${data.tenant.slug}/products/${product.id}/thumbnail?v=${product.thumbnail.updatedAt.getTime()}`}
                      alt={`Miniature de ${product.name}`}
                      width={640}
                      height={360}
                      className="mb-4 aspect-video w-full rounded-lg object-cover"
                      unoptimized
                    />
                  ) : (
                    <div
                      role="img"
                      aria-label={`Aucune miniature disponible pour ${product.name}`}
                      className="mb-4 flex aspect-video items-center justify-center rounded-lg bg-muted text-sm text-muted-foreground"
                    >
                      Aucune image
                    </div>
                  )}
                <p className="text-xs text-muted-foreground">{product.category ?? "Article de la salle"}</p>
                <h2 className="mt-2 font-medium">{product.name}</h2>
                <p className="mt-3 text-xl font-semibold">{formatXof(product.priceXof)}</p>
              </li>
            ))}
          </ul>
        )}
        <aside className="mt-8 rounded-xl bg-muted/50 p-5 text-sm">
          <p className="font-medium">Pour toute demande concernant un article, contactez la salle.</p>
          <div className="mt-2 flex flex-wrap gap-4 text-primary">
            {data.tenant.phone && (
              <a href={`tel:${data.tenant.phone}`} className="hover:underline">
                {data.tenant.phone}
              </a>
            )}
            {data.tenant.email && (
              <a href={`mailto:${data.tenant.email}`} className="hover:underline">
                {data.tenant.email}
              </a>
            )}
          </div>
        </aside>
      </section>
    </main>
  );
}
