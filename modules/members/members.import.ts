import * as z from "zod";
import { audit } from "@/lib/audit";
import { normalizeHeader, parseCsv } from "@/lib/csv";
import type { Tx } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { reserveMemberCodes, type Actor } from "@/modules/members/members.service";

export const IMPORT_MAX_ROWS = 2000;
export const IMPORT_MAX_BYTES = 2_000_000;

/** Cellule lue d'un fichier : texte (CSV) ou valeur typée (Excel). */
export type Cell = string | number | boolean | Date | null | undefined;

function cellText(value: Cell): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim();
}

/**
 * Excel enregistre souvent un numéro comme un NOMBRE et perd le zéro initial
 * (« 0701020304 » → 701020304) ; un numéro avec indicatif perd son « + ».
 * Réparé uniquement pour une cellule réellement numérique.
 */
function phoneText(value: Cell): string {
  const text = cellText(value);
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return text;
  if (text.length === 9) return `0${text}`;
  if (text.length === 13 && text.startsWith("225")) return `+${text}`;
  return text;
}

type Field = "firstName" | "lastName" | "phone" | "email";

/** En-têtes acceptés (après normalisation : minuscules, sans accents ni espaces). */
const HEADER_ALIASES: Record<string, Field> = {
  nom: "lastName",
  nomdefamille: "lastName",
  lastname: "lastName",
  prenom: "firstName",
  prenoms: "firstName",
  firstname: "firstName",
  telephone: "phone",
  tel: "phone",
  phone: "phone",
  mobile: "phone",
  contact: "phone",
  numero: "phone",
  email: "email",
  mail: "email",
  courriel: "email",
};

const REQUIRED: Field[] = ["lastName", "firstName", "phone"];

const FIELD_LABELS: Record<Field, string> = {
  lastName: "nom",
  firstName: "prénom",
  phone: "téléphone",
  email: "e-mail",
};

export type ImportRow = {
  line: number;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  status: "ok" | "duplicate" | "error";
  message?: string;
};

export type ImportAnalysis = {
  rows: ImportRow[];
  missingColumns: string[];
  truncated: boolean;
  counts: { ok: number; duplicate: number; error: number };
};

/** Analyse d'un texte CSV (voir `analyzeMemberRows`). */
export function analyzeMemberCsv(text: string, existingPhones: Set<string>): ImportAnalysis {
  return analyzeMemberRows(parseCsv(text), existingPhones);
}

/**
 * Analyse PURE d'un tableau lu d'un fichier Excel ou CSV (testable sans
 * base) : correspondance des colonnes, validation ligne par ligne, détection
 * des doublons dans le fichier et avec les adhérents existants
 * (`existingPhones`). La première ligne non vide est l'en-tête.
 */
export function analyzeMemberRows(table: Cell[][], existingPhones: Set<string>): ImportAnalysis {
  // Numéro de ligne d'origine conservé (celui d'Excel), lignes vides ignorées.
  const numbered = table
    .map((row, index) => ({ row, line: index + 1 }))
    .filter(({ row }) => row.some((c) => cellText(c) !== ""));
  const header = numbered[0]?.row ?? [];
  const lines = numbered.slice(1);
  const columns = new Map<Field, number>();
  header.forEach((h, i) => {
    const field = HEADER_ALIASES[normalizeHeader(cellText(h))];
    if (field && !columns.has(field)) columns.set(field, i);
  });
  const missingColumns = REQUIRED.filter((f) => !columns.has(f)).map((f) => FIELD_LABELS[f]);
  if (missingColumns.length > 0) {
    return { rows: [], missingColumns, truncated: false, counts: { ok: 0, duplicate: 0, error: 0 } };
  }

  const cell = (row: Cell[], f: Field) => {
    const index = columns.get(f);
    if (index === undefined) return "";
    return f === "phone" ? phoneText(row[index]) : cellText(row[index]);
  };
  const seen = new Set<string>();

  const rows = lines.slice(0, IMPORT_MAX_ROWS).map(({ row, line }): ImportRow => {
    const base = {
      line,
      firstName: cell(row, "firstName"),
      lastName: cell(row, "lastName"),
      phone: cell(row, "phone"),
      email: cell(row, "email").toLowerCase() || null,
    };
    const problems: string[] = [];
    if (!base.lastName) problems.push("nom manquant");
    if (!base.firstName) problems.push("prénom manquant");
    const phone = normalizePhone(base.phone);
    if (!phone) problems.push("téléphone invalide");
    if (base.email && !z.email().safeParse(base.email).success) problems.push("e-mail invalide");
    if (problems.length > 0 || !phone) return { ...base, status: "error", message: problems.join(", ") };

    if (existingPhones.has(phone)) {
      return { ...base, phone, status: "duplicate", message: "déjà inscrit dans la salle" };
    }
    if (seen.has(phone)) return { ...base, phone, status: "duplicate", message: "en double dans le fichier" };
    seen.add(phone);
    return { ...base, phone, status: "ok" };
  });

  const counts = { ok: 0, duplicate: 0, error: 0 };
  for (const r of rows) counts[r.status]++;
  return { rows, missingColumns: [], truncated: lines.length > IMPORT_MAX_ROWS, counts };
}

export async function loadExistingPhones(tx: Tx): Promise<Set<string>> {
  const members = await tx.member.findMany({ select: { phone: true } });
  return new Set(members.map((m) => m.phone));
}

/**
 * Importe les lignes valides. Les consentements ne sont PAS présumés :
 * ils restent à « non » tant que l'adhérent ne les a pas donnés.
 */
export async function importMembers(tx: Tx, actor: Actor, analysis: ImportAnalysis): Promise<number> {
  const valid = analysis.rows.filter((r) => r.status === "ok");
  if (valid.length === 0) return 0;

  const codes = await reserveMemberCodes(tx, actor.tenantId, valid.length);
  const { count } = await tx.member.createMany({
    data: valid.map((r, i) => ({
      tenantId: actor.tenantId,
      code: codes[i],
      firstName: r.firstName,
      lastName: r.lastName,
      phone: r.phone,
      email: r.email,
      source: "IMPORT" as const,
      createdById: actor.userId,
    })),
    skipDuplicates: true, // filet de sécurité si un numéro a été inscrit entre-temps
  });
  await audit(tx, {
    tenantId: actor.tenantId,
    actorUserId: actor.userId,
    action: "member.import",
    entityType: "member",
    after: { imported: count, skipped: analysis.counts.duplicate + analysis.counts.error },
  });
  return count;
}
