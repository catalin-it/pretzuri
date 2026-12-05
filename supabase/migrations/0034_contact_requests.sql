-- Contact form (founder decision 2026-12-01): the operator is a private individual and does not publish name,
-- address or email. Anyone (no account needed) can send a request with a mandatory reason: request for the
-- operator's identification/contact data, GDPR requests, DSA notices, authority requests, consumer complaints,
-- security reports. The operator answers by email, by hand.

create table public.contact_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  category text not null
    check (category in ('operator_data', 'gdpr', 'dsa_notice', 'authority', 'consumer', 'security', 'other')),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  email text not null check (char_length(email) between 5 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  reason text not null check (char_length(btrim(reason)) between 20 and 3000),
  url text check (url is null or (char_length(url) <= 500 and url ~ '^https?://')),
  locale text not null default 'ro' check (locale in ('ro', 'en')),
  user_id uuid references auth.users (id) on delete set null,
  status text not null default 'new' check (status in ('new', 'answered', 'rejected')),
  handled_at timestamptz,
  note text check (note is null or char_length(note) <= 2000)
);
comment on table public.contact_requests is
  'Contact form requests (no public operator data). Insert only via submit_contact_request(); admins read/handle.';
create index contact_requests_status_idx on public.contact_requests (status, created_at);
create index contact_requests_email_idx on public.contact_requests (lower(email), created_at);

alter table public.contact_requests enable row level security;
create policy contact_requests_admin_select on public.contact_requests for select to authenticated
  using (public.is_admin());
create policy contact_requests_admin_update on public.contact_requests for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.contact_requests from anon;
revoke insert, delete on public.contact_requests from authenticated;

-- Public entry point. Rate limits: 3 per email per 24 h, 30 in total per hour (no IP stored, rule 8 spirit).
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
begin
  if (select count(*) from public.contact_requests
      where lower(email) = lower(btrim(p_email)) and created_at > now() - interval '24 hours') >= 3
     or (select count(*) from public.contact_requests where created_at > now() - interval '1 hour') >= 30 then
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

-- Retention: handled requests are deleted 12 months after handling (privacy policy).
create or replace function public.purge_contact_requests()
returns void
language sql
security definer
set search_path = public
as $$ delete from public.contact_requests where handled_at < now() - interval '12 months' $$;
revoke execute on function public.purge_contact_requests() from public, anon, authenticated;

select cron.schedule('pretzuri_purge_contact', '40 1 * * *', $$select public.purge_contact_requests()$$);
