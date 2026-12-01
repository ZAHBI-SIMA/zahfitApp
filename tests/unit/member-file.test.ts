/**
 * Lecture des fichiers d'import : Excel (.xlsx) et CSV. Le classeur de test
 * est fabriqué ici (archive ZIP minimale), sans fichier binaire au dépôt.
 */
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readMemberTable } from "@/modules/members/members.file";
import { analyzeMemberRows } from "@/modules/members/members.import";

/** Archive ZIP « stockée » (sans compression). */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf-8");
    const fileName = Buffer.from(name);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(fileName.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt32LE(crc32(data), 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(fileName.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(header, fileName, data);
    central.push(entry, fileName);
    offset += header.length + fileName.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, directory, end]));
}

/** Classeur : texte en chaîne « en ligne », nombre en cellule numérique. */
function xlsx(rows: (string | number | null)[][]) {
  const cells = rows
    .map((row, r) => {
      const inner = row
        .map((value, c) => {
          const ref = `${String.fromCharCode(65 + c)}${r + 1}`;
          if (value === null) return "";
          return typeof value === "number"
            ? `<c r="${ref}"><v>${value}</v></c>`
            : `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${inner}</row>`;
    })
    .join("");
  const ns = "http://schemas.openxmlformats.org";
  return zip({
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Adhérents" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": `<?xml version="1.0"?><worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`,
  });
}

describe("Fichier Excel", () => {
  it("lit la première feuille et répare les numéros stockés comme des nombres", async () => {
    const table = await readMemberTable(
      xlsx([
        ["Nom", "Prénom", "Téléphone", "E-mail"],
        ["Koné", "Awa", 701020304, "awa@exemple.ci"],
        ["Yao", "Koffi", 2250505060708, null],
        [null, null, null, null],
        ["Diallo", "Fatou", "07 09 09 09 09", null],
      ]),
    );
    const analysis = analyzeMemberRows(table, new Set());
    expect(analysis.missingColumns).toEqual([]);
    expect(analysis.rows.map((r) => [r.line, r.lastName, r.phone, r.status])).toEqual([
      [2, "Koné", "+2250701020304", "ok"],
      [3, "Yao", "+2250505060708", "ok"],
      [5, "Diallo", "+2250709090909", "ok"],
    ]);
  });

  it("un texte à 9 chiffres n'est pas « réparé »", async () => {
    const table = await readMemberTable(xlsx([["nom", "prenom", "telephone"], ["Koné", "Awa", "701020304"]]));
    expect(analyzeMemberRows(table, new Set()).rows[0].status).toBe("error");
  });

  it("ancien .xls et classeur corrompu : message clair", async () => {
    await expect(readMemberTable(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0]))).rejects.toThrow(/\.xls/);
    await expect(readMemberTable(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]))).rejects.toThrow(/illisible/);
  });
});

describe("Fichier CSV", () => {
  it("UTF-8 et Windows-1252 : les accents sont conservés", async () => {
    const utf8 = new TextEncoder().encode("nom;prenom;telephone\nKoné;Awa;0701020304\n");
    const latin1 = Uint8Array.from(Buffer.from("nom;prenom;telephone\nKoné;Awa;0701020304\n", "latin1"));
    for (const bytes of [utf8, latin1]) {
      expect(analyzeMemberRows(await readMemberTable(bytes), new Set()).rows[0]).toMatchObject({
        lastName: "Koné",
        phone: "+2250701020304",
        status: "ok",
      });
    }
  });
});
