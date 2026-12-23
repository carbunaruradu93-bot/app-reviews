-- Migration 021: let an owner turn the 1–3★ feedback alert emails off and on.
--   businesses.email_alerts   true (default) = /api/notify sends alerts; false = it skips them (nothing in alert_failures).
--   Owners may UPDATE the new column from the dashboard (column grant, next to the three from 011; RLS decides the row).
--   mute_alerts(uuid)         used by the signed "Turn off these alerts" link in the alert email (/api/alerts/unsubscribe).
--                             service_role only, and it can only turn alerts OFF: service_role still has no UPDATE on businesses.
--                             Returns false when the business no longer exists.
-- Account emails (confirmation, password reset) come from Supabase Auth and are not affected.
-- No deploy order: until this runs, alerts are sent as before, without the link and without the dashboard switch.
-- Re-running 011 afterwards revokes the column grant: run this file again after it.
-- Run in Supabase > SQL Editor. Safe to re-run (it never turns alerts back on). One transaction: any error changes nothing.
--
-- READ-ONLY CHECK FIRST (expected: businesses = businesses, column_there = false, function_there = false,
--                        owner_columns = {default_lang,google_review_url,logo_url}, service_role_update = false):
--   select to_regclass('public.businesses') as businesses,
--          exists (select 1 from information_schema.columns
--                   where table_schema = 'public' and table_name = 'businesses' and column_name = 'email_alerts') as column_there,
--          to_regprocedure('public.mute_alerts(uuid)') is not null as function_there,
--          (select array_agg(a.attname::text order by a.attname) from pg_attribute a
--            where a.attrelid = 'public.businesses'::regclass and a.attnum > 0 and not a.attisdropped
--              and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')) as owner_columns,
--          has_any_column_privilege('service_role', 'public.businesses', 'UPDATE') as service_role_update;
--
-- VERIFY AFTERWARDS (read-only; expected: data_type = boolean, not_null = true, column_default = true, muted = 0,
--                    owner_columns = {default_lang,email_alerts,google_review_url,logo_url}, anon_update = false,
--                    service_role_update = false, security_definer = true, can_execute = {service_role}):
--   select format_type(c.atttypid, c.atttypmod) as data_type, c.attnotnull as not_null, pg_get_expr(d.adbin, d.adrelid) as column_default,
--          (select count(*) from public.businesses where not email_alerts) as muted,
--          (select array_agg(a.attname::text order by a.attname) from pg_attribute a
--            where a.attrelid = c.attrelid and a.attnum > 0 and not a.attisdropped
--              and has_column_privilege('authenticated', a.attrelid, a.attnum, 'UPDATE')) as owner_columns,
--          has_any_column_privilege('anon', c.attrelid, 'UPDATE') as anon_update,
--          has_any_column_privilege('service_role', c.attrelid, 'UPDATE') as service_role_update,
--          p.prosecdef as security_definer,
--          array(select r.rolname::text from pg_roles r where has_function_privilege(r.oid, p.oid, 'execute')
--                  and r.rolname in ('anon', 'authenticated', 'service_role')) as can_execute
--     from pg_attribute c
--     join pg_attrdef d on d.adrelid = c.attrelid and d.adnum = c.attnum
--     join pg_proc p on p.oid = to_regprocedure('public.mute_alerts(uuid)')
--    where c.attrelid = 'public.businesses'::regclass and c.attname = 'email_alerts';
--
-- ROLLBACK: drop function if exists public.mute_alerts(uuid);
--           alter table public.businesses drop column if exists email_alerts;   -- forgets who turned alerts off
--           notify pgrst, 'reload schema';

begin;
set local lock_timeout = '5s';

alter table public.businesses add column if not exists email_alerts boolean not null default true;
grant update (email_alerts) on public.businesses to authenticated;

create or replace function public.mute_alerts(p_business_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.businesses set email_alerts = false where id = p_business_id;
  return found;
end;
$$;

revoke all on function public.mute_alerts(uuid) from public;
revoke execute on function public.mute_alerts(uuid) from anon, authenticated;
grant execute on function public.mute_alerts(uuid) to service_role;

notify pgrst, 'reload schema';

commit;
