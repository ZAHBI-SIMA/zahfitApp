import Image from "next/image";
import { cn } from "@/lib/utils";
import { themeCss, type BrandColors } from "@/modules/tenants/branding";

/** Feuille de style de la salle, appliquée aux éléments `.tenant-theme`. */
export function TenantThemeStyle({ colors }: { colors: BrandColors }) {
  const css = themeCss(colors);
  // Valeurs #rrggbb vérifiées par themeCss : rien d'autre n'entre dans la feuille.
  return css ? <style>{css}</style> : null;
}

/** Adresse du logo ; `version` change à chaque nouveau logo (cache du navigateur). */
export const logoUrl = (slug: string, version: Date) => `/api/public/${slug}/logo?v=${version.getTime()}`;

/** Logo sur fond blanc : lisible quelle que soit la couleur du menu ou du thème. */
export function TenantLogoImage({ src, name, className }: { src: string; name: string; className?: string }) {
  return (
    <Image
      src={src}
      alt={`Logo de ${name}`}
      width={160}
      height={48}
      unoptimized
      className={cn("h-10 w-auto max-w-40 rounded-md bg-white object-contain p-1", className)}
    />
  );
}
