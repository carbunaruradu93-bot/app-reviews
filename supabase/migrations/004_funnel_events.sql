-- ⚠ DO NOT RE-RUN after 009/011; superseded by supabase/migrations/011_consolidate_and_lock_businesses.sql
--   (recreates track_event with a case-sensitive slug lookup and no flood limit). Kept for history / fresh installs only.
--   If it is ever re-run, run 011 again right after it.
-- Mini-funnel: page views and Google review clicks per business.
-- Ratings are counted from public.feedback, so they are not duplicated here.
-- Run once in Supabase > SQL Editor. Safe to re-run (idempotent).

create table if not exists public.funnel_events (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (kind in ('view', 'google_click')),
  created_at timestamptz not null default now()
);
create index if not exists funnel_events_business_kind_idx
  on public.funnel_events (business_id, kind, created_at desc);

-- RLS on, no insert/update/delete policy: nobody writes to the table directly.
-- Owners can only read (count) the events of their own businesses.
alter table public.funnel_events enable row level security;
revoke insert, update, delete on public.funnel_events from anon, authenticated;
drop policy if exists "owner select" on public.funnel_events;
create policy "owner select" on public.funnel_events
  for select to authenticated using (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- The only way to write: a narrow SECURITY DEFINER function.
-- Accepts only 'view' / 'google_click' and an existing slug; anything else is ignored.
drop function if exists public.track_event(text, text);
create function public.track_event(p_slug text, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_biz uuid;
begin
  if p_kind is null or p_kind not in ('view', 'google_click') then
    raise exception 'invalid_event' using errcode = '22023';
  end if;
  if p_slug is null or length(p_slug) > 120 then return; end if;
  select id into v_biz from public.businesses where slug = p_slug;
  if v_biz is null then return; end if;  -- unknown slug: silently ignored
  insert into public.funnel_events (business_id, kind) values (v_biz, p_kind);
end;
$$;
revoke all on function public.track_event(text, text) from public;
grant execute on function public.track_event(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
