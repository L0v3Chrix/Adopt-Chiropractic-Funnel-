alter table public.leads
  add column if not exists contact_attempt_count integer not null default 0,
  add column if not exists unresponsive_at timestamptz;

alter table public.leads
  drop constraint if exists leads_status_check;

alter table public.leads
  add constraint leads_status_check check (
    status in (
      'unbooked',
      'needs_follow_up',
      'follow_up_needed',
      'booked',
      'not_interested',
      'bad_contact',
      'unresponsive'
    )
  );

update public.leads lead
set contact_attempt_count = attempts.count
from (
  select lead_id, count(*)::integer as count
  from public.call_attempts
  group by lead_id
) attempts
where lead.id = attempts.lead_id;

create index if not exists leads_contact_attempt_count_idx
  on public.leads(contact_attempt_count);

create index if not exists leads_unresponsive_at_idx
  on public.leads(unresponsive_at desc)
  where status = 'unresponsive';
