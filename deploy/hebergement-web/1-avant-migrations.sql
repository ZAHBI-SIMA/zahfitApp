-- ZAHFIT — préparation de la base Supabase, AVANT `pnpm db:deploy`.
-- À coller dans Supabase → SQL Editor, après avoir remplacé le mot de passe.
-- Guide : docs/DEPLOIEMENT_HEBERGEMENT_WEB.md

-- 1. Rôle de l'application : jamais propriétaire, jamais BYPASSRLS, donc
--    toujours soumis au Row Level Security (isolation entre salles).
--    Mot de passe : lettres et chiffres uniquement (il ira dans une URL).
CREATE ROLE zahfit_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD 'REMPLACER_PAR_UN_MOT_DE_PASSE';
GRANT CONNECT ON DATABASE postgres TO zahfit_app;

-- 2. ZAHFIT n'utilise pas l'API de données de Supabase (clé « anon ») : les
--    tables que créeront les migrations ne doivent pas y être exposées.
--    Les comptes, sessions et mots de passe hachés ne sont pas cloisonnés
--    par salle : sans ces lignes, la clé publique « anon » pourrait les lire.
--    (Désactivez aussi l'API de données dans les réglages du projet.)
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated;
