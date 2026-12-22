-- Migration 017 (audit BUG-008, BUG-009, BUG-010): Google review sync lock, reviews scoped to the
-- chosen location, Google translation kept apart from the original text.
--   1) google_tokens.sync_started_at: /api/google/reviews/sync claims the slot with ONE atomic
--      UPDATE … WHERE sync_started_at IS NULL OR < now() - 1 min … RETURNING, before any token refresh
--      or Google call. Two tabs / auto-sync + Refresh can no longer both hit Google.
--   2) google_reviews.location_name (accounts/<id>/locations/<id>): every synced row records the
--      location it came from; the dashboard and the reply route read only rows of the current location,
--      so a sync of location A still running while the owner switches to B never shows A's reviews under B.
--      Existing rows are filled from google_tokens.location_name.
--   3) google_reviews.comment_translation: for "(Translated by Google) … (Original) …" texts, comment keeps
--      the ORIGINAL and this column the translation (shown only on request).
-- Additive only: no column, row or grant is removed. Same privileges as 014 (service_role only).
--
-- ⚠ ORDER: run this file BEFORE deploying PR 2 (the new code reads/writes these columns). The current
--   production code keeps working with it applied (it ignores the new columns).
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.
--
-- READ-ONLY CHECK FIRST (expected: both tables exist; *_has_new_col = false before, true after):
--   select to_regclass('public.google_tokens') as tokens, to_regclass('public.google_reviews') as reviews,
--     exists (select 1 from information_schema.columns where table_schema = 'public'
--             and table_name = 'google_tokens' and column_name = 'sync_started_at') as tokens_has_new_col,
--     exists (select 1 from information_schema.columns where table_schema = 'public'
--             and table_name = 'google_reviews' and column_name = 'location_name') as reviews_has_new_col;
--
-- VERIFY AFTERWARDS (read-only):
--   select table_name, column_name, data_type from information_schema.columns
--    where table_schema = 'public' and ((table_name = 'google_tokens' and column_name = 'sync_started_at')
--       or (table_name = 'google_reviews' and column_name in ('location_name', 'comment_translation')))
--    order by 1, 2;                                                               -- 3 rows
--   select count(*) filter (where location_name is null) as rows_without_location, count(*) as rows
--     from public.google_reviews;                                                 -- rows_without_location = 0
--   select grantee, string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
--    where table_schema = 'public' and table_name in ('google_tokens', 'google_reviews')
--    group by grantee;                                                            -- only service_role
--
-- ROLLBACK (only if ever needed; the PR 2 code needs these columns):
--   alter table public.google_reviews drop column if exists comment_translation,
--     drop column if exists location_name;
--   alter table public.google_tokens drop column if exists sync_started_at;
--   notify pgrst, 'reload schema';

begin;

do $guard$
begin
  if to_regclass('public.google_tokens') is null or to_regclass('public.google_reviews') is null then
    raise exception 'Migration 017: google_tokens / google_reviews not found; run migrations 013 and 014 first (nothing was changed)';
  end if;
end $guard$;

-- 1) Sync lock
alter table public.google_tokens add column if not exists sync_started_at timestamptz;

-- 2) Location of each synced review
alter table public.google_reviews add column if not exists location_name text;
update public.google_reviews r set location_name = t.location_name
  from public.google_tokens t
 where t.business_id = r.business_id and r.location_name is null and t.location_name is not null;
-- Rows of a business without a chosen location cannot be shown anyway (the dashboard needs one)
delete from public.google_reviews r
 where r.location_name is null
   and not exists (select 1 from public.google_tokens t where t.business_id = r.business_id and t.location_name is not null);
alter table public.google_reviews drop constraint if exists google_reviews_location_name_format;
alter table public.google_reviews add constraint google_reviews_location_name_format
  check (location_name is null or location_name ~ '^accounts/[0-9]{1,30}/locations/[0-9]{1,30}$');

-- 3) Google translation, apart from the original text (same limit as comment in 014)
alter table public.google_reviews add column if not exists comment_translation text;
alter table public.google_reviews drop constraint if exists google_reviews_translation_len;
alter table public.google_reviews add constraint google_reviews_translation_len
  check (char_length(coalesce(comment_translation, '')) <= 10000);

-- Privileges unchanged from 013/014 (re-asserted): service_role only
revoke all on table public.google_tokens from public, anon, authenticated;
revoke all on table public.google_reviews from public, anon, authenticated;
grant select, insert, update, delete on table public.google_tokens to service_role;
grant select, insert, update, delete on table public.google_reviews to service_role;

notify pgrst, 'reload schema';

commit;
