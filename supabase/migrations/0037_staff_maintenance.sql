-- 0037: staff roles (admin + moderator), staff management with an audit trail, and maintenance mode.
--
-- Roles (founder request 2026-12-05, modelled on licitatzii):
--   admin     - everything (catalog, feeds, merchants, settings, users, staff, maintenance)
--   moderator - reviews, DSA notices on reviews, contact requests (read + handle), the moderation log, dashboard
-- TOTP (aal2) stays mandatory for every staff member in the web UI; staff_guard() enforces it in the DB as soon as
-- the member has a verified factor (same rule as admin_guard()).

-- Roles ---------------------------------------------------------------------------------------------------------

alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check check (role in ('admin', 'moderator'));
alter table public.user_roles add column if not exists granted_by uuid references auth.users (id) on delete set null;
comment on table public.user_roles is
  'Staff roles (admin, moderator; at most one per user). First admin by SQL; then admins manage staff in /admin/staff.';

-- One role per user (a user is either admin or moderator).
create unique index if not exists user_roles_one_role on public.user_roles (user_id);

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('admin', 'moderator'))
$$;
revoke execute on function public.is_staff() from public;
grant execute on function public.is_staff() to anon, authenticated;

-- The caller's staff role ('admin' | 'moderator') or null. Used by the web app to build the admin area.
create or replace function public.my_staff_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.user_roles where user_id = auth.uid()
  order by case role when 'admin' then 0 else 1 end limit 1
$$;
revoke execute on function public.my_staff_role() from public, anon;
grant execute on function public.my_staff_role() to authenticated;

create or replace function public.staff_guard()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
     and exists (select 1 from auth.mfa_factors f where f.user_id = uid and f.status = 'verified') then
    raise exception 'staff requires aal2' using errcode = '42501';
  end if;
  return uid;
end $$;
revoke execute on function public.staff_guard() from public, anon;
grant execute on function public.staff_guard() to authenticated;
comment on function public.staff_guard() is
  'Raises 42501 unless the caller is admin or moderator (aal2 when a TOTP factor is verified); returns auth.uid().';

-- Moderation RPCs (0020/0021) accept moderators: swap admin_guard() for staff_guard() in their current definitions.
do $$
declare
  f regprocedure;
  def text;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('admin_moderate_review', 'admin_decide_report', 'admin_dashboard')
  loop
    def := pg_get_functiondef(f);
    if position('public.admin_guard()' in def) = 0 then
      raise exception 'unexpected definition of %', f;
    end if;
    execute replace(def, 'public.admin_guard()', 'public.staff_guard()');
  end loop;
end $$;

-- Reviews: the author guard lets staff (not only admins) change moderation fields.
create or replace function public.reviews_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_staff() then return new; end if;
  if new.user_id <> old.user_id or new.merchant_id <> old.merchant_id then
    raise exception 'cannot move a review' using errcode = 'P0001';
  end if;
  new.status := 'pending';
  new.moderation_reason := null;
  new.moderated_by := null;
  new.moderated_at := null;
  return new;
end $$;

drop policy if exists reviews_public_select on public.reviews;
create policy reviews_public_select on public.reviews for select
  using (status = 'approved' or user_id = auth.uid() or public.is_staff());
drop policy if exists reviews_own_update on public.reviews;
create policy reviews_own_update on public.reviews for update to authenticated
  using (user_id = auth.uid() or public.is_staff()) with check (user_id = auth.uid() or public.is_staff());
drop policy if exists reviews_own_delete on public.reviews;
create policy reviews_own_delete on public.reviews for delete to authenticated
  using (user_id = auth.uid() or public.is_staff());
drop policy if exists review_reports_select on public.review_reports;
create policy review_reports_select on public.review_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_staff());
drop policy if exists review_reports_admin_update on public.review_reports;
create policy review_reports_admin_update on public.review_reports for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Contact requests (0034): staff read and handle.
drop policy if exists contact_requests_admin_select on public.contact_requests;
create policy contact_requests_admin_select on public.contact_requests for select to authenticated
  using (public.is_staff());
drop policy if exists contact_requests_admin_update on public.contact_requests;
create policy contact_requests_admin_update on public.contact_requests for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- Moderation log: staff read it and write their own rows.
drop policy if exists moderation_log_admin_select on public.moderation_log;
create policy moderation_log_admin_select on public.moderation_log for select to authenticated
  using (public.is_staff());
drop policy if exists moderation_log_admin_insert on public.moderation_log;
create policy moderation_log_admin_insert on public.moderation_log for insert to authenticated
  with check (public.is_staff() and actor_id = auth.uid());

-- Staff management --------------------------------------------------------------------------------------------

create or replace function public.admin_list_staff()
returns table (user_id uuid, email text, role text, has_mfa boolean, granted_at timestamptz, granted_by_email text,
               last_sign_in_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public.admin_guard();
  return query
  select r.user_id, u.email::text, r.role,
         exists (select 1 from auth.mfa_factors f where f.user_id = r.user_id and f.status = 'verified'),
         r.created_at, g.email::text, u.last_sign_in_at
  from public.user_roles r
  join auth.users u on u.id = r.user_id
  left join auth.users g on g.id = r.granted_by
  order by case r.role when 'admin' then 0 else 1 end, u.email;
end $$;
revoke execute on function public.admin_list_staff() from public, anon;
grant execute on function public.admin_list_staff() to authenticated;

-- Set a user's staff role by e-mail: 'admin', 'moderator' or null (remove). Mandatory reason (5-500 chars).
-- Never on yourself; never leaves the site without an admin. Logged in moderation_log ('staff_role').
create or replace function public.admin_set_staff_role(p_email text, p_role text, p_reason text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.admin_guard();
  target uuid;
  old_role text;
begin
  if p_role is not null and p_role not in ('admin', 'moderator') then
    raise exception 'invalid role' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'reason required' using errcode = '22023';
  end if;
  select id into target from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
  if target is null then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  if target = me then
    raise exception 'cannot change own role' using errcode = 'P0001';
  end if;
  -- Serialize role changes so two admins cannot demote each other at the same time.
  perform pg_advisory_xact_lock(hashtext('pretzuri_staff_roles'));
  select role into old_role from public.user_roles where user_id = target;
  if old_role is not distinct from p_role then
    raise exception 'no change' using errcode = 'P0001';
  end if;
  if old_role = 'admin' and (select count(*) from public.user_roles where role = 'admin') <= 1 then
    raise exception 'last admin' using errcode = 'P0001';
  end if;
  delete from public.user_roles where user_id = target;
  if p_role is not null then
    insert into public.user_roles (user_id, role, granted_by) values (target, p_role, me);
  end if;
  perform public.admin_log(me, 'staff_role', 'user', target::text, btrim(p_reason),
    jsonb_build_object('from', old_role, 'to', p_role));
  return target::text;
end $$;
revoke execute on function public.admin_set_staff_role(text, text, text) from public, anon;
grant execute on function public.admin_set_staff_role(text, text, text) to authenticated;

-- The old toggle (0020) goes through the same rules (last-admin check, log), with a fixed reason.
create or replace function public.admin_set_role(p_user_id uuid, p_grant boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  em text;
begin
  select email into em from auth.users where id = p_user_id;
  if em is null then
    raise exception 'user not found' using errcode = 'P0002';
  end if;
  perform public.admin_set_staff_role(em, case when p_grant then 'admin' else null end, 'set from the users page');
end $$;
revoke execute on function public.admin_set_role(uuid, boolean) from public, anon;
grant execute on function public.admin_set_role(uuid, boolean) to authenticated;

-- Staff role changes, newest first (admins only).
create or replace function public.admin_staff_log(p_limit int default 50)
returns table (created_at timestamptz, actor_email text, target_email text, from_role text, to_role text, reason text)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  perform public.admin_guard();
  return query
  select l.created_at, a.email::text, t.email::text, l.details ->> 'from', l.details ->> 'to', l.reason
  from public.moderation_log l
  left join auth.users a on a.id = l.actor_id
  left join auth.users t on t.id::text = l.target_id
  where l.action in ('staff_role', 'role_grant', 'role_revoke')
  order by l.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;
revoke execute on function public.admin_staff_log(int) from public, anon;
grant execute on function public.admin_staff_log(int) to authenticated;

-- Maintenance mode --------------------------------------------------------------------------------------------
-- One row. Active when enabled and now() is inside [starts_at, ends_at) (null = open-ended). The site comes back
-- by itself at ends_at; nothing has to run. Public pages show the message with HTTP 503; /admin and sign-in work.

create table public.site_maintenance (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,
  message_ro text not null default '' check (char_length(message_ro) <= 1000),
  message_en text not null default '' check (char_length(message_en) <= 1000),
  starts_at timestamptz,
  ends_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
insert into public.site_maintenance (id) values (1);
comment on table public.site_maintenance is
  'Maintenance mode (single row). Written by admin_set_maintenance(); read publicly via maintenance_status().';
alter table public.site_maintenance enable row level security;
create policy site_maintenance_staff_select on public.site_maintenance for select to authenticated
  using (public.is_staff());
revoke all on public.site_maintenance from anon;
revoke insert, update, delete on public.site_maintenance from authenticated;

-- Public: is maintenance active now, and what to show. No personal data.
create or replace function public.maintenance_status()
returns table (active boolean, message_ro text, message_en text, ends_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select m.enabled and (m.starts_at is null or now() >= m.starts_at) and (m.ends_at is null or now() < m.ends_at),
         m.message_ro, m.message_en, m.ends_at
  from public.site_maintenance m where m.id = 1
$$;
revoke execute on function public.maintenance_status() from public;
grant execute on function public.maintenance_status() to anon, authenticated;

create or replace function public.admin_set_maintenance(
  p_enabled boolean,
  p_message_ro text,
  p_message_en text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.admin_guard();
begin
  if p_enabled and p_ends_at is not null and p_ends_at <= now() then
    raise exception 'end in the past' using errcode = '22023';
  end if;
  if p_starts_at is not null and p_ends_at is not null and p_ends_at <= p_starts_at then
    raise exception 'end before start' using errcode = '22023';
  end if;
  update public.site_maintenance set
    enabled = coalesce(p_enabled, false),
    message_ro = left(coalesce(btrim(p_message_ro), ''), 1000),
    message_en = left(coalesce(btrim(p_message_en), ''), 1000),
    starts_at = p_starts_at,
    ends_at = p_ends_at,
    updated_at = now(),
    updated_by = me
  where id = 1;
  perform public.admin_log(me, case when p_enabled then 'maintenance_on' else 'maintenance_off' end, 'site', 'maintenance',
    null, jsonb_build_object('starts_at', p_starts_at, 'ends_at', p_ends_at));
end $$;
revoke execute on function public.admin_set_maintenance(boolean, text, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_set_maintenance(boolean, text, text, timestamptz, timestamptz) to authenticated;
