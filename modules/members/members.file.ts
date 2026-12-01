import { readSheet } from "read-excel-file/node";
import { parseCsv } from "@/lib/csv";
import { BusinessError } from "@/lib/errors";
import type { Cell } from "@/modules/members/members.import";

/**
 * Lecture du fichier d'import des adhérents : Excel (.xlsx, première feuille)
 * ou CSV. Le format est reconnu à son CONTENU, pas à son nom.
 */
export async function readMemberTable(bytes: Uint8Array): Promise<Cell[][]> {
  const starts = (...signature: number[]) => signature.every((b, i) => bytes[i] === b);

  // Ancien Excel 97-2003 (.xls) : format binaire non pris en charge.
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) {
    throw new BusinessError("Ancien format Excel (.xls) : enregistrez le fichier au format .xlsx ou CSV.", "file");
  }
  // .xlsx : une archive ZIP (« PK »).
  if (starts(0x50, 0x4b, 0x03, 0x04)) {
    try {
      return (await readSheet(Buffer.from(bytes))) as Cell[][];
    } catch {
      throw new BusinessError("Fichier Excel illisible : réenregistrez-le au format .xlsx ou CSV.", "file");
    }
  }
  return parseCsv(decodeText(bytes));
}

/** Excel en français enregistre parfois le CSV en Windows-1252 : les accents sont conservés. */
function decodeText(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
