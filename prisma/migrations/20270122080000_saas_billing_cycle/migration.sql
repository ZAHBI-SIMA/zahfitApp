-- CreateEnum
CREATE TYPE "SaasBillingCycle" AS ENUM ('MONTHLY', 'ANNUAL');

-- AlterEnum
ALTER TYPE "SaasInvoiceKind" ADD VALUE 'ANNUAL';

-- AlterTable
ALTER TABLE "saas_signups" ADD COLUMN     "billing_cycle" "SaasBillingCycle" NOT NULL DEFAULT 'MONTHLY';

-- AlterTable
ALTER TABLE "tenant_subscriptions" ADD COLUMN     "billing_cycle" "SaasBillingCycle" NOT NULL DEFAULT 'MONTHLY';

