-- ⚠ DO NOT RE-RUN after 009/011; superseded by supabase/migrations/011_consolidate_and_lock_businesses.sql
--   (re-grants submit_feedback to anon/authenticated and restores the older 20/300 limits, case-sensitive slugs and editable messages). Kept for history / fresh installs only.
--   If it is ever re-run, run 011 again right after it.
-- Hardening after the QA audit (2026-12-17):
--   1) businesses: google_review_url must be https://, name max 80 characters
--   2) feedback: owners may only change `status` (not rating, message, contact or dates)
--   3) submit_feedback: server-side rate limit per business (error 'rate_limited')
--   4) track_event: silently ignores floods per business
-- Run once in Supabase > SQL Editor. Safe to re-run (idempotent).
-- supabase/schema.sql carries the same definitions, so re-running it keeps these changes.

-- 1) Column checks. Old rows are repaired first (http:// → https://, anything else → null,
--    names cut to 80), then the constraints are fully validated. A NOT VALID check would still
--    fire on every later UPDATE of an old row (e.g. changing the logo) and block it.
update public.businesses set google_review_url = trim(google_review_url)
  where google_review_url <> trim(google_review_url);
update public.businesses set google_review_url = regexp_replace(trim(google_review_url), '^http://', 'https://', 'i')
  where google_review_url ~* '^\s*http://';
update public.businesses set google_review_url = null
  where google_review_url is not null and google_review_url !~* '^https://[^[:space:]]+$';
update public.businesses set name = left(name, 80) where char_length(name) > 80;
alter table public.businesses drop constraint if exists businesses_google_url_https;
alter table public.businesses add constraint businesses_google_url_https
  check (google_review_url is null or google_review_url ~* '^https://[^[:space:]]+$');
alter table public.businesses drop constraint if exists businesses_name_len;
alter table public.businesses add constraint businesses_name_len
  check (char_length(name) <= 80);

-- 2) Feedback: column-level privilege. RLS still decides WHICH rows (only your own businesses);
--    the grant decides WHICH columns. WITH CHECK keeps a row from being moved to another business.
revoke update on public.feedback from anon, authenticated;
grant update (status) on public.feedback to authenticated;
drop policy if exists "owner update" on public.feedback;
create policy "owner update" on public.feedback
  for update using (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- 3) submit_feedback with a rate limit on NEW rows: at most 20 per minute and 300 per hour
--    per business. Updates of the same visit (p_id) are not limited. Same signature as before,
--    so CREATE OR REPLACE is enough (no 42P13).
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

  select id into v_biz from public.businesses where slug = p_slug;
  if v_biz is null then raise exception 'business not found'; end if;

  if p_id is not null then
    update public.feedback
       set rating = p_rating,
           message = coalesce(v_msg, message),
           contact = coalesce(v_phone, contact)
     where id = p_id and business_id = v_biz and created_at > now() - interval '1 hour'
    returning id into v_id;
    if v_id is not null then return v_id; end if;
  end if;

  if (select count(*) from public.feedback
       where business_id = v_biz and created_at > now() - interval '1 minute') >= 20
  or (select count(*) from public.feedback
       where business_id = v_biz and created_at > now() - interval '1 hour') >= 300 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;

  insert into public.feedback (business_id, rating, message, contact)
  values (v_biz, p_rating, v_msg, v_phone)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_feedback(text, int, text, text, uuid) from public;
grant execute on function public.submit_feedback(text, int, text, text, uuid) to anon, authenticated;

-- 4) track_event: beyond 120 events per minute per business, new events are dropped silently
--    (metrics must never break the public page).
create or replace function public.track_event(p_slug text, p_kind text)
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
  if (select count(*) from public.funnel_events
       where business_id = v_biz and created_at > now() - interval '1 minute') >= 120 then
    return;
  end if;
  insert into public.funnel_events (business_id, kind) values (v_biz, p_kind);
end;
$$;
revoke all on function public.track_event(text, text) from public;
grant execute on function public.track_event(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
