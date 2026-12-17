-- Phase 1 hardening:
--   1) Google review link: only Google addresses (https). Logo: only this project's business-logos bucket.
--   2) Page addresses (/r/<slug>) are matched without regard to upper/lower case.
--   3) submit_feedback: the message and phone of a visit are set once and then kept; lower
--      per-business ceiling for new ratings; executable by service_role (app/api/feedback).
--   4) track_event: case-insensitive slug (same flood rule as migration 006).
--   5) alert_log: per-business hourly cap for the 1–3★ email alerts (app/api/notify), service_role only.
--   6) Index on businesses.owner_id (every owner query filters on it through RLS).
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.
--
-- ─── BEFORE RUNNING ──────────────────────────────────────────────────────────────────────────
-- A) Replace YOUR_PROJECT_REF below (section 1) with the project ref, the first part of
--    NEXT_PUBLIC_SUPABASE_URL (https://<project-ref>.supabase.co). Edit it only in the SQL Editor:
--    the file in the repo keeps the placeholder.
-- B) Run these read-only pre-checks. Each must return 0 rows; otherwise fix those rows first
--    (the script stops with an error and changes nothing while any of them returns rows):
--
--    -- Google review links the allowlist would reject
--    select id, name, google_review_url from public.businesses
--     where google_review_url is not null
--       and google_review_url !~* '^https://(g\.page|g\.co|([a-z0-9-]+\.)*goo\.gl|([a-z0-9-]+\.)*google\.[a-z]{2,3}(\.[a-z]{2})?)(:[0-9]{1,5})?([/?#][^[:space:]]*)?$';
--
--    -- Logos stored anywhere else than this project's business-logos/<business id>/ folder
--    select id, name, logo_url from public.businesses
--     where logo_url is not null
--       and not starts_with(logo_url, 'https://YOUR_PROJECT_REF.supabase.co/storage/v1/object/public/business-logos/' || id::text || '/');
--
--    -- Page addresses that differ only in upper/lower case
--    select lower(slug), count(*) from public.businesses group by 1 having count(*) > 1;
-- ──────────────────────────────────────────────────────────────────────────────────────────────

begin;

-- 1) Guards first, then the constraints and the case-insensitive unique index.
do $$
declare
  v_ref text := 'YOUR_PROJECT_REF';  -- ← replace (see A above)
  v_google text := '^https://(g\.page|g\.co|([a-z0-9-]+\.)*goo\.gl|([a-z0-9-]+\.)*google\.[a-z]{2,3}(\.[a-z]{2})?)(:[0-9]{1,5})?([/?#][^[:space:]]*)?$';
  v_prefix text;
  n int;
begin
  if v_ref !~ '^[a-z0-9]{10,40}$' then  -- the placeholder (upper case) fails this too
    raise exception 'Migration 009: set v_ref to your Supabase project ref first (nothing was changed)';
  end if;
  v_prefix := 'https://' || v_ref || '.supabase.co/storage/v1/object/public/business-logos/';

  select count(*) into n from public.businesses
   where google_review_url is not null and google_review_url !~* v_google;
  if n > 0 then
    raise exception 'Migration 009: % Google review link(s) are not Google addresses; run pre-check B1 and fix them (nothing was changed)', n;
  end if;

  select count(*) into n from public.businesses
   where logo_url is not null and not starts_with(logo_url, v_prefix || id::text || '/');
  if n > 0 then
    raise exception 'Migration 009: % logo URL(s) are outside %<business id>/; run pre-check B2 (nothing was changed)', n, v_prefix;
  end if;

  select count(*) into n from (select 1 from public.businesses group by lower(slug) having count(*) > 1) d;
  if n > 0 then
    raise exception 'Migration 009: % page address(es) differ only in letter case; run pre-check B3 (nothing was changed)', n;
  end if;

  -- Google review link: https + a Google host (g.page, g.co, goo.gl, maps.app.goo.gl, google.<tld>,
  -- maps.google.com, search.google.com, …). Same pattern as lib/google-review-url.ts. NULL = no link.
  alter table public.businesses drop constraint if exists businesses_google_url_host;
  execute format(
    'alter table public.businesses add constraint businesses_google_url_host check (google_review_url is null or google_review_url ~* %L)',
    v_google);

  -- Logo: only the URL the dashboard writes (LogoEditor: getPublicUrl(<business id>/logo.<ext>) + "?v=…").
  alter table public.businesses drop constraint if exists businesses_logo_url_storage;
  execute format(
    'alter table public.businesses add constraint businesses_logo_url_storage check (logo_url is null or starts_with(logo_url, %L || id::text || %L))',
    v_prefix, '/');
end $$;

-- 2) /r/<slug> is case-insensitive: unique on lower(slug), lookups below use lower() (and this index)
create unique index if not exists businesses_slug_lower_key on public.businesses (lower(slug));

-- 6) Owner queries (RLS: owner_id = auth.uid())
create index if not exists businesses_owner_id_idx on public.businesses (owner_id);

-- Same return type as migration 007, so CREATE OR REPLACE is enough (no 42P13)
create or replace function public.public_business(p_slug text)
returns table (name text, google_review_url text, logo_url text, default_lang text)
language sql stable security definer set search_path = public as $$
  select b.name, b.google_review_url, b.logo_url, b.default_lang
    from public.businesses b where lower(b.slug) = lower(p_slug);
$$;
revoke all on function public.public_business(text) from public;
grant execute on function public.public_business(text) to anon, authenticated;

-- 3) submit_feedback. Behaviour of a visit (same p_id, first hour):
--    - the rating can still be changed;
--    - the message and the phone are saved the first time they are sent and then KEPT: a later,
--      different message or phone is ignored (no error, the call still returns the row id).
--      The customer page shows "Your earlier message is still with the owner" instead of the form,
--      so a visitor never sees this; it only stops repeated edits (each new message = one email).
--    New rows: at most 15 per minute and 150 per hour per business (was 20 / 300), a backstop
--    behind the bot check in app/api/feedback; a busy venue stays far below it.
create or replace function public.submit_feedback(
  p_slug text, p_rating int, p_message text, p_contact text, p_id uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_biz uuid; v_id uuid;
  v_msg text := nullif(trim(p_message), '');
  v_phone text := nullif(trim(p_contact), '');
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'invalid_rating' using errcode = '22023';
  end if;
  if char_length(v_msg) > 1000 then
    raise exception 'message_too_long' using errcode = '22001';
  end if;
  if v_phone is not null and v_phone !~ '^[0-9]{9,15}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if p_slug is null or length(p_slug) > 120 then
    raise exception 'business not found';
  end if;

  select id into v_biz from public.businesses where lower(slug) = lower(p_slug);
  if v_biz is null then raise exception 'business not found'; end if;

  if p_id is not null then
    update public.feedback
       set rating = p_rating,
           message = coalesce(message, v_msg),
           contact = coalesce(contact, v_phone)
     where id = p_id and business_id = v_biz and created_at > now() - interval '1 hour'
    returning id into v_id;
    if v_id is not null then return v_id; end if;
  end if;

  if (select count(*) from public.feedback
       where business_id = v_biz and created_at > now() - interval '1 minute') >= 15
  or (select count(*) from public.feedback
       where business_id = v_biz and created_at > now() - interval '1 hour') >= 150 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.feedback (business_id, rating, message, contact)
  values (v_biz, p_rating, v_msg, v_phone)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_feedback(text, int, text, text, uuid) from public;
-- anon / authenticated stay for now (the old page called the RPC directly); see the FINAL STEP below.
grant execute on function public.submit_feedback(text, int, text, text, uuid) to anon, authenticated, service_role;

-- 4) track_event: case-insensitive slug; floods beyond 120 events/minute per business are dropped
create or replace function public.track_event(p_slug text, p_kind text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_biz uuid;
begin
  if p_kind is null or p_kind not in ('view', 'google_click') then
    raise exception 'invalid_event' using errcode = '22023';
  end if;
  if p_slug is null or length(p_slug) > 120 then return; end if;
  select id into v_biz from public.businesses where lower(slug) = lower(p_slug);
  if v_biz is null then return; end if;  -- unknown slug: silently ignored
  if (select count(*) from public.funnel_events
       where business_id = v_biz and created_at > now() - interval '1 minute') >= 120 then
    return;
  end if;
  insert into public.funnel_events (business_id, kind) values (v_biz, p_kind);
end;
$$;
revoke all on function public.track_event(text, text) from public;
grant execute on function public.track_event(text, text) to anon, authenticated;

-- 5) alert_log: one row per alert email sent (app/api/notify counts the last hour per business).
--    Only ids and a timestamp, no customer data. service_role only: RLS on, no policies.
create table if not exists public.alert_log (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  feedback_id uuid not null unique references public.feedback(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists alert_log_business_created_idx on public.alert_log (business_id, created_at desc);
alter table public.alert_log enable row level security;
revoke all on public.alert_log from public, anon, authenticated;
grant select, insert on public.alert_log to service_role;

notify pgrst, 'reload schema';

commit;

-- ─── FINAL STEP: run LATER, on its own ──────────────────────────────────────────────────────────
-- Only after (1) NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are set in Vercel,
-- (2) a deployment with app/api/feedback is live and (3) a test rating on the live page works.
-- From then on only the server route (service_role) can save ratings; the public key can't.
-- Re-running schema.sql or migration 006 grants anon again: run this line again afterwards.
--
-- revoke execute on function public.submit_feedback(text, int, text, text, uuid) from anon, authenticated;
-- notify pgrst, 'reload schema';
