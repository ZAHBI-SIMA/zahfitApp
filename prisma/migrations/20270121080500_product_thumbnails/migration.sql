ALTER TABLE "products"
  ADD CONSTRAINT "products_tenant_id_id_key" UNIQUE ("tenant_id", "id");

CREATE TABLE "product_thumbnails" (
  "product_id" UUID NOT NULL,
  "tenant_id" UUID NOT NULL,
  "mime_type" TEXT NOT NULL,
  "data" BYTEA NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_thumbnails_pkey" PRIMARY KEY ("product_id"),
  CONSTRAINT "product_thumbnails_tenant_id_product_id_key" UNIQUE ("tenant_id", "product_id"),
  CONSTRAINT "product_thumbnails_product_tenant_fkey"
    FOREIGN KEY ("tenant_id", "product_id") REFERENCES "products"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_thumbnails_mime"
    CHECK ("mime_type" IN ('image/jpeg', 'image/png', 'image/webp')),
  CONSTRAINT "product_thumbnails_size"
    CHECK (octet_length("data") BETWEEN 1 AND 5242880)
);

ALTER TABLE "product_thumbnails" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "product_thumbnails" FORCE ROW LEVEL SECURITY;
CREATE POLICY product_thumbnails_tenant ON "product_thumbnails" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());
