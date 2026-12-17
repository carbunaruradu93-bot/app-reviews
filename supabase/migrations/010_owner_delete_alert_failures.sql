-- Phase 1 close-out:
--   1) Owners can delete a feedback row of their own business (dashboard "Delete"), e.g. when a
--      customer asks for their message or phone number to be erased. Only DELETE is added; owners
--      still may update only `status` (migration 006).
--   2) alert_failures: alert emails that could not be sent after the retries in app/api/notify.
--      Only ids, the HTTP status and a short reason; no message text or email address.
--      service_role only: RLS on, no policies.
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.

begin;

-- 1) Owner delete on feedback
drop policy if exists "owner delete" on public.feedback;
create policy "owner delete" on public.feedback
  for delete to authenticated
  using (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
revoke delete on public.feedback from anon;
grant delete on public.feedback to authenticated;

-- 2) Failed alert emails
create table if not exists public.alert_failures (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  feedback_id uuid not null references public.feedback(id) on delete cascade,
  http_status int,
  reason text check (char_length(reason) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists alert_failures_created_idx on public.alert_failures (created_at desc);
alter table public.alert_failures enable row level security;
revoke all on public.alert_failures from public, anon, authenticated;
grant select, insert on public.alert_failures to service_role;

notify pgrst, 'reload schema';

commit;

-- Weekly check (read-only): alerts that were never delivered in the last 7 days.
--   select f.created_at, b.name, f.http_status, f.reason
--     from public.alert_failures f join public.businesses b on b.id = f.business_id
--    where f.created_at > now() - interval '7 days'
--      and not exists (select 1 from public.alert_log l where l.feedback_id = f.feedback_id)
--    order by f.created_at desc;
