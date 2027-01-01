-- DailyTech Jobs delivery accuracy metrics.
-- Run once in Supabase SQL Editor after job_quality_monitoring.sql.

alter table public.job_quality_runs
  add column if not exists new_jobs integer not null default 0,
  add column if not exists updated_jobs integer not null default 0,
  add column if not exists unchanged_jobs integer not null default 0,
  add column if not exists broken_links_removed integer not null default 0,
  add column if not exists future_dates_rejected integer not null default 0,
  add column if not exists source_skipped integer not null default 0,
  add column if not exists source_jobs_reported integer not null default 0,
  add column if not exists active_jobs_after_sync integer not null default 0,
  add column if not exists run_number integer;

create index if not exists job_quality_runs_completed_at_idx
  on public.job_quality_runs (completed_at desc);

-- The existing source-health table already has RLS enabled and admin-only read access.
-- The collector writes with the Supabase service-role key, which bypasses RLS.
