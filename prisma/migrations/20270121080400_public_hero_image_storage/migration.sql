CREATE TABLE "tenant_public_hero_images" (
  "tenant_id" UUID NOT NULL,
  "mime_type" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tenant_public_hero_images_pkey" PRIMARY KEY ("tenant_id"),
  CONSTRAINT "tenant_public_hero_images_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tenant_public_hero_images_mime"
    CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
  CONSTRAINT "tenant_public_hero_images_size"
    CHECK (octet_length("data") BETWEEN 1 AND 5242880)
);

INSERT INTO "tenant_public_hero_images" ("tenant_id", "mime_type", "data")
SELECT "id", "public_hero_image_mime_type", "public_hero_image_data"
FROM "tenants"
WHERE "public_hero_image_data" IS NOT NULL AND "public_hero_image_mime_type" IS NOT NULL;

ALTER TABLE "tenants"
  DROP CONSTRAINT "tenants_public_hero_image_pair",
  DROP CONSTRAINT "tenants_public_hero_image_mime",
  DROP COLUMN "public_hero_image_data",
  DROP COLUMN "public_hero_image_mime_type";

ALTER TABLE "tenant_public_hero_images" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_public_hero_images" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_public_hero_images_tenant ON "tenant_public_hero_images" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());
