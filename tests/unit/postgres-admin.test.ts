import { describe, expect, it } from "vitest";
import { appUrlFor, ownerUrlFor, quoteIdent } from "../../scripts/admin/postgres.mjs";

const cible = { host: "10.20.30.40", port: 5432, user: "postgres", database: "zahfit" };

describe("adresses de connexion d'un PostgreSQL standard (Cloud SQL)", () => {
  it("construit l'adresse du propriétaire, chiffrée", () => {
    expect(ownerUrlFor(cible, "abc123", true)).toBe(
      "postgresql://postgres:abc123@10.20.30.40:5432/zahfit?sslmode=require&sslaccept=accept_invalid_certs",
    );
  });

  it("construit l'adresse du site avec le rôle zahfit_app, jamais celui de l'administrateur", () => {
    const url = appUrlFor(cible, "abc123", true);
    expect(url).toBe("postgresql://zahfit_app:abc123@10.20.30.40:5432/zahfit?sslmode=no-verify");
    expect(url).not.toContain("postgres:");
  });

  it("encode les caractères spéciaux d'un mot de passe", () => {
    const url = new URL(appUrlFor(cible, "p@ss:/w?rd#1", true));
    expect(url.hostname).toBe("10.20.30.40");
    expect(decodeURIComponent(url.password)).toBe("p@ss:/w?rd#1");
  });

  it("ne chiffre pas seulement si on le demande (essai local)", () => {
    expect(ownerUrlFor(cible, "x", false)).toMatch(/sslmode=disable$/);
    expect(appUrlFor(cible, "x", false)).toMatch(/sslmode=disable$/);
  });

  it("protège un nom de base entre guillemets", () => {
    expect(quoteIdent("zahfit")).toBe('"zahfit"');
    expect(quoteIdent('a"b')).toBe('"a""b"');
  });
});
