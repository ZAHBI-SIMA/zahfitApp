import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CatalogueGrid } from "@/components/shop/catalogue-grid";
import { TenantLogoImage, logoUrl } from "@/components/tenants/tenant-brand";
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
            <h1 className="mt-2 flex items-center gap-3 text-2xl font-semibold">
              {data.tenant.logo && (
                <TenantLogoImage src={logoUrl(data.tenant.slug, data.tenant.logo.updatedAt)} name={data.tenant.name} />
              )}
              Boutique de {data.tenant.name}
            </h1>
          </div>
          <p className="text-sm text-muted-foreground">Catalogue des articles proposés par la salle</p>
        </div>
      </header>

      <section className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 sm:px-10" aria-label="Catalogue">
        <CatalogueGrid slug={data.tenant.slug} products={data.products} />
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
