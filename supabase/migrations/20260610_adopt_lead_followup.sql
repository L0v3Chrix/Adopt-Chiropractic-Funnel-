create extension if not exists pgcrypto;

create table if not exists public.leads (
  id text primary key,
  submitted_at timestamptz not null,
  status text not null default 'unbooked' check (
    status in ('unbooked', 'needs_follow_up', 'follow_up_needed', 'booked', 'not_interested', 'bad_contact')
  ),
  offer text not null default '47 Voucher',
  page text not null default 'new_patient',
  claimant text,
  symptoms text,
  symptom_duration text,
  full_name text,
  phone text,
  email text,
  date_of_birth text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  gclid text,
  gbraid text,
  wbraid text,
  fbclid text,
  msclkid text,
  appointment_confirmed_at timestamptz,
  appointment_date text,
  sked_payload jsonb,
  last_call_outcome text,
  last_call_at timestamptz,
  next_follow_up_at timestamptz,
  alert_15_sent_at timestamptz,
  source_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  lead_id text not null references public.leads(id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  appointment_date text,
  sked_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.call_attempts (
  id uuid primary key default gen_random_uuid(),
  lead_id text not null references public.leads(id) on delete cascade,
  outcome text not null,
  notes text,
  next_follow_up_at timestamptz,
  staff_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.status_events (
  id uuid primary key default gen_random_uuid(),
  lead_id text not null references public.leads(id) on delete cascade,
  status text not null,
  notes text,
  staff_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.alert_log (
  id uuid primary key default gen_random_uuid(),
  lead_id text not null references public.leads(id) on delete cascade,
  alert_type text not null,
  recipient text,
  subject text,
  created_at timestamptz not null default now()
);

create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(),
  report_date date not null,
  recipient text,
  unbooked_count integer not null default 0,
  today_count integer not null default 0,
  carryover_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists leads_status_submitted_at_idx on public.leads(status, submitted_at desc);
create index if not exists leads_phone_idx on public.leads(phone);
create index if not exists leads_email_idx on public.leads(email);
create index if not exists appointments_lead_id_idx on public.appointments(lead_id);
create index if not exists call_attempts_lead_id_created_at_idx on public.call_attempts(lead_id, created_at desc);
create index if not exists status_events_lead_id_created_at_idx on public.status_events(lead_id, created_at desc);
create index if not exists alert_log_lead_id_created_at_idx on public.alert_log(lead_id, created_at desc);

alter table public.leads enable row level security;
alter table public.appointments enable row level security;
alter table public.call_attempts enable row level security;
alter table public.status_events enable row level security;
alter table public.alert_log enable row level security;
alter table public.daily_reports enable row level security;

drop policy if exists "No direct browser access to leads" on public.leads;
create policy "No direct browser access to leads" on public.leads for all using (false) with check (false);

drop policy if exists "No direct browser access to appointments" on public.appointments;
create policy "No direct browser access to appointments" on public.appointments for all using (false) with check (false);

drop policy if exists "No direct browser access to call attempts" on public.call_attempts;
create policy "No direct browser access to call attempts" on public.call_attempts for all using (false) with check (false);

drop policy if exists "No direct browser access to status events" on public.status_events;
create policy "No direct browser access to status events" on public.status_events for all using (false) with check (false);

drop policy if exists "No direct browser access to alert log" on public.alert_log;
create policy "No direct browser access to alert log" on public.alert_log for all using (false) with check (false);

drop policy if exists "No direct browser access to daily reports" on public.daily_reports;
create policy "No direct browser access to daily reports" on public.daily_reports for all using (false) with check (false);
