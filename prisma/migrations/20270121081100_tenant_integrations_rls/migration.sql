-- =============================================================================
-- ZAHFIT — Prestataires propres à une salle (paiement, SMS) : RLS
-- =============================================================================

-- Les secrets sont chiffrés par l'application (clé hors base). La salle gère
-- ses propres lignes ; la plateforme lit (webhooks, tâches planifiées).
ALTER TABLE "tenant_integrations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_integrations" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_integrations_tenant ON "tenant_integrations" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());

ALTER TABLE "tenant_integrations"
  ADD CONSTRAINT tenant_integrations_provider CHECK (
    CASE kind
      WHEN 'PAYMENT' THEN provider IN ('wave', 'sandbox')
      ELSE provider IN ('orange', 'twilio', 'infobip', 'sandbox')
    END
  ),
  ADD CONSTRAINT tenant_integrations_secret CHECK ((provider = 'sandbox') = (credentials IS NULL));
