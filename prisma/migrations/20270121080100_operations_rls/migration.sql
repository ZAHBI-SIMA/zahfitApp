-- =============================================================================
-- ZAHFIT — Exploitation (Phase 5) : suivi des tâches planifiées
-- =============================================================================

-- Écrit par les tâches planifiées, lu par la page de statut : contexte
-- PLATEFORME uniquement. Aucune salle n'y a accès.
ALTER TABLE "job_runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY job_runs_platform ON "job_runs" FOR ALL
  USING (app.is_platform()) WITH CHECK (app.is_platform());
REVOKE DELETE ON TABLE "job_runs" FROM zahfit_app;

ALTER TABLE "job_runs"
  ADD CONSTRAINT job_runs_name CHECK (job ~ '^[a-z][a-z0-9-]{1,40}$'),
  ADD CONSTRAINT job_runs_duration CHECK (last_duration_ms IS NULL OR last_duration_ms >= 0);
