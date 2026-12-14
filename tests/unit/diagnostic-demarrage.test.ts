import { describe, expect, it } from "vitest";
import { problemesAdresse } from "@/lib/diagnostic-demarrage";

describe("problemesAdresse", () => {
  it("accepte le Session pooler avec le rôle zahfit_app", () => {
    expect(
      problemesAdresse("postgresql://zahfit_app.abc:x@aws-0-eu-west-3.pooler.supabase.com:5432/postgres?sslmode=no-verify"),
    ).toEqual([]);
  });

  it("signale la connexion directe Supabase (IPv6)", () => {
    const [probleme] = problemesAdresse("postgresql://zahfit_app:x@db.abc.supabase.co:5432/postgres");
    expect(probleme).toMatch(/connexion directe/);
  });

  it("signale le pooler en mode transaction (6543)", () => {
    const problemes = problemesAdresse("postgresql://zahfit_app.abc:x@aws-0-eu-west-3.pooler.supabase.com:6543/postgres");
    expect(problemes).toHaveLength(1);
    expect(problemes[0]).toMatch(/6543/);
  });

  it("signale le rôle propriétaire, qui contourne le RLS", () => {
    const problemes = problemesAdresse("postgresql://postgres.abc:x@aws-0-eu-west-3.pooler.supabase.com:5432/postgres");
    expect(problemes).toHaveLength(1);
    expect(problemes[0]).toMatch(/RLS/);
  });

  it("reconnaît l'URL du projet Supabase collée à la place de l'adresse de base", () => {
    const problemes = problemesAdresse("https://abcdefghijklmnopqrst.supabase.co");
    expect(problemes).toHaveLength(1);
    expect(problemes[0]).toMatch(/URL du projet Supabase/);
  });

  it("signale l'hôte de l'API Supabase et le rôle absent", () => {
    const problemes = problemesAdresse("postgresql://abcdefghijklmnopqrst.supabase.co:5432");
    expect(problemes).toHaveLength(2);
    expect(problemes.join(" ")).toMatch(/aucun rôle/);
    expect(problemes.join(" ")).toMatch(/adresse de l'API Supabase/);
  });

  it("signale une adresse illisible sans la recopier", () => {
    const problemes = problemesAdresse("pas une adresse secrète");
    expect(problemes).toEqual(["adresse illisible : elle doit commencer par postgresql://"]);
  });
});
