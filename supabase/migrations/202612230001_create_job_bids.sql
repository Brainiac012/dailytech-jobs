-- DailyTech Jobs: Job Bid Management
-- Each authenticated member can access only their own bid records.

create table if not exists public.job_bids (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null,
  opportunity_title text not null,
  company_name text,
  platform text,
  opportunity_url text,
  bid_amount numeric(12,2),
  currency text not null default 'USD',
  status text not null default 'Draft'
    check (status in ('Draft', 'Ready to submit', 'Submitted', 'In discussion', 'Won', 'Lost', 'Cancelled')),
  deadline_at timestamptz,
  submitted_at timestamptz,
  follow_up_at timestamptz,
  proposal text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists job_bids_user_id_idx on public.job_bids(user_id);
create index if not exists job_bids_user_status_idx on public.job_bids(user_id, status);
create index if not exists job_bids_deadline_idx on public.job_bids(user_id, deadline_at);

alter table public.job_bids enable row level security;

drop policy if exists "Members can view their own bids" on public.job_bids;
create policy "Members can view their own bids"
  on public.job_bids for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Members can create their own bids" on public.job_bids;
create policy "Members can create their own bids"
  on public.job_bids for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Members can update their own bids" on public.job_bids;
create policy "Members can update their own bids"
  on public.job_bids for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Members can delete their own bids" on public.job_bids;
create policy "Members can delete their own bids"
  on public.job_bids for delete to authenticated
  using (auth.uid() = user_id);

create or replace function public.set_job_bids_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_job_bids_updated_at on public.job_bids;
create trigger set_job_bids_updated_at
before update on public.job_bids
for each row execute function public.set_job_bids_updated_at();
