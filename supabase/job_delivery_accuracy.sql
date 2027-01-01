-- DailyTech Jobs: complete, idempotent delivery-accuracy monitor setup.
-- This file is standalone: it creates the monitoring tables if they do not exist,
-- adds the delivery metric columns, and applies admin-only read policies.
-- Collector writes use the Supabase service-role key and bypass RLS.

create table if not exists public.job_source_health (
  source_key text primary key,
  source_name text not null,
  company_name text not null,
  status text not null default 'unknown'
    check (status in ('healthy', 'empty', 'error', 'unknown')),
  checked_at timestamptz not null default now(),
  response_ms integer,
  jobs_found integer not null default 0,
  error_message text,
  updated_at timestamptz not null default now()
);

create index if not exists job_source_health_checked_at_idx
  on public.job_source_health (checked_at desc);

create table if not exists public.job_quality_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'success', 'partial', 'failed')),
  source_total integer not null default 0,
  source_healthy integer not null default 0,
  source_empty integer not null default 0,
  source_failed integer not null default 0,
  jobs_collected integer not null default 0,
  jobs_accepted integer not null default 0,
  duplicates_removed integer not null default 0,
  invalid_removed integer not null default 0,
  undated_removed integer not null default 0,
  old_removed integer not null default 0,
  notes text,
  new_jobs integer not null default 0,
  updated_jobs integer not null default 0,
  unchanged_jobs integer not null default 0,
  broken_links_removed integer not null default 0,
  future_dates_rejected integer not null default 0,
  source_skipped integer not null default 0,
  source_jobs_reported integer not null default 0,
  active_jobs_after_sync integer not null default 0,
  run_number integer
);

-- Also upgrade installations where the base monitoring table already exists.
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

create index if not exists job_quality_runs_started_at_idx
  on public.job_quality_runs (started_at desc);
create index if not exists job_quality_runs_completed_at_idx
  on public.job_quality_runs (completed_at desc);

alter table public.job_source_health enable row level security;
alter table public.job_quality_runs enable row level security;

drop policy if exists "Admins can read job source health" on public.job_source_health;
create policy "Admins can read job source health"
  on public.job_source_health
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
        and profiles.approval_status = 'approved'
    )
  );

drop policy if exists "Admins can read job quality runs" on public.job_quality_runs;
create policy "Admins can read job quality runs"
  on public.job_quality_runs
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
        and profiles.approval_status = 'approved'
    )
  );

grant select on public.job_source_health to authenticated;
grant select on public.job_quality_runs to authenticated;
