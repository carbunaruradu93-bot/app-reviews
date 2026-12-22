-- Migration 016 (audit PERF-002): index funnel_events (business_id, created_at desc).
-- Queries that filter a business by time WITHOUT `kind` (business_stats' 7/30-day ranges and trend;
-- the pre-015 track_event cap) could not use funnel_events_business_kind_idx (business_id, kind,
-- created_at) efficiently and walked the business's whole event history. The 3-column index from
-- migration 004 stays (migration 015's per-kind caps use it).
--
-- ⚠ NON-TRANSACTIONAL: CREATE INDEX CONCURRENTLY cannot run inside a transaction block.
--   In Supabase > SQL Editor, paste ONLY the single statement below into a new query and run it on its
--   own (no BEGIN/COMMIT, nothing else in the same run). It does not block inserts while it builds.
--   If it fails half-way it leaves an INVALID index: check with the query below, then
--   `drop index concurrently if exists public.funnel_events_business_created_idx;` and run it again.
--   (On a small table a plain `create index if not exists …` without CONCURRENTLY is also fine:
--   it blocks writes to funnel_events only for the moment it takes to build.)
--
-- READ-ONLY CHECK (before: 0 rows; after: 1 row with indisvalid = true):
--   select c.relname, i.indisvalid, pg_get_indexdef(i.indexrelid)
--     from pg_index i join pg_class c on c.oid = i.indexrelid
--    where c.relname = 'funnel_events_business_created_idx';
--
-- ROLLBACK: drop index concurrently if exists public.funnel_events_business_created_idx;

create index concurrently if not exists funnel_events_business_created_idx
  on public.funnel_events (business_id, created_at desc);
