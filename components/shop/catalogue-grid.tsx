import Image from "next/image";
import { formatXof } from "@/lib/format";
import type { CatalogueProduct } from "@/modules/shop/shop.service";

/**
 * Catalogue de la boutique, identique sur la page publique et dans l'espace
 * adhérent. `thumbnails` : false si les miniatures publiques sont
 * indisponibles (salle suspendue).
 */
export function CatalogueGrid({
  slug,
  products,
  thumbnails = true,
}: {
  slug: string;
  products: CatalogueProduct[];
  thumbnails?: boolean;
}) {
  if (products.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        Aucun article n&apos;est actuellement disponible.
      </p>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((product) => (
        <li key={product.id} className="rounded-xl border bg-card p-5">
          {thumbnails && product.thumbnail ? (
            <Image
              src={`/api/public/${slug}/products/${product.id}/thumbnail?v=${product.thumbnail.updatedAt.getTime()}`}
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
  );
}
