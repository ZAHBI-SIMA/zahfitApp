-- =============================================================================
-- ZAHFIT — Souscription en ligne (sans Super Admin) : RLS
-- =============================================================================

-- Demandes en attente : coordonnées de prospects. Seul le serveur, en contexte
-- plateforme, les lit et les écrit ; aucune salle ni aucun adhérent n'y accède.
ALTER TABLE "saas_signups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "saas_signups" FORCE ROW LEVEL SECURITY;
CREATE POLICY saas_signups_platform ON "saas_signups" FOR ALL
  USING (app.is_platform())
  WITH CHECK (app.is_platform());

ALTER TABLE "saas_signups"
  ADD CONSTRAINT saas_signups_token CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT saas_signups_expiry CHECK (expires_at > created_at);
