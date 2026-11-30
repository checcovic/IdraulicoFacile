-- ServiceDue — explicit privileges for the Data API roles.
-- Newer Supabase projects no longer grant table/function privileges on the public schema to the
-- API roles by default. Access is still restricted row-by-row by the RLS policies in 0003.

grant usage on schema public to anon, authenticated, service_role;

-- Signed-in users: table access, filtered by RLS.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Server-side trusted code (webhooks, cron, public booking).
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Internal tables/functions that end users must never touch directly.
revoke all on public.rate_limits from anon, authenticated;
revoke execute on function public.check_rate_limit(text, int, int) from anon, authenticated;
revoke execute on function public.seed_default_templates(uuid) from anon, authenticated;

-- Anonymous visitors get no table access at all (the public booking page uses the service role).
revoke all on all tables in schema public from anon;

-- Future objects created by migrations get the same treatment.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
