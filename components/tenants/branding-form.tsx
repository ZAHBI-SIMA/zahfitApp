"use client";

import { useState } from "react";
import { Checkbox, Field, FormMessage } from "@/components/forms/form-feedback";
import { useFormAction } from "@/components/forms/use-form-action";
import { TenantLogoImage } from "@/components/tenants/tenant-brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateTenantBrandingAction } from "@/modules/tenants/tenants.actions";
import { DEFAULT_COLORS, textOn } from "@/modules/tenants/branding";

/** Charte graphique et logo de la salle, avec aperçu immédiat des couleurs. */
export function BrandingForm({
  tenantName,
  colors,
  logoSrc,
}: {
  tenantName: string;
  colors: { primary: string | null; accent: string | null };
  logoSrc: string | null;
}) {
  const { state, pending, onSubmit } = useFormAction(updateTenantBrandingAction);
  const [primary, setPrimary] = useState<string>(colors.primary ?? DEFAULT_COLORS.primary);
  const [accent, setAccent] = useState<string>(colors.accent ?? DEFAULT_COLORS.accent);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" encType="multipart/form-data">
      <FormMessage state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="primaryColor" label="Couleur principale" state={state} hint="Menu, titres et boutons principaux.">
          <Input
            id="primaryColor"
            name="primaryColor"
            type="color"
            value={primary}
            onChange={(e) => setPrimary(e.currentTarget.value)}
            className="h-10 w-24 p-1"
          />
        </Field>
        <Field name="accentColor" label="Couleur d'accent" state={state} hint="Boutons d'action et éléments mis en avant.">
          <Input
            id="accentColor"
            name="accentColor"
            type="color"
            value={accent}
            onChange={(e) => setAccent(e.currentTarget.value)}
            className="h-10 w-24 p-1"
          />
        </Field>
      </div>

      <div aria-label="Aperçu de la charte" className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
        <span className="rounded-md px-3 py-2 font-medium" style={{ background: primary, color: textOn(primary) }}>
          {tenantName}
        </span>
        <span className="rounded-lg px-3 py-2 font-medium" style={{ background: accent, color: textOn(accent) }}>
          S&apos;inscrire en ligne
        </span>
        <span className="text-xs text-muted-foreground">Aperçu : la couleur du texte s&apos;adapte pour rester lisible.</span>
      </div>

      <Field name="logo" label="Logo" state={state} hint="PNG, JPEG ou WebP, 1 Mo maximum. Un logo horizontal rend mieux.">
        <Input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" />
      </Field>
      {logoSrc && (
        <div className="flex flex-wrap items-center gap-4">
          <TenantLogoImage src={logoSrc} name={tenantName} className="h-14 border" />
          <Checkbox name="removeLogo" label="Supprimer le logo actuel" />
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer la charte"}
        </Button>
        {(colors.primary || colors.accent) && (
          <Button
            type="submit"
            name="intent"
            value="reset"
            variant="outline"
            disabled={pending}
            onClick={() => {
              setPrimary(DEFAULT_COLORS.primary);
              setAccent(DEFAULT_COLORS.accent);
            }}
          >
            Revenir aux couleurs ZAHFIT
          </Button>
        )}
      </div>
    </form>
  );
}
