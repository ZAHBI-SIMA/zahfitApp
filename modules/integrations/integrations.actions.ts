"use server";

import * as z from "zod";
import { ok, requireActionContext, toFormState } from "@/lib/actions";
import { withTenant } from "@/lib/db";
import type { FormState } from "@/lib/validation";
import { removeIntegration, saveIntegration } from "@/modules/integrations/integrations.service";

/** Clés d'API de la salle : réservées à qui gère la facturation (l'administrateur). */
const kindSchema = z.enum(["PAYMENT", "SMS"]);
const FEATURE = { PAYMENT: "ONLINE_PAYMENTS", SMS: "MESSAGING" } as const;

export async function saveIntegrationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const kind = kindSchema.safeParse(formData.get("kind"));
    if (!kind.success) return { ok: false, message: "Demande invalide." };
    const ctx = await requireActionContext("billing.settings.manage", FEATURE[kind.data]);
    const values: Record<string, string> = {};
    for (const [name, value] of formData) if (typeof value === "string") values[name] = value;
    await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
      saveIntegration(tx, { tenantId: ctx.tenant.id, userId: ctx.user.id }, kind.data, values.provider ?? "", values),
    );
    return ok("Configuration enregistrée.");
  } catch (error) {
    return toFormState(error);
  }
}

/** Retirer reste possible même si le forfait n'inclut plus le module. */
export async function removeIntegrationAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const kind = kindSchema.safeParse(formData.get("kind"));
    if (!kind.success) return { ok: false, message: "Demande invalide." };
    const ctx = await requireActionContext("billing.settings.manage");
    await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
      removeIntegration(tx, { tenantId: ctx.tenant.id, userId: ctx.user.id }, kind.data),
    );
    return ok("Clés supprimées : le service est désactivé.");
  } catch (error) {
    return toFormState(error);
  }
}
