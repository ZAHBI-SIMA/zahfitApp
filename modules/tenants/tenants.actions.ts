"use server";

import { redirect } from "next/navigation";
import { ok, requireActionContext, requirePlatformActionUser, toFormState } from "@/lib/actions";
import { withPlatform, withTenant } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { findOrCreateUser, sendActivationLinkIfNeeded } from "@/lib/invite";
import { parseForm, type FormState } from "@/lib/validation";
import { MAX_ATTACHMENT_BYTES, sniffMimeType } from "@/modules/expenses/expenses.service";
import {
  parseOpeningHours,
  tenantCreateSchema,
  tenantSettingsSchema,
  tenantUpdateSchema,
} from "@/modules/tenants/tenants.schema";
import {
  createTenant,
  setTenantSuspended,
  updateTenant,
  updateTenantBranding,
  updateTenantSettings,
  type LogoUpload,
} from "@/modules/tenants/tenants.service";
import { MAX_LOGO_BYTES, brandingSchema } from "@/modules/tenants/branding";

export async function createTenantAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let tenantId: string;
  try {
    const actor = await requirePlatformActionUser();
    const parsed = parseForm(tenantCreateSchema, formData);
    if (parsed.state) return parsed.state;

    const admin = await findOrCreateUser(parsed.data.adminEmail, parsed.data.adminName);
    const tenant = await withPlatform(actor.id, (tx) => createTenant(tx, actor.id, parsed.data, admin.id));
    // Envoi APRÈS la transaction : pas d'e-mail pour une salle qui n'existe pas.
    await sendActivationLinkIfNeeded(admin.id, parsed.data.adminEmail);
    tenantId = tenant.id;
  } catch (error) {
    return toFormState(error);
  }
  redirect(`/super-admin/salles/${tenantId}?cree=1`);
}

export async function updateTenantAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requirePlatformActionUser();
    const parsed = parseForm(tenantUpdateSchema, formData);
    if (parsed.state) return parsed.state;
    await withPlatform(actor.id, (tx) => updateTenant(tx, actor.id, String(formData.get("id")), parsed.data));
    return ok("Salle enregistrée.");
  } catch (error) {
    return toFormState(error);
  }
}

export async function setTenantSuspendedAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await requirePlatformActionUser();
    const suspended = formData.get("suspended") === "true";
    const reason = String(formData.get("reason") ?? "").trim() || null;
    await withPlatform(actor.id, (tx) =>
      setTenantSuspended(tx, actor.id, String(formData.get("id")), suspended, reason),
    );
    return ok(suspended ? "Salle suspendue." : "Salle réactivée.");
  } catch (error) {
    return toFormState(error);
  }
}

/** Charte graphique et logo : formulaire séparé (envoi de fichier sous la limite des Server Actions). */
export async function updateTenantBrandingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const ctx = await requireActionContext("tenant.settings.manage");
    const actor = { tenantId: ctx.tenant.id, userId: ctx.user.id };

    // « Revenir aux couleurs ZAHFIT » : les couleurs du formulaire sont ignorées.
    let colors: { primaryColor: string; accentColor: string } | null = null;
    if (formData.get("intent") !== "reset") {
      const parsed = parseForm(brandingSchema, formData);
      if (parsed.state) return parsed.state;
      colors = parsed.data;
    }

    let logo: LogoUpload | null | undefined;
    const file = formData.get("logo");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_LOGO_BYTES) throw new BusinessError("Logo trop volumineux : 1 Mo maximum.", "logo");
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mimeType = sniffMimeType(bytes);
      if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
        throw new BusinessError("Formats acceptés : PNG, JPEG ou WebP.", "logo");
      }
      logo = { bytes, mimeType };
    }
    if (formData.get("removeLogo") === "on") {
      if (logo) throw new BusinessError("Envoyez un logo ou cochez son retrait, pas les deux.", "logo");
      logo = null;
    }

    await withTenant(actor.tenantId, actor.userId, (tx) => updateTenantBranding(tx, actor, colors, logo));
    return ok(colors ? "Charte graphique enregistrée." : "Couleurs ZAHFIT rétablies.");
  } catch (error) {
    return toFormState(error);
  }
}

export async function updateTenantSettingsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const ctx = await requireActionContext("tenant.settings.manage");
    const parsed = parseForm(tenantSettingsSchema, formData);
    const hours = parseOpeningHours(formData);
    if (parsed.state || Object.keys(hours.errors).length > 0) {
      return {
        ok: false,
        message: "Certains champs sont à corriger.",
        errors: { ...(parsed.state?.errors ?? {}), ...hours.errors },
      };
    }
    const file = formData.get("heroImage");
    let heroImage: { bytes: Uint8Array; mimeType: "image/jpeg" | "image/png" | "image/webp" } | null | undefined;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        throw new BusinessError("Image trop volumineuse : 5 Mo maximum.", "heroImage");
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mimeType = sniffMimeType(bytes);
      if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
        throw new BusinessError("Formats acceptés : JPEG, PNG ou WebP.", "heroImage");
      }
      heroImage = { bytes, mimeType };
    } else {
      heroImage = undefined;
    }
    if (formData.get("removeHeroImage") === "on") {
      if (heroImage) throw new BusinessError("Envoyez une image ou cochez son retrait, pas les deux.", "heroImage");
      heroImage = null;
    }
    await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
      updateTenantSettings(tx, { tenantId: ctx.tenant.id, userId: ctx.user.id }, parsed.data, hours.hours, heroImage),
    );
    return ok("Paramètres enregistrés.");
  } catch (error) {
    return toFormState(error);
  }
}
