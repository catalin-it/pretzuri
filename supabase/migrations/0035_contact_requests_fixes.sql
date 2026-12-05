-- Review fixes for 0034 (contact requests).
-- 1. Retention: unanswered rows (status 'new', handled_at null) were never purged. Now every row goes 12 months
--    after it was handled, or 12 months after it was created if it never was.
-- 2. Rate limits: serialize per email (advisory lock) so parallel calls cannot slip past the per-email limit, and
--    keep separate hourly capacity for legal requests (GDPR, DSA notices, authorities) so a flood of other
--    categories cannot block them.

create or replace function public.purge_contact_requests()
returns void
language sql
security definer
set search_path = public
as $$ delete from public.contact_requests where coalesce(handled_at, created_at) < now() - interval '12 months' $$;
revoke execute on function public.purge_contact_requests() from public, anon, authenticated;

create or replace function public.submit_contact_request(
  p_category text,
  p_name text,
  p_email text,
  p_reason text,
  p_url text default null,
  p_locale text default 'ro'
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_legal boolean := p_category in ('gdpr', 'dsa_notice', 'authority');
  v_cap int := 20;
begin
  if v_email = '' or p_name is null or p_reason is null or p_category is null then
    raise exception 'invalid input' using errcode = '23514';
  end if;
  if v_legal then v_cap := 30; end if;
  perform pg_advisory_xact_lock(hashtext('contact:' || v_email));
  if (select count(*) from public.contact_requests
      where lower(email) = v_email and created_at > now() - interval '24 hours') >= 3
     or (select count(*) from public.contact_requests
         where created_at > now() - interval '1 hour'
           and (category in ('gdpr', 'dsa_notice', 'authority')) = v_legal) >= v_cap then
    raise exception 'rate limited' using errcode = 'P0429';
  end if;
  insert into public.contact_requests (category, name, email, reason, url, locale, user_id)
  values (p_category, btrim(p_name), btrim(p_email), btrim(p_reason), nullif(btrim(coalesce(p_url, '')), ''),
          coalesce(p_locale, 'ro'), auth.uid())
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.submit_contact_request(text, text, text, text, text, text) from public;
grant execute on function public.submit_contact_request(text, text, text, text, text, text) to anon, authenticated;
