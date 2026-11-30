-- CreateEnum
CREATE TYPE "ShopOrderStatus" AS ENUM ('AWAITING_PAYMENT', 'TO_COLLECT', 'COMPLETED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ShopOrderPayment" AS ENUM ('AT_DESK', 'ONLINE');

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "order_seq" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "shop_orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "member_id" UUID NOT NULL,
    "status" "ShopOrderStatus" NOT NULL,
    "payment_mode" "ShopOrderPayment" NOT NULL,
    "total_xof" INTEGER NOT NULL,
    "sale_id" UUID,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "cancel_reason" TEXT,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shop_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_order_lines" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name" TEXT NOT NULL,
    "unit_price_xof" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total_xof" INTEGER NOT NULL,

    CONSTRAINT "shop_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_payments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "amount_xof" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_ref" TEXT,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shop_orders_sale_id_key" ON "shop_orders"("sale_id");

-- CreateIndex
CREATE INDEX "shop_orders_tenant_id_status_created_at_idx" ON "shop_orders"("tenant_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "shop_orders_tenant_id_member_id_created_at_idx" ON "shop_orders"("tenant_id", "member_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "shop_orders_tenant_id_number_key" ON "shop_orders"("tenant_id", "number");

-- CreateIndex
CREATE INDEX "shop_order_lines_order_id_idx" ON "shop_order_lines"("order_id");

-- CreateIndex
CREATE INDEX "shop_order_lines_tenant_id_product_id_idx" ON "shop_order_lines"("tenant_id", "product_id");

-- CreateIndex
CREATE INDEX "shop_payments_order_id_idx" ON "shop_payments"("order_id");

-- CreateIndex
CREATE INDEX "shop_payments_tenant_id_created_at_idx" ON "shop_payments"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "shop_payments_provider_provider_ref_key" ON "shop_payments"("provider", "provider_ref");

-- AddForeignKey
ALTER TABLE "shop_orders" ADD CONSTRAINT "shop_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_orders" ADD CONSTRAINT "shop_orders_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_orders" ADD CONSTRAINT "shop_orders_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_order_lines" ADD CONSTRAINT "shop_order_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_order_lines" ADD CONSTRAINT "shop_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "shop_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_order_lines" ADD CONSTRAINT "shop_order_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_payments" ADD CONSTRAINT "shop_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_payments" ADD CONSTRAINT "shop_payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "shop_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

