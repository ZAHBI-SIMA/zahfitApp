-- CreateTable
CREATE TABLE "saas_signups" (
    "id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "owner_name" TEXT NOT NULL,
    "gym_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "commune" TEXT,
    "city" TEXT NOT NULL,
    "saas_plan_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),
    "created_tenant_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saas_signups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "saas_signups_token_hash_key" ON "saas_signups"("token_hash");

-- CreateIndex
CREATE INDEX "saas_signups_expires_at_idx" ON "saas_signups"("expires_at");

-- AddForeignKey
ALTER TABLE "saas_signups" ADD CONSTRAINT "saas_signups_saas_plan_id_fkey" FOREIGN KEY ("saas_plan_id") REFERENCES "saas_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

