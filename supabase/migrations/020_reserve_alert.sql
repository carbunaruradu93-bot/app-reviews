-- Migration 020 (audit SEC-01 / A1): reserve an alert email slot atomically, BEFORE calling Resend.
-- /api/notify used to count alert_log, send the email and only then insert its row. Webhooks that ran at the
-- same time all read the same count, so a burst went past the caps (43 emails with a cap of 15/h) and could use
-- up the Resend quota shared with the sign-up and password emails.
--   reserve_alert(…)  takes the locks, checks the caps and inserts the alert_log row in ONE transaction.
--                     Returns 'reserved', or why not: 'already_alerted' | 'hourly_cap' | 'daily_cap' |
--                     'global_cap' | 'feedback_deleted' (the feedback row is gone: nothing to send).
--   release_alert(…)  gives the slot back when the email could not be sent (the failure goes to alert_failures).
--                     p_id is chosen by the app per attempt, so it can only remove that attempt's own row.
-- Locks: first per business, then one for the global cap; always in this order, so they cannot deadlock. They end
-- with the transaction (milliseconds; Resend is called after it).
-- The limits come from lib/alert-cap.ts (single source), including ALERT_GLOBAL_DAILY_CAP.
-- No table changes. No deploy order: until this runs, the app counts and inserts as before (and logs a warning).
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.
--
-- READ-ONLY CHECK FIRST (expected: alert_log = alert_log, unique_row = true, already_there = false):
--   select to_regclass('public.alert_log') as alert_log,
--          exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
--                   where i.indrelid = to_regclass('public.alert_log') and i.indisunique and i.indnatts = 1
--                     and a.attname = 'feedback_id') as unique_row,
--          to_regprocedure('public.release_alert(uuid)') is not null as already_there;
--
-- VERIFY AFTERWARDS (read-only; expected: 2 rows, security_definer = true, can_execute = {service_role}):
--   select p.oid::regprocedure as fn, p.prosecdef as security_definer, p.proconfig as config,
--          array(select r.rolname from pg_roles r where has_function_privilege(r.oid, p.oid, 'execute')
--                  and r.rolname in ('anon', 'authenticated', 'service_role')) as can_execute
--     from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('reserve_alert', 'release_alert')
--    order by 1;
--
-- ROLLBACK: drop function if exists public.reserve_alert(uuid, uuid, uuid, int, int, int, int, int);
--           drop function if exists public.release_alert(uuid);
--           notify pgrst, 'reload schema';

begin;

do $guard$
begin
  if to_regclass('public.alert_log') is null then
    raise exception 'Migration 020: public.alert_log not found; run migration 009 first (nothing was changed)';
  end if;
end $guard$;

create or replace function public.reserve_alert(
  p_id uuid, p_business_id uuid, p_feedback_id uuid,
  p_per_hour int, p_per_day int, p_reserved_per_day int, p_global_day int, p_global_hard int)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_day int;
  v_cap int;
begin
  if num_nulls(p_id, p_business_id, p_feedback_id) > 0
     or num_nulls(p_per_hour, p_per_day, p_reserved_per_day, p_global_day, p_global_hard) > 0 then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;

  -- Each statement below sees what earlier holders of the lock committed (READ COMMITTED)
  perform pg_advisory_xact_lock(hashtextextended('alert_business/' || p_business_id::text, 0));
  if exists (select 1 from public.alert_log where feedback_id = p_feedback_id) then
    return 'already_alerted';
  end if;
  if (select count(*) from public.alert_log
       where business_id = p_business_id and created_at >= now() - interval '1 hour') >= p_per_hour then
    return 'hourly_cap';
  end if;
  select count(*) into v_day from public.alert_log
   where business_id = p_business_id and created_at >= now() - interval '24 hours';
  if v_day >= p_per_day then return 'daily_cap'; end if;

  perform pg_advisory_xact_lock(hashtextextended('alert_global', 0));
  v_cap := case when v_day < p_reserved_per_day then p_global_hard else p_global_day end;
  if (select count(*) from public.alert_log where created_at >= now() - interval '24 hours') >= v_cap then
    return 'global_cap';
  end if;

  insert into public.alert_log (id, business_id, feedback_id) values (p_id, p_business_id, p_feedback_id);
  return 'reserved';
exception
  when foreign_key_violation then return 'feedback_deleted';
end;
$$;

create or replace function public.release_alert(p_id uuid)
returns void
language sql security definer set search_path = public as $$
  delete from public.alert_log where id = p_id;
$$;

revoke all on function public.reserve_alert(uuid, uuid, uuid, int, int, int, int, int) from public;
revoke all on function public.release_alert(uuid) from public;
revoke execute on function public.reserve_alert(uuid, uuid, uuid, int, int, int, int, int) from anon, authenticated;
revoke execute on function public.release_alert(uuid) from anon, authenticated;
grant execute on function public.reserve_alert(uuid, uuid, uuid, int, int, int, int, int) to service_role;
grant execute on function public.release_alert(uuid) to service_role;

notify pgrst, 'reload schema';

commit;
