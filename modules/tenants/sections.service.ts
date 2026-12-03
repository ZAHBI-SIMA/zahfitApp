import { audit } from "@/lib/audit";
import type { Tx } from "@/lib/db";
import { BusinessError } from "@/lib/errors";
import {
  IMAGE_LIMIT,
  KINDS,
  MAX_SECTIONS,
  parseEntries,
  type SectionInput,
  type SectionKind,
} from "@/modules/tenants/sections.schema";

/** Sections libres de la page publique. Contexte SALLE requis (withTenant). */

type Actor = { tenantId: string; userId: string };
export type SectionImageUpload = { bytes: Uint8Array; mimeType: "image/jpeg" | "image/png" | "image/webp" };

const ORDER = [{ position: "asc" as const }, { createdAt: "asc" as const }];
/** Jamais les octets des photos : elles sont servies par leur propre route. */
const withImageIds = { images: { select: { id: true }, orderBy: { id: "asc" as const } } };

export const listSections = (tx: Tx) => tx.publicSection.findMany({ orderBy: ORDER, include: withImageIds });

export const listVisibleSections = (tx: Tx) =>
  tx.publicSection.findMany({ where: { isVisible: true }, orderBy: ORDER, include: withImageIds });

export type PublicSectionView = Awaited<ReturnType<typeof listSections>>[number];

async function findSection(tx: Tx, sectionId: string) {
  const section = await tx.publicSection.findUnique({ where: { id: sectionId } });
  if (!section) throw new BusinessError("Section introuvable.");
  return section;
}

function log(tx: Tx, actor: Actor, action: "save" | "delete", sectionId: string, after: Record<string, string | boolean>) {
  return audit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: `tenant.section.${action}`,
    entityType: "public_section",
    entityId: sectionId,
    after,
  });
}

/** Nouvelle section en BROUILLON : rien n'apparaît tant qu'elle n'est pas rendue visible. */
export async function createSection(tx: Tx, actor: Actor, kind: SectionKind) {
  if ((await tx.publicSection.count()) >= MAX_SECTIONS) {
    throw new BusinessError(`${MAX_SECTIONS} sections maximum : supprimez-en une avant d'en ajouter.`);
  }
  const last = await tx.publicSection.aggregate({ _max: { position: true } });
  const section = await tx.publicSection.create({
    data: {
      tenantId: actor.tenantId,
      kind,
      title: KINDS[kind].defaultTitle,
      position: (last._max.position ?? 0) + 1,
      isVisible: false,
    },
  });
  await log(tx, actor, "save", section.id, { kind, created: true });
  return section;
}

export async function updateSection(tx: Tx, actor: Actor, sectionId: string, input: SectionInput) {
  const section = await findSection(tx, sectionId);
  const { entries, ...fields } = input;
  const parsed = parseEntries(section.kind, entries);
  if ("error" in parsed) throw new BusinessError(parsed.error, "entries");
  await tx.publicSection.update({ where: { id: sectionId }, data: { ...fields, items: parsed.entries } });
  await log(tx, actor, "save", sectionId, { title: input.title, visible: input.isVisible });
}

/** Échange la section avec sa voisine du MÊME emplacement ; sans voisine, rien ne change. */
export async function moveSection(tx: Tx, actor: Actor, sectionId: string, direction: "up" | "down") {
  const section = await findSection(tx, sectionId);
  const siblings = await tx.publicSection.findMany({
    where: { placement: section.placement },
    orderBy: ORDER,
    select: { id: true },
  });
  const from = siblings.findIndex((s) => s.id === sectionId);
  const to = from + (direction === "up" ? -1 : 1);
  if (to < 0 || to >= siblings.length) return;
  [siblings[from], siblings[to]] = [siblings[to], siblings[from]];
  // Renumérotation complète de l'emplacement : aucune position en double ne subsiste.
  for (const [index, sibling] of siblings.entries()) {
    await tx.publicSection.update({ where: { id: sibling.id }, data: { position: index + 1 } });
  }
  await log(tx, actor, "save", sectionId, { moved: direction });
}

export async function deleteSection(tx: Tx, actor: Actor, sectionId: string) {
  const section = await findSection(tx, sectionId);
  await tx.publicSection.delete({ where: { id: sectionId } });
  await log(tx, actor, "delete", sectionId, { title: section.title });
}

/** Une seule photo : la nouvelle remplace l'ancienne. Galerie : ajout jusqu'à la limite. */
export async function addSectionImage(tx: Tx, actor: Actor, sectionId: string, image: SectionImageUpload) {
  const section = await findSection(tx, sectionId);
  const limit = IMAGE_LIMIT[section.kind];
  if (limit === 0) throw new BusinessError("Ce type de section n'accepte pas de photo.", "image");
  if (limit === 1) {
    await tx.publicSectionImage.deleteMany({ where: { sectionId } });
  } else if ((await tx.publicSectionImage.count({ where: { sectionId } })) >= limit) {
    throw new BusinessError(`${limit} photos maximum.`, "image");
  }
  await tx.publicSectionImage.create({
    data: { tenantId: actor.tenantId, sectionId, mimeType: image.mimeType, data: new Uint8Array(image.bytes) },
  });
  await log(tx, actor, "save", sectionId, { image: image.mimeType });
}

export async function removeSectionImage(tx: Tx, actor: Actor, imageId: string) {
  const image = await tx.publicSectionImage.findUnique({ where: { id: imageId }, select: { sectionId: true } });
  if (!image) throw new BusinessError("Photo introuvable.");
  await tx.publicSectionImage.delete({ where: { id: imageId } });
  await log(tx, actor, "save", image.sectionId, { imageRemoved: true });
}
