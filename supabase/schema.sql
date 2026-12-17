-- Schema pentru recenzii-app. Rulează în Supabase > SQL Editor.
-- Se poate rula din nou oricând (nu șterge date), ca să aplici schimbările.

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
  message text,
  contact text,
  status text not null default 'new' check (status in ('new', 'resolved')),
  created_at timestamptz not null default now()
);

-- Limite (aceleași ca în RatingFlow.tsx): mesaj max 1000 caractere, telefon 9–15 cifre.
-- Le impune mereu submit_feedback (singura cale prin care se scriu mesaj/telefon).
-- Pe tabel se adaugă doar dacă datele existente le respectă deja: un rând vechi
-- care nu le respectă (ex. contact introdus ca email) ar bloca altfel și
-- „Marchează rezolvat” pe acel rând.
alter table public.feedback drop constraint if exists feedback_message_check;
alter table public.feedback drop constraint if exists feedback_contact_check;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'feedback_message_len') then
    if exists (select 1 from public.feedback where char_length(message) > 1000) then
      raise notice 'feedback_message_len nu a fost adăugat: există mesaje > 1000 caractere';
    else
      alter table public.feedback add constraint feedback_message_len
        check (char_length(message) <= 1000);
    end if;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'feedback_contact_phone') then
    if exists (select 1 from public.feedback where contact !~ '^[0-9]{9,15}$') then
      raise notice 'feedback_contact_phone nu a fost adăugat: există contacte care nu sunt telefoane de 9–15 cifre';
    else
      alter table public.feedback add constraint feedback_contact_phone
        check (contact ~ '^[0-9]{9,15}$');
    end if;
  end if;
end $$;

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

-- Pagina publică /r/<slug>: expune doar numele, linkul Google și logoul.
-- logo_url e adăugat de migrations/003_business_logos.sql; îl adăugăm și aici
-- ca fișierul să rămână rulabil de la zero. DROP înainte: tipul returnat s-a schimbat (42P13).
alter table public.businesses add column if not exists logo_url text;
drop function if exists public.public_business(text);
create function public.public_business(p_slug text)
returns table (name text, google_review_url text, logo_url text)
language sql stable security definer set search_path = public as $$
  select b.name, b.google_review_url, b.logo_url from public.businesses b where b.slug = p_slug;
$$;

-- Clienții anonimi trimit nota fără acces direct la tabel.
-- Primul apel creează rândul și îi întoarce id-ul; apelurile cu p_id îl actualizează
-- (aceeași vizită: schimbă nota sau adaugă mesajul), doar în prima oră.
drop function if exists public.submit_feedback(text, int, text, text);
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

  insert into public.feedback (business_id, rating, message, contact)
  values (v_biz, p_rating, v_msg, v_phone)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.public_business(text) from public;
revoke all on function public.submit_feedback(text, int, text, text, uuid) from public;
grant execute on function public.public_business(text) to anon, authenticated;
grant execute on function public.submit_feedback(text, int, text, text, uuid) to anon, authenticated;

-- Rulează și migrările din supabase/migrations/ (003 logouri, 004 funnel, 005 statistici), în ordine.

-- Supabase reîncarcă imediat lista de funcții (altfel API-ul poate vedea încă versiunea veche)
notify pgrst, 'reload schema';
