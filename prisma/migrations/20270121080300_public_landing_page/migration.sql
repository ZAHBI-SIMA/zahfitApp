CREATE TYPE "PublicLandingSectionType" AS ENUM ('FAQ', 'TESTIMONIALS');

ALTER TABLE "tenants"
  ADD COLUMN "public_hero_title" TEXT,
  ADD COLUMN "public_hero_image_data" BYTEA,
  ADD COLUMN "public_hero_image_mime_type" TEXT,
  ADD COLUMN "public_landing_section_type" "PublicLandingSectionType" NOT NULL DEFAULT 'FAQ',
  ADD COLUMN "public_landing_items" JSONB,
  ADD CONSTRAINT tenants_public_hero_image_pair CHECK (
    ("public_hero_image_data" IS NULL) = ("public_hero_image_mime_type" IS NULL)
  ),
  ADD CONSTRAINT tenants_public_hero_image_mime CHECK (
    "public_hero_image_mime_type" IS NULL OR
    "public_hero_image_mime_type" IN ('image/jpeg', 'image/png', 'image/webp')
  );
