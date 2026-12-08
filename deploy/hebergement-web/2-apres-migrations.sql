-- ZAHFIT — contrôle de la base Supabase, APRÈS `pnpm db:deploy`.
-- À coller dans Supabase → SQL Editor. Sans danger : peut être relancé.

-- 1. Retire les droits que Supabase aurait encore accordés à l'API publique.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;

-- 2. Vérification (une seule ligne). Résultat attendu :
--    droits_api_publique = 0 · app_superutilisateur = false ·
--    app_ignore_rls = false · tables_rls_force > 30
SELECT
  (SELECT count(*) FROM information_schema.role_table_grants
    WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')) AS droits_api_publique,
  (SELECT rolsuper FROM pg_roles WHERE rolname = 'zahfit_app') AS app_superutilisateur,
  (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'zahfit_app') AS app_ignore_rls,
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity) AS tables_rls_force;
