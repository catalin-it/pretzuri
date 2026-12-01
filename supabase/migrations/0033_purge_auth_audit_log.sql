-- Retention for the auth server's security log (GoTrue auth.audit_log_entries: IP address, email, action).
-- The privacy policy states 90 days. Rows are not tied to the user by a foreign key, so they would otherwise
-- outlive account deletion. No new table: RLS rule unchanged (auth schema is not exposed through the API).

create or replace function public.purge_auth_audit_log()
returns void
language sql
security definer
set search_path = public
as $$ delete from auth.audit_log_entries where created_at < now() - interval '90 days' $$;
revoke execute on function public.purge_auth_audit_log() from public, anon, authenticated;

select cron.schedule('pretzuri_purge_auth_audit', '30 1 * * *', $$select public.purge_auth_audit_log()$$);
