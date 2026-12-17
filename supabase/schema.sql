-- Schema pentru recenzii-app. Rulează o dată în Supabase > SQL Editor.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  slug text not null unique,
  google_review_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  message text check (length(message) <= 2000),
  contact text check (length(contact) <= 200),
  status text not null default 'new' check (status in ('new', 'resolved')),
  created_at timestamptz not null default now()
);

create index if not exists feedback_business_created_idx
  on public.feedback (business_id, created_at desc);

alter table public.businesses enable row level security;
alter table public.feedback enable row level security;

-- Proprietarul își vede și își editează doar afacerile lui
drop policy if exists "owner select" on public.businesses;
create policy "owner select" on public.businesses
  for select using (owner_id = auth.uid());
drop policy if exists "owner insert" on public.businesses;
create policy "owner insert" on public.businesses
  for insert with check (owner_id = auth.uid());
drop policy if exists "owner update" on public.businesses;
create policy "owner update" on public.businesses
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Proprietarul vede și marchează feedbackul afacerilor lui
drop policy if exists "owner select" on public.feedback;
create policy "owner select" on public.feedback
  for select using (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists "owner update" on public.feedback;
create policy "owner update" on public.feedback
  for update using (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- Pagina publică /r/<slug>: expune doar numele și linkul Google
create or replace function public.public_business(p_slug text)
returns table (name text, google_review_url text)
language sql stable security definer set search_path = public as $$
  select b.name, b.google_review_url from public.businesses b where b.slug = p_slug;
$$;

-- Clienții anonimi trimit nota fără acces direct la tabel
create or replace function public.submit_feedback(
  p_slug text, p_rating int, p_message text, p_contact text)
returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.businesses where slug = p_slug;
  if v_id is null then raise exception 'business not found'; end if;
  insert into public.feedback (business_id, rating, message, contact)
  values (v_id, p_rating, nullif(trim(p_message), ''), nullif(trim(p_contact), ''));
end;
$$;

revoke all on function public.public_business(text) from public;
revoke all on function public.submit_feedback(text, int, text, text) from public;
grant execute on function public.public_business(text) to anon, authenticated;
grant execute on function public.submit_feedback(text, int, text, text) to anon, authenticated;
