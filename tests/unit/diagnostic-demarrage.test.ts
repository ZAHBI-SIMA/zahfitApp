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

  it("signale une adresse illisible sans la recopier", () => {
    const problemes = problemesAdresse("pas une adresse secrète");
    expect(problemes).toEqual(["adresse illisible : elle doit commencer par postgresql://"]);
  });
});
