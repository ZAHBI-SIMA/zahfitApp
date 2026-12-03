-- CreateEnum
CREATE TYPE "PublicSectionKind" AS ENUM ('TEXT', 'CARDS', 'GALLERY', 'FAQ', 'TESTIMONIALS', 'CTA');

-- CreateEnum
CREATE TYPE "PublicSectionBackground" AS ENUM ('PLAIN', 'MUTED', 'BRAND');

-- CreateEnum
CREATE TYPE "PublicSectionPlacement" AS ENUM ('BEFORE_PLANS', 'AFTER_PLANS');

-- CreateTable
CREATE TABLE "public_sections" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "kind" "PublicSectionKind" NOT NULL,
    "title" TEXT NOT NULL,
    "eyebrow" TEXT,
    "body" TEXT,
    "items" JSONB,
    "background" "PublicSectionBackground" NOT NULL DEFAULT 'PLAIN',
    "placement" "PublicSectionPlacement" NOT NULL DEFAULT 'AFTER_PLANS',
    "button_label" TEXT,
    "button_target" TEXT,
    "position" INTEGER NOT NULL,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "show_in_menu" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "public_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public_section_images" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "mime_type" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "public_section_images_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "public_sections_tenant_id_position_idx" ON "public_sections"("tenant_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "public_sections_id_tenant_id_key" ON "public_sections"("id", "tenant_id");

-- CreateIndex
CREATE INDEX "public_section_images_section_id_idx" ON "public_section_images"("section_id");

-- AddForeignKey
ALTER TABLE "public_sections" ADD CONSTRAINT "public_sections_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_section_images" ADD CONSTRAINT "public_section_images_section_id_tenant_id_fkey" FOREIGN KEY ("section_id", "tenant_id") REFERENCES "public_sections"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

