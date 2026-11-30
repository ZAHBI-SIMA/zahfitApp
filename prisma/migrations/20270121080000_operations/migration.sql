-- CreateTable
CREATE TABLE "job_runs" (
    "job" TEXT NOT NULL,
    "last_started_at" TIMESTAMPTZ(3),
    "last_succeeded_at" TIMESTAMPTZ(3),
    "last_failed_at" TIMESTAMPTZ(3),
    "last_error" TEXT,
    "last_duration_ms" INTEGER,

    CONSTRAINT "job_runs_pkey" PRIMARY KEY ("job")
);

