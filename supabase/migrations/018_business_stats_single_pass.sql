-- Migration 018 (audit PERF-004): business_stats in a bounded number of passes, same JSON output.
-- Before: the 3 ranges × 5 counters were separate subqueries over the business's whole history, and
-- the 14-day trend ran 14 per-day subqueries with a non-sargable (created_at at time zone …)::date = d.
-- Now:
--   * ranges 7 / 30 / all: ONE pass over funnel_events and ONE over feedback for the business, with
--     FILTER (where created_at >= now() - 7/30 days) per counter. The all-time numbers still need the
--     whole history (no rollup table yet; see ROADMAP), but it is read once instead of ~20 times;
--   * daily trend: ONE GROUP BY per table over an index range (created_at >= local midnight 13 days ago,
--     Europe/Bucharest), using funnel_events_business_kind_idx / feedback (business_id, created_at desc).
-- Output identical to migration 005 / schema.sql: { ranges: { "7" | "30" | "all": { scans, google,
-- ratings, private, dist[1★..5★] } }, daily: [14 × { d: YYYY-MM-DD, scans, ratings }] oldest first }.
-- Same signature and owner check (SECURITY DEFINER, auth.uid() must own the business), authenticated only.
-- No deploy order. schema.sql carries the same body (re-running it keeps this version).
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.
--
-- READ-ONLY CHECK FIRST (expected: one row business_stats(uuid), prosecdef = true):
--   select oid::regprocedure, prosecdef from pg_proc where oid = to_regprocedure('public.business_stats(uuid)');
--
-- VERIFY AFTERWARDS: open /dashboard → "Results" shows the same numbers as before; or read-only:
--   select position('v_day0' in prosrc) > 0 as single_pass from pg_proc
--    where oid = to_regprocedure('public.business_stats(uuid)');                 -- true
--   select has_function_privilege('anon', 'public.business_stats(uuid)', 'execute') as anon_can,     -- false
--          has_function_privilege('authenticated', 'public.business_stats(uuid)', 'execute') as auth_can; -- true
--
-- ROLLBACK: re-run supabase/migrations/005_business_stats.sql (previous body, same output).

begin;

do $guard$
begin
  if to_regclass('public.funnel_events') is null or to_regclass('public.feedback') is null then
    raise exception 'Migration 018: funnel_events / feedback not found (nothing was changed)';
  end if;
end $guard$;

create or replace function public.business_stats(p_business_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_now   timestamptz := now();
  v_today date := (v_now at time zone 'Europe/Bucharest')::date;
  -- local midnight (Europe/Bucharest) of the first day of the 14-day trend
  v_day0  timestamptz := ((v_today - 13)::timestamp at time zone 'Europe/Bucharest');
  v_7     timestamptz := v_now - interval '7 days';
  v_30    timestamptz := v_now - interval '30 days';
  e record;
  f record;
  v_daily jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b where b.id = p_business_id and b.owner_id = auth.uid()
  ) then
    raise exception 'not_found' using errcode = '42501';
  end if;

  select
    count(*) filter (where kind = 'view')                              as s_all,
    count(*) filter (where kind = 'view' and created_at >= v_30)        as s_30,
    count(*) filter (where kind = 'view' and created_at >= v_7)         as s_7,
    count(*) filter (where kind = 'google_click')                       as g_all,
    count(*) filter (where kind = 'google_click' and created_at >= v_30) as g_30,
    count(*) filter (where kind = 'google_click' and created_at >= v_7)  as g_7
    into e
    from public.funnel_events where business_id = p_business_id;

  select
    count(*) as r_all,
    count(*) filter (where created_at >= v_30) as r_30,
    count(*) filter (where created_at >= v_7)  as r_7,
    count(*) filter (where rating <= 3 and message is not null) as p_all,
    count(*) filter (where rating <= 3 and message is not null and created_at >= v_30) as p_30,
    count(*) filter (where rating <= 3 and message is not null and created_at >= v_7)  as p_7,
    count(*) filter (where rating = 1) as d1_all, count(*) filter (where rating = 2) as d2_all,
    count(*) filter (where rating = 3) as d3_all, count(*) filter (where rating = 4) as d4_all,
    count(*) filter (where rating = 5) as d5_all,
    count(*) filter (where rating = 1 and created_at >= v_30) as d1_30, count(*) filter (where rating = 2 and created_at >= v_30) as d2_30,
    count(*) filter (where rating = 3 and created_at >= v_30) as d3_30, count(*) filter (where rating = 4 and created_at >= v_30) as d4_30,
    count(*) filter (where rating = 5 and created_at >= v_30) as d5_30,
    count(*) filter (where rating = 1 and created_at >= v_7) as d1_7, count(*) filter (where rating = 2 and created_at >= v_7) as d2_7,
    count(*) filter (where rating = 3 and created_at >= v_7) as d3_7, count(*) filter (where rating = 4 and created_at >= v_7) as d4_7,
    count(*) filter (where rating = 5 and created_at >= v_7) as d5_7
    into f
    from public.feedback where business_id = p_business_id;

  with
  days as (select (v_today - g)::date as d from generate_series(13, 0, -1) g),
  ev as (
    select (created_at at time zone 'Europe/Bucharest')::date as d, count(*) as n
      from public.funnel_events
     where business_id = p_business_id and kind = 'view' and created_at >= v_day0
     group by 1),
  fb as (
    select (created_at at time zone 'Europe/Bucharest')::date as d, count(*) as n
      from public.feedback
     where business_id = p_business_id and created_at >= v_day0
     group by 1)
  select jsonb_agg(jsonb_build_object(
      'd', to_char(days.d, 'YYYY-MM-DD'),
      'scans', coalesce(ev.n, 0),
      'ratings', coalesce(fb.n, 0)
    ) order by days.d)
    into v_daily
    from days left join ev on ev.d = days.d left join fb on fb.d = days.d;

  return jsonb_build_object(
    'ranges', jsonb_build_object(
      '7',   jsonb_build_object('scans', e.s_7,   'google', e.g_7,   'ratings', f.r_7,   'private', f.p_7,
                                'dist', jsonb_build_array(f.d1_7, f.d2_7, f.d3_7, f.d4_7, f.d5_7)),
      '30',  jsonb_build_object('scans', e.s_30,  'google', e.g_30,  'ratings', f.r_30,  'private', f.p_30,
                                'dist', jsonb_build_array(f.d1_30, f.d2_30, f.d3_30, f.d4_30, f.d5_30)),
      'all', jsonb_build_object('scans', e.s_all, 'google', e.g_all, 'ratings', f.r_all, 'private', f.p_all,
                                'dist', jsonb_build_array(f.d1_all, f.d2_all, f.d3_all, f.d4_all, f.d5_all))),
    'daily', v_daily);
end;
$$;

revoke execute on function public.business_stats(uuid) from public, anon;
grant execute on function public.business_stats(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
