-- ⚠ RUN ONLY AFTER Vercel deploy with /api/track is live
--   (and a test visit to /r/<slug> shows the view / Google click counted in the dashboard Results).
--   Before that deploy, the live page still calls track_event from the browser with the public key:
--   running this first would silently stop counting scans and Google review clicks.
--
-- Migration 012 (F07): funnel events only through the server route app/api/track (service_role).
--   1) track_event: execute for service_role only (revoked from anon / authenticated / public).
--   2) funnel_events: no direct table access for anon; this file leaves authenticated at most SELECT,
--      which RLS ("owner select", migration 004) limits to the owner's own rows. Writes happen only
--      inside track_event (SECURITY DEFINER). The dashboard reads the numbers through business_stats (005).
--      Production (verified 2026-12-18) is stricter: authenticated has no privileges on funnel_events
--      at all, and nothing in the app reads it directly. Both states are fine; this file never grants.
-- Requires migration 011 (track_event as defined there). Safe to re-run. One transaction.
--
-- Re-running 004, 006, 009 or 011 grants track_event to anon again: run this file again afterwards.
--
-- ROLLBACK (only if the deploy with /api/track has to be reverted to a version that calls the
-- RPC from the browser):
--   grant execute on function public.track_event(text, text) to anon, authenticated;
--   notify pgrst, 'reload schema';

begin;

-- 0) Guard: the function must exist with the expected signature (011 / 009).
do $guard$
begin
  if to_regprocedure('public.track_event(text, text)') is null then
    raise exception 'Migration 012: public.track_event(text, text) not found; run migration 011 first (nothing was changed)';
  end if;
end $guard$;

-- 1) track_event: service_role only
revoke all on function public.track_event(text, text) from public;
revoke execute on function public.track_event(text, text) from anon, authenticated;
grant execute on function public.track_event(text, text) to service_role;

-- 2) funnel_events: defence in depth (RLS already blocks rows; this removes the privileges too)
revoke all on public.funnel_events from anon;
revoke insert, update, delete, truncate, references, trigger on public.funnel_events from authenticated;

notify pgrst, 'reload schema';

commit;
