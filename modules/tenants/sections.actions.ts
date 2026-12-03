"use server";

import * as z from "zod";
import { ok, requireActionContext, toFormState } from "@/lib/actions";
import { withTenant, type Tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import { parseForm, type FormState } from "@/lib/validation";
import { sniffMimeType } from "@/modules/expenses/expenses.service";
import { MAX_SECTION_IMAGE_BYTES, newSectionSchema, sectionSchema } from "@/modules/tenants/sections.schema";
import {
  addSectionImage,
  createSection,
  deleteSection,
  moveSection,
  removeSectionImage,
  updateSection,
} from "@/modules/tenants/sections.service";

type Actor = { tenantId: string; userId: string };

/** Identifiant venu du formulaire : refusé s'il n'est pas un UUID. */
function idFrom(formData: FormData, name: string): string {
  const id = z.uuid().safeParse(formData.get(name));
  if (!id.success) throw new BusinessError("Demande invalide.");
  return id.data;
}

/** Même droit que le reste de la page publique : « tenant.settings.manage ». */
async function run(change: (tx: Tx, actor: Actor) => Promise<unknown>, message: string): Promise<FormState> {
  const ctx = await requireActionContext("tenant.settings.manage");
  const actor = { tenantId: ctx.tenant.id, userId: ctx.user.id };
  await withTenant(actor.tenantId, actor.userId, (tx) => change(tx, actor));
  return ok(message);
}

export async function createSectionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const parsed = parseForm(newSectionSchema, formData);
    if (parsed.state) return parsed.state;
    return await run(
      (tx, actor) => createSection(tx, actor, parsed.data.kind),
      "Section ajoutée en brouillon : complétez-la, puis cochez « Visible ».",
    );
  } catch (error) {
    return toFormState(error);
  }
}

export async function updateSectionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const parsed = parseForm(sectionSchema, formData);
    if (parsed.state) return parsed.state;
    const id = idFrom(formData, "sectionId");
    return await run(
      (tx, actor) => updateSection(tx, actor, id, parsed.data),
      parsed.data.isVisible ? "Section publiée." : "Section enregistrée (masquée).",
    );
  } catch (error) {
    return toFormState(error);
  }
}

/** Déplacement (« up » / « down ») ou suppression, selon le bouton utilisé. */
export async function arrangeSectionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const id = idFrom(formData, "sectionId");
    const intent = formData.get("intent");
    if (intent === "delete") return await run((tx, actor) => deleteSection(tx, actor, id), "Section supprimée.");
    if (intent !== "up" && intent !== "down") return { ok: false, message: "Demande invalide." };
    return await run((tx, actor) => moveSection(tx, actor, id, intent), "Ordre mis à jour.");
  } catch (error) {
    return toFormState(error);
  }
}

export async function addSectionImageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const id = idFrom(formData, "sectionId");
    const file = formData.get("image");
    if (!(file instanceof File) || file.size === 0) throw new BusinessError("Choisissez une photo.", "image");
    if (file.size > MAX_SECTION_IMAGE_BYTES) throw new BusinessError("Photo trop volumineuse : 2 Mo maximum.", "image");
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Type réel lu dans le fichier, jamais celui annoncé par le navigateur.
    const mimeType = sniffMimeType(bytes);
    if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
      throw new BusinessError("Formats acceptés : JPEG, PNG ou WebP.", "image");
    }
    return await run((tx, actor) => addSectionImage(tx, actor, id, { bytes, mimeType }), "Photo enregistrée.");
  } catch (error) {
    return toFormState(error);
  }
}

export async function removeSectionImageAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const id = idFrom(formData, "imageId");
    return await run((tx, actor) => removeSectionImage(tx, actor, id), "Photo supprimée.");
  } catch (error) {
    return toFormState(error);
  }
}
