-- =============================================================================
-- ZAHFIT — Charte graphique et logo des salles : RLS et contraintes
-- =============================================================================

-- La salle (et le visiteur de sa page publique, en contexte de salle) lit son
-- logo ; la plateforme aussi. Même cloisonnement que la bannière publique.
ALTER TABLE "tenant_logos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_logos" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_logos_tenant ON "tenant_logos" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());

ALTER TABLE "tenant_logos"
  ADD CONSTRAINT tenant_logos_mime CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  ADD CONSTRAINT tenant_logos_size CHECK (octet_length(data) BETWEEN 1 AND 1048576);

-- Les couleurs sont injectées dans une feuille de style : strictement #RRGGBB.
ALTER TABLE "tenants"
  ADD CONSTRAINT tenants_brand_primary_color CHECK (brand_primary_color ~ '^#[0-9a-fA-F]{6}$'),
  ADD CONSTRAINT tenants_brand_accent_color CHECK (brand_accent_color ~ '^#[0-9a-fA-F]{6}$');
