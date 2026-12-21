-- 013 — Faza 2, PR 1: baza pentru conectarea Google Business Profile (OAuth).
--
-- Cele 4 tabele Google (google_tokens, google_reviews, reply_drafts, review_requests) există deja
-- în producție (create din SQL Editor, fără migrare în repo): RLS activ, fără politici, fără grant-uri.
-- Coloanele lor nu sunt în repo, așa că migrarea e DEFENSIVĂ:
--   * nu șterge nicio coloană, niciun rând, niciun tabel;
--   * adaugă doar coloanele lipsă (add column if not exists);
--   * cheile externe și indexurile se adaugă numai dacă coloana există și nu e deja acoperită.
-- Verificat înainte (2026-12-21, SELECT-uri): toate 4 există, 0 rânduri, fără orfani; google_tokens are
-- coloana veche `refresh_token text not null` (în clar) și nicio cheie externă; reply_drafts nu are business_id.
--
-- Ce face:
--   1. google_tokens: creat dacă lipsește (bază nouă); coloanele pentru tokenurile CRIPTATE
--      (AES-256-GCM în aplicație, lib/token-crypto.ts; în baza de date nu ajunge niciun token în clar),
--      expirare, scope, emailul contului Google, created_at / updated_at (setat de aplicație).
--   2. Cheie externă business_id → businesses(id) ON DELETE CASCADE pe toate tabelele care au
--      coloana business_id (ștergerea afacerii șterge și tokenurile OAuth).
--   3. Indexuri: reply_drafts(google_review_row), business_id unde nu e deja prima coloană a unui index.
--   4. RLS activ pe toate 4; anon / authenticated fără niciun drept direct; doar service_role
--      (rutele /api/google/*) citește și scrie google_tokens. Celelalte 3 rămân blocate (PR 2).
-- Sigur la re-rulare.

begin;

-- 1. google_tokens --------------------------------------------------------------------------------
create table if not exists public.google_tokens (
  business_id uuid primary key references public.businesses(id) on delete cascade
);

alter table public.google_tokens
  add column if not exists access_token_enc  text,
  add column if not exists refresh_token_enc text,
  add column if not exists expires_at        timestamptz,
  add column if not exists scope             text,
  add column if not exists google_email      text,
  add column if not exists created_at        timestamptz not null default now(),
  add column if not exists updated_at        timestamptz not null default now();

comment on column public.google_tokens.access_token_enc  is 'v1:<iv>:<tag>:<cipher> (AES-256-GCM, TOKEN_ENCRYPTION_KEY). Never plaintext.';
comment on column public.google_tokens.refresh_token_enc is 'v1:<iv>:<tag>:<cipher> (AES-256-GCM, TOKEN_ENCRYPTION_KEY). Never plaintext.';

-- Coloane mai vechi, necunoscute aplicației, NOT NULL fără valoare implicită ar face upsert-ul
-- din /api/google/callback să eșueze: le facem nullable (nu se șterge nimic).
do $$
declare c record;
begin
  for c in
    select a.attname
    from pg_attribute a
    where a.attrelid = 'public.google_tokens'::regclass and a.attnum > 0 and not a.attisdropped
      and a.attnotnull and not a.atthasdef
      and a.attname not in ('business_id', 'access_token_enc', 'refresh_token_enc', 'expires_at',
                            'scope', 'google_email', 'created_at', 'updated_at')
  loop
    execute format('alter table public.google_tokens alter column %I drop not null', c.attname);
    raise notice 'google_tokens.%: NOT NULL dropped (legacy column)', c.attname;
  end loop;
end $$;

-- Coloane vechi cu token în clar (producție: google_tokens.refresh_token text, gol): nu se șterg,
-- dar o constrângere garantează că rămân goale. Tokenurile se scriu doar criptate, în *_enc.
do $$
declare col text;
begin
  foreach col in array array['refresh_token', 'access_token'] loop
    continue when not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'google_tokens' and column_name = col);
    execute format('comment on column public.google_tokens.%I is %L', col, 'Legacy, unused. Must stay NULL: tokens are stored only encrypted in *_enc.');
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.google_tokens'::regclass and conname = 'google_tokens_no_plain_' || col) then
      execute format('alter table public.google_tokens add constraint %I check (%I is null)', 'google_tokens_no_plain_' || col, col);
    end if;
  end loop;
end $$;

-- 2. business_id → businesses(id) ON DELETE CASCADE -------------------------------------------------
-- O cheie existentă spre businesses fără CASCADE e înlocuită; una cu CASCADE rămâne cum e.
-- Rânduri orfane (business_id fără afacere) fac migrarea să eșueze întreagă: verificarea dinainte le arată.
do $$
declare t text; fk record; has_cascade boolean;
begin
  foreach t in array array['google_tokens', 'google_reviews', 'reply_drafts', 'review_requests'] loop
    continue when to_regclass('public.' || t) is null;
    continue when not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = 'business_id');

    has_cascade := false;
    for fk in
      select con.conname, con.confdeltype
      from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any (con.conkey)
      where con.conrelid = ('public.' || t)::regclass and con.contype = 'f'
        and con.confrelid = 'public.businesses'::regclass and a.attname = 'business_id'
    loop
      if fk.confdeltype = 'c' then
        has_cascade := true;
      else
        execute format('alter table public.%I drop constraint %I', t, fk.conname);
        raise notice '%: FK % replaced (was not ON DELETE CASCADE)', t, fk.conname;
      end if;
    end loop;

    if not has_cascade then
      execute format(
        'alter table public.%I add constraint %I foreign key (business_id) references public.businesses(id) on delete cascade',
        t, t || '_business_id_fkey');
    end if;
  end loop;
end $$;

-- 3. Indexuri ------------------------------------------------------------------------------------------
do $$
declare t text;
begin
  -- reply_drafts.google_review_row (cheie externă spre google_reviews, fără index până acum)
  if to_regclass('public.reply_drafts') is not null and exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'reply_drafts' and column_name = 'google_review_row') then
    execute 'create index if not exists reply_drafts_google_review_row_idx on public.reply_drafts (google_review_row)';
  end if;

  -- business_id, doar unde nu e deja prima coloană a unui index (google_tokens: cheia primară;
  -- google_reviews: unique (business_id, google_review_id))
  foreach t in array array['google_reviews', 'reply_drafts', 'review_requests'] loop
    continue when to_regclass('public.' || t) is null;
    continue when not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = 'business_id');
    continue when exists (
      select 1 from pg_index i
      join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
      where i.indrelid = ('public.' || t)::regclass and a.attname = 'business_id');
    execute format('create index if not exists %I on public.%I (business_id)', t || '_business_id_idx', t);
  end loop;
end $$;

-- 4. RLS și drepturi ------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['google_tokens', 'google_reviews', 'reply_drafts', 'review_requests'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('alter table public.%I enable row level security', t);
    -- În producție anon / authenticated / service_role mai aveau REFERENCES, TRIGGER, TRUNCATE (TRUNCATE ocolește RLS)
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- service_role ocolește RLS, dar are nevoie de drepturi pe tabel (în producție nu are niciunul).
-- Doar google_tokens, doar operațiile folosite de /api/google/* și de pagina /dashboard (starea conexiunii).
grant select, insert, update, delete on table public.google_tokens to service_role;

commit;

notify pgrst, 'reload schema';
