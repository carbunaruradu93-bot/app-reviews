-- 014 — Faza 2, PR 2: locația Google aleasă și recenziile Google sincronizate.
-- Rulează ÎNAINTE de deploy-ul cu /api/google/locations și /api/google/reviews/*.
--
-- google_tokens (o conexiune pe afacere, doar service_role, vezi 013) primește locația aleasă și
-- un rezumat al ultimei sincronizări. google_reviews (creat de mână în producție, coloanele de bază
-- există) primește ce mai lipsește: data actualizării la Google, data sincronizării, data răspunsului
-- la Google. Accesul rămâne doar prin rutele de server (service_role): anon / authenticated nu au nimic.
-- Datele de la Google se șterg la deconectare și la schimbarea locației (rutele /api/google/*).
-- Nu se șterge nicio coloană și niciun rând. Sigur la re-rulare.

begin;

-- 1. Locația aleasă (Google Business Profile, API v4: accounts/<id>/locations/<id>) -------------------
alter table public.google_tokens
  add column if not exists location_name     text,
  add column if not exists location_title    text,
  add column if not exists reviews_synced_at timestamptz,
  add column if not exists review_count      integer,
  add column if not exists average_rating    numeric(3, 2);

alter table public.google_tokens drop constraint if exists google_tokens_location_name_format;
alter table public.google_tokens add constraint google_tokens_location_name_format
  check (location_name is null or location_name ~ '^accounts/[0-9]{1,30}/locations/[0-9]{1,30}$');
alter table public.google_tokens drop constraint if exists google_tokens_location_title_len;
alter table public.google_tokens add constraint google_tokens_location_title_len
  check (location_title is null or char_length(location_title) <= 300);

-- 2. google_reviews: coloanele folosite la sincronizare ---------------------------------------------
create table if not exists public.google_reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  google_review_id text not null,
  reviewer_name text,
  rating smallint not null check (rating >= 1 and rating <= 5),
  comment text,
  review_time timestamptz,
  reply_text text,
  replied_at timestamptz,
  unique (business_id, google_review_id)
);

alter table public.google_reviews
  add column if not exists update_time timestamptz,
  add column if not exists synced_at   timestamptz not null default now();

alter table public.google_reviews drop constraint if exists google_reviews_id_format;
alter table public.google_reviews add constraint google_reviews_id_format
  check (google_review_id ~ '^[A-Za-z0-9_-]{1,200}$');
alter table public.google_reviews drop constraint if exists google_reviews_text_len;
alter table public.google_reviews add constraint google_reviews_text_len
  check (char_length(coalesce(comment, '')) <= 10000 and char_length(coalesce(reply_text, '')) <= 4096
         and char_length(coalesce(reviewer_name, '')) <= 200);

-- Lista din panou: cele mai noi recenzii ale afacerii
create index if not exists google_reviews_business_time_idx on public.google_reviews (business_id, review_time desc);

-- 3. Drepturi ------------------------------------------------------------------------------------------
alter table public.google_reviews enable row level security;
revoke all on table public.google_reviews from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.google_reviews to service_role;

commit;

notify pgrst, 'reload schema';
