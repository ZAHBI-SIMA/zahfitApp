import { connection } from "next/server";
import { Suspense } from "react";
import { TenantThemeStyle } from "@/components/tenants/tenant-brand";
import { loadPublicBranding } from "@/modules/payments/online.service";

/**
 * Toutes les pages publiques d'une salle (vitrine, boutique, inscription,
 * renouvellement, paiement) portent sa charte graphique.
 */
export default function PublicTenantLayout({ children, params }: LayoutProps<"/s/[slug]">) {
  return (
    <div className="tenant-theme flex flex-1 flex-col">
      <Suspense fallback={null}>
        <PublicTheme params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function PublicTheme({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const brand = await loadPublicBranding(slug);
  if (!brand) return null;
  return <TenantThemeStyle colors={{ primary: brand.brandPrimaryColor, accent: brand.brandAccentColor }} />;
}
