-- Email alerts (app/api/notify): the server route reads the business name, owner and
-- language with the service role (SUPABASE_SERVICE_ROLE_KEY). In this project the
-- service_role had no table privileges on public.businesses, so the lookup failed with
-- 42501 "permission denied for table businesses".
-- Least privilege: read-only on businesses. The owner's email comes from Supabase Auth
-- (auth.admin.getUserById), which needs no table grant. The feedback row itself arrives
-- in the webhook payload, so no grant on public.feedback is needed.
-- Run once in Supabase > SQL Editor. Safe to re-run. supabase/schema.sql carries the same grant.

grant usage on schema public to service_role;
grant select on public.businesses to service_role;

notify pgrst, 'reload schema';
