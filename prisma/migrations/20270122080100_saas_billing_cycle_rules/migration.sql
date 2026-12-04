-- Toute facture d'abonnement (mensuelle ou annuelle) porte sa période.
-- Seules les anciennes factures d'installation n'en ont pas.
ALTER TABLE "saas_invoices"
  DROP CONSTRAINT saas_invoices_period,
  ADD CONSTRAINT saas_invoices_period CHECK (
    kind = 'SETUP' OR (period_start IS NOT NULL AND period_end IS NOT NULL AND period_end >= period_start)
  );
