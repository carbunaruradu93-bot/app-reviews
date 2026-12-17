-- Impact & Statistics: one read-only RPC that returns everything the dashboard
-- section needs in a single round trip (no extra tables, reuses funnel_events + feedback).
--   ranges.{7,30,all}: scans, google clicks, ratings, private feedback, star distribution
--   daily: last 14 calendar days (Europe/Bucharest) with scans and ratings per day
-- Run once in Supabase > SQL Editor. Safe to re-run (idempotent).
--
-- SECURITY DEFINER: the function reads funnel_events / feedback itself, so clients
-- never need direct read access to funnel_events. Because it bypasses RLS, the owner
-- check below is the guard: it only answers for a business owned by auth.uid().
-- Only signed-in users may call it (revoked from PUBLIC and anon).

drop function if exists public.business_stats(uuid);
create function public.business_stats(p_business_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Europe/Bucharest')::date;
  v_out jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b where b.id = p_business_id and b.owner_id = auth.uid()
  ) then
    raise exception 'not_found' using errcode = '42501';
  end if;

  with
  r(k, since) as (values
    ('7',   now() - interval '7 days'),
    ('30',  now() - interval '30 days'),
    ('all', '-infinity'::timestamptz)),
  ev as (select e.kind, e.created_at from public.funnel_events e where e.business_id = p_business_id),
  fb as (select f.rating, f.message, f.created_at from public.feedback f where f.business_id = p_business_id),
  days as (select (v_today - g)::date as d from generate_series(13, 0, -1) g)
  select jsonb_build_object(
    'ranges', (select jsonb_object_agg(r.k, jsonb_build_object(
        'scans',   (select count(*) from ev where ev.kind = 'view' and ev.created_at >= r.since),
        'google',  (select count(*) from ev where ev.kind = 'google_click' and ev.created_at >= r.since),
        'ratings', (select count(*) from fb where fb.created_at >= r.since),
        'private', (select count(*) from fb where fb.created_at >= r.since and fb.rating <= 3 and fb.message is not null),
        'dist',    (select jsonb_build_array(
                      count(*) filter (where fb.rating = 1), count(*) filter (where fb.rating = 2),
                      count(*) filter (where fb.rating = 3), count(*) filter (where fb.rating = 4),
                      count(*) filter (where fb.rating = 5))
                    from fb where fb.created_at >= r.since)
      )) from r),
    'daily', (select jsonb_agg(jsonb_build_object(
        'd', to_char(days.d, 'YYYY-MM-DD'),
        'scans',   (select count(*) from ev where ev.kind = 'view'
                      and (ev.created_at at time zone 'Europe/Bucharest')::date = days.d),
        'ratings', (select count(*) from fb
                      where (fb.created_at at time zone 'Europe/Bucharest')::date = days.d)
      ) order by days.d) from days)
  ) into v_out;

  return v_out;
end;
$$;

revoke execute on function public.business_stats(uuid) from public, anon;
grant execute on function public.business_stats(uuid) to authenticated;

notify pgrst, 'reload schema';
