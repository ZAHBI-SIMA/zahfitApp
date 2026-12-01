-- CreateEnum
CREATE TYPE "IntegrationKind" AS ENUM ('PAYMENT', 'SMS');

-- CreateTable
CREATE TABLE "tenant_integrations" (
    "tenant_id" UUID NOT NULL,
    "kind" "IntegrationKind" NOT NULL,
    "provider" TEXT NOT NULL,
    "credentials" TEXT,
    "hint" TEXT,
    "updated_by_id" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_integrations_pkey" PRIMARY KEY ("tenant_id","kind")
);

-- AddForeignKey
ALTER TABLE "tenant_integrations" ADD CONSTRAINT "tenant_integrations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

