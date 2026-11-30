-- =============================================================================
-- ZAHFIT — Commandes boutique des adhérents : RLS et garanties
-- =============================================================================

ALTER TABLE "shop_orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_orders" FORCE ROW LEVEL SECURITY;
CREATE POLICY shop_orders_tenant ON "shop_orders" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());

ALTER TABLE "shop_order_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_order_lines" FORCE ROW LEVEL SECURITY;
CREATE POLICY shop_order_lines_tenant ON "shop_order_lines" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());

ALTER TABLE "shop_payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "shop_payments" FORCE ROW LEVEL SECURITY;
CREATE POLICY shop_payments_tenant ON "shop_payments" FOR ALL
  USING (app.is_platform() OR tenant_id = app.current_tenant_id())
  WITH CHECK (app.is_platform() OR tenant_id = app.current_tenant_id());

REVOKE DELETE ON TABLE "shop_orders" FROM zahfit_app;
REVOKE DELETE, UPDATE ON TABLE "shop_order_lines" FROM zahfit_app;
REVOKE DELETE ON TABLE "shop_payments" FROM zahfit_app;

ALTER TABLE "shop_orders"
  ADD CONSTRAINT shop_orders_total CHECK (total_xof > 0),
  ADD CONSTRAINT shop_orders_number CHECK (number ~ '^CMD-[0-9]{6,}$'),
  ADD CONSTRAINT shop_orders_completed CHECK (status <> 'COMPLETED' OR (sale_id IS NOT NULL AND completed_at IS NOT NULL)),
  ADD CONSTRAINT shop_orders_awaiting CHECK (status <> 'AWAITING_PAYMENT' OR (payment_mode = 'ONLINE' AND sale_id IS NULL)),
  ADD CONSTRAINT shop_orders_cancelled CHECK (status <> 'CANCELLED' OR cancel_reason IS NOT NULL);

ALTER TABLE "shop_order_lines"
  ADD CONSTRAINT shop_order_lines_amounts CHECK (
    quantity BETWEEN 1 AND 20 AND unit_price_xof >= 0 AND line_total_xof = unit_price_xof * quantity
  );

ALTER TABLE "shop_payments"
  ADD CONSTRAINT shop_payments_amount CHECK (amount_xof > 0),
  ADD CONSTRAINT shop_payments_paid CHECK (status <> 'SUCCEEDED' OR paid_at IS NOT NULL);

CREATE TRIGGER shop_orders_member_check BEFORE INSERT OR UPDATE OF member_id ON "shop_orders"
  FOR EACH ROW EXECUTE FUNCTION app.check_member_tenant();

-- Une commande terminée est figée ; son contenu financier ne change jamais ;
-- la vente rattachée ne se remplace pas.
CREATE OR REPLACE FUNCTION app.check_shop_order_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('COMPLETED', 'CANCELLED', 'EXPIRED') THEN
    RAISE EXCEPTION 'Commande terminée : modification impossible' USING ERRCODE = '23514';
  END IF;
  IF NEW.number <> OLD.number OR NEW.tenant_id <> OLD.tenant_id OR NEW.member_id <> OLD.member_id
     OR NEW.total_xof <> OLD.total_xof OR NEW.payment_mode <> OLD.payment_mode OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'Commande figée : seul son statut évolue' USING ERRCODE = '23514';
  END IF;
  IF OLD.sale_id IS NOT NULL AND NEW.sale_id IS DISTINCT FROM OLD.sale_id THEN
    RAISE EXCEPTION 'La vente d''une commande ne se remplace pas' USING ERRCODE = '23514';
  END IF;
  IF NEW.sale_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM sales WHERE id = NEW.sale_id AND tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'Vente hors de la salle' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER shop_orders_lifecycle BEFORE UPDATE ON "shop_orders"
  FOR EACH ROW EXECUTE FUNCTION app.check_shop_order_update();

CREATE OR REPLACE FUNCTION app.check_shop_order_line() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM shop_orders WHERE id = NEW.order_id AND tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'Commande hors de la salle' USING ERRCODE = '23503';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM products WHERE id = NEW.product_id AND tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'Produit hors de la salle' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER shop_order_lines_check BEFORE INSERT ON "shop_order_lines"
  FOR EACH ROW EXECUTE FUNCTION app.check_shop_order_line();

-- Un paiement vise une commande « en ligne » de la salle, pour son montant exact.
CREATE OR REPLACE FUNCTION app.check_shop_payment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM shop_orders
    WHERE id = NEW.order_id AND tenant_id = NEW.tenant_id AND payment_mode = 'ONLINE' AND total_xof = NEW.amount_xof
  ) THEN
    RAISE EXCEPTION 'Commande introuvable ou montant différent' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER shop_payments_check BEFORE INSERT ON "shop_payments"
  FOR EACH ROW EXECUTE FUNCTION app.check_shop_payment();

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO zahfit_app;
