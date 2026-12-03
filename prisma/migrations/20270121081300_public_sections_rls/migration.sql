-- =============================================================================
-- ZAHFIT — Sections libres de la page publique : RLS et contraintes
-- =============================================================================

-- La salle (et le visiteur de sa page publique, en contexte de salle) lit ses
-- sections ; la plateforme aussi. Même cloisonnement que la bannière publique.
ALTER TABLE "public_sections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public_sections" FORCE ROW LEVEL SECURITY;
CREATE POLICY public_sections_tenant ON "public_sections" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());

ALTER TABLE "public_section_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public_section_images" FORCE ROW LEVEL SECURITY;
CREATE POLICY public_section_images_tenant ON "public_section_images" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());

ALTER TABLE "public_section_images"
  ADD CONSTRAINT public_section_images_mime CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  ADD CONSTRAINT public_section_images_size CHECK (octet_length(data) BETWEEN 1 AND 2097152);

-- Le lien d'un bouton finit dans un href public : jamais de « javascript: ».
ALTER TABLE "public_sections"
  ADD CONSTRAINT public_sections_button_target CHECK (button_target ~ '^(formules|boutique|contact|https://[^[:space:]]+)$'),
  ADD CONSTRAINT public_sections_title CHECK (char_length(title) BETWEEN 1 AND 120);
