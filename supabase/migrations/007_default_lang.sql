-- ⚠ DO NOT RE-RUN after 009/011; superseded by supabase/migrations/011_consolidate_and_lock_businesses.sql
--   (recreates public_business with a case-sensitive slug lookup). Kept for history / fresh installs only.
--   If it is ever re-run, run 011 again right after it.
-- Customer page language: each business can choose the language of its public page
-- (/r/<slug>). NULL = automatic (the visitor's browser language, English otherwise).
-- A visitor who picks EN/RO on the page keeps their own choice.
-- Run once in Supabase > SQL Editor. Safe to re-run (idempotent).
-- supabase/schema.sql carries the same definitions.

alter table public.businesses add column if not exists default_lang text;
alter table public.businesses drop constraint if exists businesses_default_lang_check;
alter table public.businesses add constraint businesses_default_lang_check
  check (default_lang is null or default_lang in ('en', 'ro'));

-- public_business() now also returns default_lang. The return type changes,
-- so the old function must be dropped first (otherwise error 42P13).
drop function if exists public.public_business(text);
create function public.public_business(p_slug text)
returns table (name text, google_review_url text, logo_url text, default_lang text)
language sql stable security definer set search_path = public as $$
  select b.name, b.google_review_url, b.logo_url, b.default_lang from public.businesses b where b.slug = p_slug;
$$;
revoke all on function public.public_business(text) from public;
grant execute on function public.public_business(text) to anon, authenticated;

notify pgrst, 'reload schema';
