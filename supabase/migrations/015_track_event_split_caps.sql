-- Migration 015 (audit SEC-002 / SEC-004): track_event with SEPARATE per-business caps for the two
-- funnel events, so a flood of forged `view` events can no longer crowd out real Google review clicks.
--   view          ≤ 120 per business per minute (same as before, but counted only among views)
--   google_click  ≤  60 per business per minute (counted only among clicks)
-- Over the cap the event is silently ignored (as before). Each count uses the existing index
-- funnel_events_business_kind_idx (business_id, kind, created_at desc) from migration 004, so it reads
-- only the last minute of that kind, not the whole history (see also migration 016 / PERF-002).
-- Same signature (text, text): CREATE OR REPLACE keeps the grants; they are re-asserted below anyway
-- (service_role only, as in migration 012). No deploy order: the app works before and after this file.
--
-- This file is now the last word on track_event. Re-running 004, 006, 009 or 011 brings back the old
-- shared cap (and 004/006/009/011 also grant anon): run 012 and then this file again afterwards.
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.
--
-- READ-ONLY CHECK FIRST (expected: one row, track_event(text, text), security definer = true,
-- and only service_role in the grantees):
--   select p.oid::regprocedure, p.prosecdef,
--          array(select r.rolname from pg_roles r where has_function_privilege(r.oid, p.oid, 'execute')
--                  and r.rolname in ('anon', 'authenticated', 'service_role')) as can_execute
--     from pg_proc p where p.oid = to_regprocedure('public.track_event(text, text)');
--
-- VERIFY AFTERWARDS (read-only): the body mentions the two caps and still only service_role executes it.
--   select position('google_click' in prosrc) > 0 and position('v_cap' in prosrc) > 0 as split_caps
--     from pg_proc where oid = to_regprocedure('public.track_event(text, text)');
--   -- then run the READ-ONLY CHECK above again: can_execute = {service_role}
--
-- ROLLBACK (only if ever needed): re-run the track_event section (5) of migration 011, then migration 012.

begin;

do $guard$
begin
  if to_regprocedure('public.track_event(text, text)') is null then
    raise exception 'Migration 015: public.track_event(text, text) not found; run migrations 011 and 012 first (nothing was changed)';
  end if;
  if to_regclass('public.funnel_events') is null then
    raise exception 'Migration 015: public.funnel_events not found; run migration 004 first (nothing was changed)';
  end if;
end $guard$;

create or replace function public.track_event(p_slug text, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_biz uuid;
  v_cap int;
begin
  if p_kind is null or p_kind not in ('view', 'google_click') then
    raise exception 'invalid_event' using errcode = '22023';
  end if;
  if p_slug is null or length(p_slug) > 120 then return; end if;
  select id into v_biz from public.businesses where lower(slug) = lower(p_slug);
  if v_biz is null then return; end if;  -- unknown slug: silently ignored
  v_cap := case p_kind when 'google_click' then 60 else 120 end;
  if (select count(*) from (
        select 1 from public.funnel_events
         where business_id = v_biz and kind = p_kind and created_at > now() - interval '1 minute'
         limit v_cap) recent) >= v_cap then
    return;  -- over this event's cap: silently ignored
  end if;
  insert into public.funnel_events (business_id, kind) values (v_biz, p_kind);
end;
$$;

-- Grants exactly as after migration 012: only the server route (service_role) may call it
revoke all on function public.track_event(text, text) from public;
revoke execute on function public.track_event(text, text) from anon, authenticated;
grant execute on function public.track_event(text, text) to service_role;

notify pgrst, 'reload schema';

commit;
