-- Migration 019: update_feedback_visit, the UPDATE-ONLY half of submit_feedback.
-- /api/feedback skips the Turnstile check for later saves of a visit (signed visit ticket). Those saves
-- must only ever change that visit's own row. submit_feedback inserts a NEW row when p_id is not found
-- (e.g. the owner deleted it), so one ticket could be replayed to create rows without a bot check.
-- This function never inserts: it returns the id, or NULL when the row is gone / older than 1 hour /
-- of another business; the server then asks for a fresh Turnstile check before creating a row.
-- Same validation and "message/phone set once" rule as submit_feedback (migration 011), which is unchanged.
-- No deploy order: until this runs, the app falls back to submit_feedback plus an in-memory guard.
-- Run in Supabase > SQL Editor. Safe to re-run. One transaction: any error changes nothing.
--
-- VERIFY AFTERWARDS (read-only; expected: security definer = true, can_execute = {service_role}):
--   select p.oid::regprocedure, p.prosecdef,
--          array(select r.rolname from pg_roles r where has_function_privilege(r.oid, p.oid, 'execute')
--                  and r.rolname in ('anon', 'authenticated', 'service_role')) as can_execute
--     from pg_proc p where p.oid = to_regprocedure('public.update_feedback_visit(text, int, text, text, uuid)');
--
-- ROLLBACK: drop function if exists public.update_feedback_visit(text, int, text, text, uuid);
--           notify pgrst, 'reload schema';

begin;

create or replace function public.update_feedback_visit(
  p_slug text, p_rating int, p_message text, p_contact text, p_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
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

  update public.feedback f
     set rating = p_rating,
         message = coalesce(f.message, v_msg),
         contact = coalesce(f.contact, v_phone)
    from public.businesses b
   where f.id = p_id and b.id = f.business_id and lower(b.slug) = lower(p_slug)
     and f.created_at > now() - interval '1 hour'
  returning f.id into v_id;
  return v_id;
end;
$$;

revoke all on function public.update_feedback_visit(text, int, text, text, uuid) from public;
revoke execute on function public.update_feedback_visit(text, int, text, text, uuid) from anon, authenticated;
grant execute on function public.update_feedback_visit(text, int, text, text, uuid) to service_role;

notify pgrst, 'reload schema';

commit;
