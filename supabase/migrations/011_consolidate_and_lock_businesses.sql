-- Migration 011: consolidate the public RPCs and lock down public.businesses.
--   F08) Re-asserts the CURRENT definitions of public_business, submit_feedback and track_event
--        (identical to migration 009: case-insensitive lower(slug), 15/min + 150/h new-row limit,
--        message/phone set once per visit, 120/min funnel flood rule, search_path = public) and
--        revokes submit_feedback from anon/authenticated (009's FINAL STEP, now part of a migration).
--        Re-running an OLDER file (schema.sql, 003, 004, 006, 007) can undo some of this:
--        run this file again afterwards. It is the last word on these three functions.
--   F14) Owners may UPDATE only the columns the dashboard writes:
--        google_review_url (GoogleLinkEditor), logo_url (LogoEditor), default_lang (PageLangSetting).
--        id, owner_id, slug, name and created_at can no longer be changed through the API.
--        Slug format CHECK (same pattern as lib/slug.ts), one business per owner (pilot guard).
--   BUG-04) Google review link: tighter allowlist (same pattern as lib/google-review-url.ts),
--        max 500 characters. Replaces businesses_google_url_host from migration 009.
--   +) Indexes on the alert_failures foreign keys (cascading deletes from feedback / businesses).
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.
--
-- BEFORE RUNNING: run the read-only pre-flight queries (see the PR / session notes). The guard in
-- step 0 repeats them and stops with an error, changing nothing, while any existing row would fail.
--
-- ROLLBACK (only if ever needed; run in one transaction, then notify pgrst):
--   alter table public.businesses drop constraint if exists businesses_google_url_allowlist;
--   alter table public.businesses drop constraint if exists businesses_slug_format;
--   alter table public.businesses drop constraint if exists businesses_owner_id_key;
--   grant update on public.businesses to authenticated;          -- back to table-wide UPDATE
--   -- 009's looser Google check, if wanted again: re-run section 1 of migration 009.
--   -- submit_feedback stays service_role only (do NOT re-grant anon: /api/feedback is the only path).

begin;

-- 0) Guards: existing rows must already satisfy the new checks (otherwise: fix them first).
do $guard$
declare n int;
begin
  select count(*) into n from public.businesses
   where google_review_url is not null
     and not (char_length(google_review_url) <= 500
              and google_review_url ~* $re$^(?!.*(/\.|%2e))https://(g\.page/(r/[A-Za-z0-9_-]+(/review)?|[A-Za-z0-9_-]+/review)/?|g\.co/kgs/[A-Za-z0-9_-]+/?|maps\.app\.goo\.gl/[A-Za-z0-9_-]+/?|goo\.gl/maps/[A-Za-z0-9_-]+/?|search\.google\.com/local/writereview\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*|(www\.|maps\.)?google\.(com|ro|de|fr|it|es|hu|bg|nl|pl|at|be|ch|cz|sk|si|hr|rs|md|gr|pt|ie|dk|se|no|fi|ee|lv|lt|lu|ca|ru|ua|co\.uk|com\.au|co\.nz|co\.za|co\.in|co\.il|co\.jp|com\.br|com\.mx|com\.ar|com\.tr|com\.cy)/maps(/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)?|maps\.google\.(com|ro|de|fr|it|es|hu|bg|nl|pl|at|be|ch|cz|sk|si|hr|rs|md|gr|pt|ie|dk|se|no|fi|ee|lv|lt|lu|ca|ru|ua|co\.uk|com\.au|co\.nz|co\.za|co\.in|co\.il|co\.jp|com\.br|com\.mx|com\.ar|com\.tr|com\.cy)/?)(\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?(#[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?$$re$);
  if n > 0 then
    raise exception 'Migration 011: % Google review link(s) fail the new allowlist; run pre-flight P1 and fix them (nothing was changed)', n;
  end if;

  select count(*) into n from public.businesses where slug !~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$';
  if n > 0 then
    raise exception 'Migration 011: % slug(s) fail the format check; run pre-flight P2 (nothing was changed)', n;
  end if;

  select count(*) into n from (select 1 from public.businesses group by owner_id having count(*) > 1) d;
  if n > 0 then
    raise exception 'Migration 011: % owner(s) have more than one business; run pre-flight P3 (nothing was changed)', n;
  end if;
end $guard$;

-- 1) BUG-04: Google review link allowlist. https only, ≤ 500 characters, only these forms:
--    g.page/r/<id>[/review], g.page/<name>/review, g.co/kgs/<id>, maps.app.goo.gl/<id>, goo.gl/maps/<id>,
--    search.google.com/local/writereview?…, [www.|maps.]google.<tld>/maps…, maps.google.<tld>/?…
--    <tld> is an explicit list (google.biz.ng / google.xyz.ab are rejected). No /url, /amp, /search,
--    no "/." or "%2e" (dot segments), no user:pass@, no port, ASCII URL characters only. NULL = no link.
--    Pattern copied character for character from lib/google-review-url.ts (tests compare them).
alter table public.businesses drop constraint if exists businesses_google_url_host;       -- 009
alter table public.businesses drop constraint if exists businesses_google_url_allowlist;  -- re-run
alter table public.businesses add constraint businesses_google_url_allowlist check (
  google_review_url is null or (
    char_length(google_review_url) <= 500
    and google_review_url ~* $re$^(?!.*(/\.|%2e))https://(g\.page/(r/[A-Za-z0-9_-]+(/review)?|[A-Za-z0-9_-]+/review)/?|g\.co/kgs/[A-Za-z0-9_-]+/?|maps\.app\.goo\.gl/[A-Za-z0-9_-]+/?|goo\.gl/maps/[A-Za-z0-9_-]+/?|search\.google\.com/local/writereview\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*|(www\.|maps\.)?google\.(com|ro|de|fr|it|es|hu|bg|nl|pl|at|be|ch|cz|sk|si|hr|rs|md|gr|pt|ie|dk|se|no|fi|ee|lv|lt|lu|ca|ru|ua|co\.uk|com\.au|co\.nz|co\.za|co\.in|co\.il|co\.jp|com\.br|com\.mx|com\.ar|com\.tr|com\.cy)/maps(/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)?|maps\.google\.(com|ro|de|fr|it|es|hu|bg|nl|pl|at|be|ch|cz|sk|si|hr|rs|md|gr|pt|ie|dk|se|no|fi|ee|lv|lt|lu|ca|ru|ua|co\.uk|com\.au|co\.nz|co\.za|co\.in|co\.il|co\.jp|com\.br|com\.mx|com\.ar|com\.tr|com\.cy)/?)(\?[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?(#[A-Za-z0-9._~!$&'()*+,;=:@%/?-]*)?$$re$));

-- 2) F14: slug format = what lib/slug.ts generates (<name>-<4 chars>): lower-case a-z, 0-9 and "-",
--    3–60 characters, no "-" at either end. Upper-case slugs are rejected (lookups use lower() anyway).
alter table public.businesses drop constraint if exists businesses_slug_format;
alter table public.businesses add constraint businesses_slug_format
  check (slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$');

-- 3) F14: one business per owner. PILOT GUARD: the dashboard shows only the first business of a
--    user, and a double-tab onboarding could otherwise create two. Drop this constraint when
--    multi-location support lands (Phase 2):
--      alter table public.businesses drop constraint businesses_owner_id_key;
--    (businesses_owner_id_idx from 009 stays for that day; it is redundant while this exists.)
alter table public.businesses drop constraint if exists businesses_owner_id_key;
alter table public.businesses add constraint businesses_owner_id_key unique (owner_id);

-- 4) F14: column-level UPDATE. RLS ("owner update") still decides WHICH rows; the grant decides
--    WHICH columns. REVOKE of the table privilege also clears any older column grants.
--    Excluded on purpose: id, owner_id, slug (printed QR codes point at it), name (no rename UI yet:
--    add it here when one ships), created_at.
revoke update on public.businesses from anon, authenticated;
grant update (google_review_url, logo_url, default_lang) on public.businesses to authenticated;

-- 5) F08: the three public RPCs, exactly as in migration 009.
--    DROP + CREATE for public_business: an older file (003) may have left a different return type,
--    which CREATE OR REPLACE cannot change (42P13). Nothing depends on it; grants are set again below.
drop function if exists public.public_business(text);
create function public.public_business(p_slug text)
returns table (name text, google_review_url text, logo_url text, default_lang text)
language sql stable security definer set search_path = public as $$
  select b.name, b.google_review_url, b.logo_url, b.default_lang
    from public.businesses b where lower(b.slug) = lower(p_slug);
$$;
revoke all on function public.public_business(text) from public;
grant execute on function public.public_business(text) to anon, authenticated;

-- Old 4-argument versions (pre-schema.sql) must not survive with an anon grant
drop function if exists public.submit_feedback(text, int, text, text);
drop function if exists public.submit_feedback(text, smallint, text, text);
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
-- Only the server route app/api/feedback (service_role) saves ratings
revoke all on function public.submit_feedback(text, int, text, text, uuid) from public;
revoke execute on function public.submit_feedback(text, int, text, text, uuid) from anon, authenticated;
grant execute on function public.submit_feedback(text, int, text, text, uuid) to service_role;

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
-- anon/authenticated stay until app/api/track (service_role) is live; migration 012 then revokes them.
grant execute on function public.track_event(text, text) to anon, authenticated, service_role;

-- 6) alert_failures (010): index its foreign keys, so deleting a feedback row (owner Delete) or a
--    business does not scan the whole table for the cascade. alert_log is already covered
--    (unique feedback_id; (business_id, created_at) index).
create index if not exists alert_failures_feedback_id_idx on public.alert_failures (feedback_id);
create index if not exists alert_failures_business_id_idx on public.alert_failures (business_id);

notify pgrst, 'reload schema';

commit;
