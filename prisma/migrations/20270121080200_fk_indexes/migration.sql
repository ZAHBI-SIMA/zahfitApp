-- CreateIndex
CREATE INDEX "payments_subscription_id_idx" ON "payments"("subscription_id");

-- CreateIndex
CREATE INDEX "payments_refund_of_id_idx" ON "payments"("refund_of_id");

-- CreateIndex
CREATE INDEX "subscriptions_previous_id_idx" ON "subscriptions"("previous_id");

