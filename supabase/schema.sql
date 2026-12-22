-- Schema pentru e-Kudos (aplicația de recenzii). Rulează în Supabase > SQL Editor.
-- Se poate rula din nou oricând (nu șterge date), ca să aplici schimbările.
--
-- BAZA, nu starea finală. Proiect nou: rulează acest fișier, apoi migrările 003–011 în ordine, deploy, apoi 012.
-- Migrarea 011 (supabase/migrations/011_consolidate_and_lock_businesses.sql) are ultimul cuvânt pentru
-- public_business / submit_feedback / track_event, coloanele pe care proprietarul le poate modifica,
-- formatul slug-ului, o afacere pe cont și lista linkurilor Google. După ce rulezi din nou acest fișier
-- (sau 003 / 004 / 006 / 007) pe un proiect existent, rulează din nou 011.
-- Migrarea 012 (după deploy-ul cu app/api/track) lasă track_event doar pentru service_role; după
-- 004 / 006 / 009 / 011 rulate din nou, rulează și 012 din nou. Acest fișier nu dă execute pe
-- submit_feedback / track_event lui anon (doar public_business e public).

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
-- Doar coloana `status` poate fi modificată de proprietar (privilegiu pe coloană, migrarea 006)
drop policy if exists "owner update" on public.feedback;
create policy "owner update" on public.feedback
  for update using (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
revoke update on public.feedback from anon, authenticated;
grant update (status) on public.feedback to authenticated;
-- Proprietarul poate șterge feedbackul afacerilor lui (migrarea 010), ex. la o cerere GDPR de ștergere
drop policy if exists "owner delete" on public.feedback;
create policy "owner delete" on public.feedback
  for delete to authenticated
  using (exists (
    select 1 from public.businesses b where b.id = business_id and b.owner_id = auth.uid()));
revoke delete on public.feedback from anon;
grant delete on public.feedback to authenticated;

-- Alertele e-mail (app/api/notify) citesc afacerea cu service role: doar citire (migrarea 008)
grant usage on schema public to service_role;
grant select on public.businesses to service_role;

-- Link Google doar https://, nume max 80 caractere (migrarea 006). Întâi reparăm rândurile vechi
-- (http:// → https://, alte valori → null, nume tăiat la 80), apoi constrângerea se validează complet:
-- un CHECK „not valid” ar bloca altfel orice UPDATE ulterior pe un rând vechi (ex. schimbarea logoului).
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

-- Pagina publică /r/<slug>: expune doar numele, linkul Google, logoul și limba paginii.
-- logo_url (migrarea 003) și default_lang (migrarea 007) se adaugă și aici, ca fișierul
-- să rămână rulabil de la zero. default_lang: null = automat (limba browserului), altfel 'en' / 'ro'.
-- DROP înainte: tipul returnat s-a schimbat (42P13).
alter table public.businesses add column if not exists logo_url text;
alter table public.businesses add column if not exists default_lang text;
alter table public.businesses drop constraint if exists businesses_default_lang_check;
alter table public.businesses add constraint businesses_default_lang_check
  check (default_lang is null or default_lang in ('en', 'ro'));
drop function if exists public.public_business(text);
create function public.public_business(p_slug text)
returns table (name text, google_review_url text, logo_url text, default_lang text)
language sql stable security definer set search_path = public as $$
  select b.name, b.google_review_url, b.logo_url, b.default_lang
    from public.businesses b where lower(b.slug) = lower(p_slug);
$$;

-- Clienții anonimi trimit nota fără acces direct la tabel.
-- Primul apel creează rândul și îi întoarce id-ul; apelurile cu p_id îl actualizează
-- (aceeași vizită: schimbă nota sau adaugă mesajul), doar în prima oră.
-- Versiunile vechi (fără p_id) se șterg: aplicația trimite mereu p_id, deci apelează doar varianta cu 5 argumente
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

revoke all on function public.public_business(text) from public;
revoke all on function public.submit_feedback(text, int, text, text, uuid) from public;
grant execute on function public.public_business(text) to anon, authenticated;
-- Doar ruta app/api/feedback (service_role) salvează note (migrările 009 și 011); anon / authenticated NU.
revoke execute on function public.submit_feedback(text, int, text, text, uuid) from anon, authenticated;
grant execute on function public.submit_feedback(text, int, text, text, uuid) to service_role;

-- Statistici pentru dashboard (identic cu migrations/018_business_stats_single_pass.sql; rezultat ca în 005).
-- SECURITY DEFINER cu verificare explicită a proprietarului; doar utilizatori autentificați.
-- Corpul plpgsql nu e validat la creare, deci merge chiar dacă funnel_events (004) nu există încă.
drop function if exists public.business_stats(uuid);
create function public.business_stats(p_business_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_now   timestamptz := now();
  v_today date := (v_now at time zone 'Europe/Bucharest')::date;
  -- local midnight (Europe/Bucharest) of the first day of the 14-day trend
  v_day0  timestamptz := ((v_today - 13)::timestamp at time zone 'Europe/Bucharest');
  v_7     timestamptz := v_now - interval '7 days';
  v_30    timestamptz := v_now - interval '30 days';
  e record;
  f record;
  v_daily jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.businesses b where b.id = p_business_id and b.owner_id = auth.uid()
  ) then
    raise exception 'not_found' using errcode = '42501';
  end if;

  select
    count(*) filter (where kind = 'view')                              as s_all,
    count(*) filter (where kind = 'view' and created_at >= v_30)        as s_30,
    count(*) filter (where kind = 'view' and created_at >= v_7)         as s_7,
    count(*) filter (where kind = 'google_click')                       as g_all,
    count(*) filter (where kind = 'google_click' and created_at >= v_30) as g_30,
    count(*) filter (where kind = 'google_click' and created_at >= v_7)  as g_7
    into e
    from public.funnel_events where business_id = p_business_id;

  select
    count(*) as r_all,
    count(*) filter (where created_at >= v_30) as r_30,
    count(*) filter (where created_at >= v_7)  as r_7,
    count(*) filter (where rating <= 3 and message is not null) as p_all,
    count(*) filter (where rating <= 3 and message is not null and created_at >= v_30) as p_30,
    count(*) filter (where rating <= 3 and message is not null and created_at >= v_7)  as p_7,
    count(*) filter (where rating = 1) as d1_all, count(*) filter (where rating = 2) as d2_all,
    count(*) filter (where rating = 3) as d3_all, count(*) filter (where rating = 4) as d4_all,
    count(*) filter (where rating = 5) as d5_all,
    count(*) filter (where rating = 1 and created_at >= v_30) as d1_30, count(*) filter (where rating = 2 and created_at >= v_30) as d2_30,
    count(*) filter (where rating = 3 and created_at >= v_30) as d3_30, count(*) filter (where rating = 4 and created_at >= v_30) as d4_30,
    count(*) filter (where rating = 5 and created_at >= v_30) as d5_30,
    count(*) filter (where rating = 1 and created_at >= v_7) as d1_7, count(*) filter (where rating = 2 and created_at >= v_7) as d2_7,
    count(*) filter (where rating = 3 and created_at >= v_7) as d3_7, count(*) filter (where rating = 4 and created_at >= v_7) as d4_7,
    count(*) filter (where rating = 5 and created_at >= v_7) as d5_7
    into f
    from public.feedback where business_id = p_business_id;

  with
  days as (select (v_today - g)::date as d from generate_series(13, 0, -1) g),
  ev as (
    select (created_at at time zone 'Europe/Bucharest')::date as d, count(*) as n
      from public.funnel_events
     where business_id = p_business_id and kind = 'view' and created_at >= v_day0
     group by 1),
  fb as (
    select (created_at at time zone 'Europe/Bucharest')::date as d, count(*) as n
      from public.feedback
     where business_id = p_business_id and created_at >= v_day0
     group by 1)
  select jsonb_agg(jsonb_build_object(
      'd', to_char(days.d, 'YYYY-MM-DD'),
      'scans', coalesce(ev.n, 0),
      'ratings', coalesce(fb.n, 0)
    ) order by days.d)
    into v_daily
    from days left join ev on ev.d = days.d left join fb on fb.d = days.d;

  return jsonb_build_object(
    'ranges', jsonb_build_object(
      '7',   jsonb_build_object('scans', e.s_7,   'google', e.g_7,   'ratings', f.r_7,   'private', f.p_7,
                                'dist', jsonb_build_array(f.d1_7, f.d2_7, f.d3_7, f.d4_7, f.d5_7)),
      '30',  jsonb_build_object('scans', e.s_30,  'google', e.g_30,  'ratings', f.r_30,  'private', f.p_30,
                                'dist', jsonb_build_array(f.d1_30, f.d2_30, f.d3_30, f.d4_30, f.d5_30)),
      'all', jsonb_build_object('scans', e.s_all, 'google', e.g_all, 'ratings', f.r_all, 'private', f.p_all,
                                'dist', jsonb_build_array(f.d1_all, f.d2_all, f.d3_all, f.d4_all, f.d5_all))),
    'daily', v_daily);
end;
$$;

revoke execute on function public.business_stats(uuid) from public, anon;
grant execute on function public.business_stats(uuid) to authenticated;

-- Rulează și migrările din supabase/migrations/ (003 logouri, 004 funnel, 005 statistici, 006 întărire,
-- 007 limba paginii, 008 citire service_role, 009 întărire faza 1, 010 ștergere + alert_failures,
-- 011 consolidare + blocarea coloanelor), în ordine. 011 la final, de fiecare dată.

-- Supabase reîncarcă imediat lista de funcții (altfel API-ul poate vedea încă versiunea veche)
notify pgrst, 'reload schema';
