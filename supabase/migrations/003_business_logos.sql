-- ⚠ DO NOT RE-RUN after 009/011; superseded by supabase/migrations/011_consolidate_and_lock_businesses.sql
--   (recreates public_business with a case-sensitive slug lookup and without default_lang). Kept for history / fresh installs only.
--   If it is ever re-run, run 011 again right after it.
-- Business logos: column, public_business() with logo_url, Storage bucket + policies.
-- Run once in Supabase > SQL Editor. Safe to re-run (idempotent).

-- 1) Column. Only http(s) URLs are accepted (no javascript:/data: values).
alter table public.businesses add column if not exists logo_url text;
alter table public.businesses drop constraint if exists businesses_logo_url_http;
alter table public.businesses add constraint businesses_logo_url_http
  check (logo_url is null or logo_url ~* '^https?://') not valid;

-- 2) public_business() now also returns logo_url. The return type changes,
--    so the old function must be dropped first (otherwise error 42P13).
drop function if exists public.public_business(text);
create function public.public_business(p_slug text)
returns table (name text, google_review_url text, logo_url text)
language sql stable security definer set search_path = public as $$
  select b.name, b.google_review_url, b.logo_url from public.businesses b where b.slug = p_slug;
$$;
revoke all on function public.public_business(text) from public;
grant execute on function public.public_business(text) to anon, authenticated;

-- 3) Public bucket: anyone can view logos through their public URL.
--    Server-side limits: 2 MB, PNG / JPEG / WebP only (no SVG).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 4) Files live at business-logos/<business_id>/logo.<ext>. A signed-in user can
--    only list, upload, overwrite or delete files in the folder of a business they own.
--    Note: "objects.name" must be qualified, otherwise it resolves to businesses.name.
drop policy if exists "business-logos owner select" on storage.objects;
create policy "business-logos owner select" on storage.objects
  for select to authenticated
  using (bucket_id = 'business-logos' and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(objects.name))[1] and b.owner_id = auth.uid()));

drop policy if exists "business-logos owner insert" on storage.objects;
create policy "business-logos owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'business-logos' and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(objects.name))[1] and b.owner_id = auth.uid()));

drop policy if exists "business-logos owner update" on storage.objects;
create policy "business-logos owner update" on storage.objects
  for update to authenticated
  using (bucket_id = 'business-logos' and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(objects.name))[1] and b.owner_id = auth.uid()))
  with check (bucket_id = 'business-logos' and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(objects.name))[1] and b.owner_id = auth.uid()));

drop policy if exists "business-logos owner delete" on storage.objects;
create policy "business-logos owner delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'business-logos' and exists (
    select 1 from public.businesses b
    where b.id::text = (storage.foldername(objects.name))[1] and b.owner_id = auth.uid()));

notify pgrst, 'reload schema';
