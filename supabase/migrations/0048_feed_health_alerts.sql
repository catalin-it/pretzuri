-- 0048: email the operator when a feed's health turns red, and again when it recovers (DECISIONS "Feed health alerts").
-- "Red" mirrors the admin feed-health panel (src/lib/admin/feed-health.ts, tone "bad"):
--   failed: the newest finished run failed;
--   late:   the feed is active, no run is in progress, and its next run is over 1 hour overdue or the newest run has
--           been "running" for over 2 hours (crashed worker). The worker advances next_run_at, so "late" means the
--           worker is not picking feeds up.
-- Only active feeds of active shops are watched; deactivating a red feed closes its alert ("inactive").
-- Rows are written only on a state change (the latest row per feed IS the state), so a feed that stays red sends one
-- email, not one per check. The alerts-dispatch edge function sends one summary email per run to the operator inbox
-- (CONTACT_NOTIFY_EMAIL) and marks the rows notified.

create table public.feed_health_alerts (
  id bigint generated always as identity primary key,
  feed_source_id bigint not null references public.feed_sources (id) on delete cascade,
  state text not null check (state in ('bad', 'ok')),
  -- Why: comma-separated flags for 'bad' (failed, late), or 'recovered' / 'inactive' for 'ok'.
  detail text not null,
  created_at timestamptz not null default now(),
  notified_at timestamptz
);
comment on table public.feed_health_alerts is
  'Feed health state changes (red / recovered). Written by check_feed_health() (pg_cron), emailed by alerts-dispatch.';
create index feed_health_alerts_source_idx on public.feed_health_alerts (feed_source_id, id desc);
create index feed_health_alerts_pending_idx on public.feed_health_alerts (created_at) where notified_at is null;

alter table public.feed_health_alerts enable row level security;
-- Staff may read it (admin screens); nobody writes through the API (check_feed_health / service_role only).
create policy feed_health_alerts_staff_select on public.feed_health_alerts
  for select to authenticated using (public.is_staff());
revoke all on public.feed_health_alerts from anon, authenticated;
grant select on public.feed_health_alerts to authenticated;

-- Current red flags of one feed (empty array = healthy). Same thresholds as feed-health.ts (LATE_MS, STUCK_MS).
create or replace function public.feed_health_flags(p_feed_source_id bigint, p_now timestamptz default now())
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  with fs as (
    select f.id, f.next_run_at, (f.is_active and m.is_active) as active
    from public.feed_sources f
    join public.merchants m on m.id = f.merchant_id
    where f.id = p_feed_source_id
  ),
  newest as (
    select r.status, r.started_at from public.feed_runs r
    where r.feed_source_id = p_feed_source_id
    order by r.started_at desc, r.id desc limit 1
  ),
  last_finished as (
    select r.status from public.feed_runs r
    where r.feed_source_id = p_feed_source_id and r.status <> 'running'
    order by r.started_at desc, r.id desc limit 1
  ),
  s as (
    select fs.active, fs.next_run_at,
           coalesce((select n.status = 'running' and n.started_at > p_now - interval '2 hours' from newest n), false) as running,
           coalesce((select n.status = 'running' and n.started_at <= p_now - interval '2 hours' from newest n), false) as stuck,
           coalesce((select lf.status = 'failed' from last_finished lf), false) as failed
    from fs
  )
  select array_remove(array[
    case when s.active and s.failed then 'failed' end,
    case when s.active and not s.running and (s.stuck or s.next_run_at < p_now - interval '1 hour') then 'late' end
  ], null)
  from s
$$;
revoke execute on function public.feed_health_flags(bigint, timestamptz) from public, anon, authenticated;
grant execute on function public.feed_health_flags(bigint, timestamptz) to service_role;

-- Cron entry point: record state changes, kick the dispatcher when something is waiting to be emailed.
create or replace function public.check_feed_health()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  f record;
  flags text[];
  prev text;
  changes int := 0;
begin
  for f in
    select fs.id, (fs.is_active and m.is_active) as active
    from public.feed_sources fs
    join public.merchants m on m.id = fs.merchant_id
  loop
    select a.state into prev from public.feed_health_alerts a
    where a.feed_source_id = f.id order by a.id desc limit 1;
    -- Inactive feeds are not watched: skip them unless an open red alert needs closing.
    if not f.active and prev is distinct from 'bad' then
      continue;
    end if;
    flags := public.feed_health_flags(f.id);
    if cardinality(flags) > 0 and prev is distinct from 'bad' then
      insert into public.feed_health_alerts (feed_source_id, state, detail)
      values (f.id, 'bad', array_to_string(flags, ','));
      changes := changes + 1;
    elsif cardinality(flags) = 0 and prev = 'bad' then
      insert into public.feed_health_alerts (feed_source_id, state, detail)
      values (f.id, 'ok', case when f.active then 'recovered' else 'inactive' end);
      changes := changes + 1;
    end if;
  end loop;

  -- Keep the latest row per feed (it is the state); drop older notified rows after 90 days.
  delete from public.feed_health_alerts a
  where a.notified_at is not null and a.created_at < now() - interval '90 days'
    and exists (select 1 from public.feed_health_alerts b where b.feed_source_id = a.feed_source_id and b.id > a.id);

  -- New changes, or older ones whose email failed (retried each check for 7 days, as contact notifications).
  if exists (
    select 1 from public.feed_health_alerts
    where notified_at is null and created_at > now() - interval '7 days'
  ) then
    begin
      perform public.kick_alerts_dispatch();
    exception when others then
      raise warning 'feed health kick failed: %', sqlerrm;
    end;
  end if;
  return changes;
end $$;
revoke execute on function public.check_feed_health() from public, anon, authenticated;

-- Dispatcher side (service_role only).
create or replace function public.pending_feed_health_notifications(p_limit int default 50)
returns table (id bigint, feed_source_id bigint, feed_name text, merchant_name text, state text, detail text,
               created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.feed_source_id, fs.name, m.name, a.state, a.detail, a.created_at
  from public.feed_health_alerts a
  join public.feed_sources fs on fs.id = a.feed_source_id
  join public.merchants m on m.id = fs.merchant_id
  where a.notified_at is null and a.created_at > now() - interval '7 days'
  order by a.created_at, a.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;
revoke execute on function public.pending_feed_health_notifications(int) from public, anon, authenticated;
grant execute on function public.pending_feed_health_notifications(int) to service_role;

create or replace function public.mark_feed_health_notified(p_ids bigint[])
returns int
language sql
security definer
set search_path = public
as $$
  with u as (
    update public.feed_health_alerts set notified_at = now()
    where id = any(coalesce(p_ids, '{}')) and notified_at is null
    returning 1
  )
  select count(*)::int from u
$$;
revoke execute on function public.mark_feed_health_notified(bigint[]) from public, anon, authenticated;
grant execute on function public.mark_feed_health_notified(bigint[]) to service_role;

-- Baseline: feeds that are already red when this ships are recorded as notified, so deploying does not send a burst
-- of old news; only changes from now on are emailed.
insert into public.feed_health_alerts (feed_source_id, state, detail, notified_at)
select fs.id, 'bad', array_to_string(public.feed_health_flags(fs.id), ','), now()
from public.feed_sources fs
join public.merchants m on m.id = fs.merchant_id
where fs.is_active and m.is_active and cardinality(public.feed_health_flags(fs.id)) > 0;

select cron.schedule('pretzuri_feed_health', '7,22,37,52 * * * *', $$select public.check_feed_health()$$);
