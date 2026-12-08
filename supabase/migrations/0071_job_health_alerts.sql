-- 0071: email the operator when a scheduled job turns red, and again when it recovers (DECISIONS "Scheduled jobs
-- status"). Same pattern as the feed health alerts (0048): rows only on a state change, one summary email per
-- alerts-dispatch run to CONTACT_NOTIFY_EMAIL, retried for 7 days.
-- "Red": the newest run failed, or no run started within twice the expected gap + 5 minutes. The expected gaps move
-- here (cron_expected_gap_min) so the dashboard (admin_cron_status) and this check use one definition.
-- Limit: if pg_cron itself stops, this check stops too; the dashboard still shows every job as late.

create or replace function public.cron_expected_gap_min(p_jobname text, p_schedule text)
returns int
language sql
immutable
set search_path = public
as $$
  select case
    when p_jobname = 'pretzuri_enqueue_feeds' then 5
    when p_jobname in ('pretzuri_feed_health', 'pretzuri_price_alerts', 'pretzuri_refresh_price_drops',
                       'pretzuri_job_health') then 15
    when p_jobname = 'pretzuri_expire_offers' then 60
    when btrim(coalesce(p_schedule, '')) ~ '^\d{1,2} \d{1,2} \* \* \*$' then 1440
  end
$$;
revoke execute on function public.cron_expected_gap_min(text, text) from public, anon;
grant execute on function public.cron_expected_gap_min(text, text) to authenticated, service_role;

-- Dashboard: same columns as 0070 plus the expected gap (null = not checked for lateness).
drop function if exists public.admin_cron_status();
create function public.admin_cron_status()
returns table (
  jobname text,
  schedule text,
  active boolean,
  last_start timestamptz,
  last_end timestamptz,
  last_status text,
  failures_24h int,
  last_error_at timestamptz,
  last_error text,
  expected_gap_min int
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.admin_guard();
  return query
  select j.jobname::text, j.schedule::text, j.active, d.start_time, d.end_time, d.status::text,
         (select count(*)::int from cron.job_run_details f
          where f.jobid = j.jobid and f.status = 'failed' and f.start_time > now() - interval '24 hours'),
         e.start_time, left(e.return_message, 300)::text,
         public.cron_expected_gap_min(j.jobname, j.schedule)
  from cron.job j
  left join lateral (
    select r.start_time, r.end_time, r.status
    from cron.job_run_details r
    where r.jobid = j.jobid
    order by r.start_time desc nulls last
    limit 1
  ) d on true
  left join lateral (
    select r.start_time, r.return_message
    from cron.job_run_details r
    where r.jobid = j.jobid and r.status = 'failed'
    order by r.start_time desc nulls last
    limit 1
  ) e on true
  where j.jobname like 'pretzuri\_%'
  order by j.jobname;
end $$;
revoke execute on function public.admin_cron_status() from public, anon;
grant execute on function public.admin_cron_status() to authenticated;

create table public.job_health_alerts (
  id bigint generated always as identity primary key,
  jobname text not null,
  state text not null check (state in ('bad', 'ok')),
  -- 'failed' or 'late' for 'bad'; 'recovered' or 'removed' (job unscheduled or paused) for 'ok'.
  detail text not null,
  message text,
  created_at timestamptz not null default now(),
  notified_at timestamptz
);
comment on table public.job_health_alerts is
  'Scheduled job state changes (red / recovered). Written by check_job_health() (pg_cron), emailed by alerts-dispatch.';
create index job_health_alerts_job_idx on public.job_health_alerts (jobname, id desc);
create index job_health_alerts_pending_idx on public.job_health_alerts (created_at) where notified_at is null;

alter table public.job_health_alerts enable row level security;
create policy job_health_alerts_staff_select on public.job_health_alerts
  for select to authenticated using (public.is_staff());
revoke all on public.job_health_alerts from anon, authenticated;
grant select on public.job_health_alerts to authenticated;

-- Current red flag of each pretzuri_* job ('failed', 'late' or null) with the newest error text.
create or replace function public.job_health_flags(p_now timestamptz default now())
returns table (jobname text, flag text, message text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select j.jobname::text,
         case
           when d.status = 'failed' then 'failed'
           -- A job that never ran is not late (it may have been scheduled a minute ago).
           when g.gap is not null and d.start_time < p_now - make_interval(mins => 2 * g.gap + 5)
             then 'late'
         end,
         case when d.status = 'failed' then left(d.return_message, 300) end
  from cron.job j
  cross join lateral (select public.cron_expected_gap_min(j.jobname, j.schedule) as gap) g
  left join lateral (
    select r.start_time, r.status, r.return_message
    from cron.job_run_details r
    where r.jobid = j.jobid
    order by r.start_time desc nulls last
    limit 1
  ) d on true
  where j.jobname like 'pretzuri\_%' and j.active
$$;
revoke execute on function public.job_health_flags(timestamptz) from public, anon, authenticated;

create or replace function public.check_job_health()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  f record;
  prev text;
  closed int;
  changes int := 0;
begin
  for f in select * from public.job_health_flags() loop
    select a.state into prev from public.job_health_alerts a where a.jobname = f.jobname order by a.id desc limit 1;
    if f.flag is not null and prev is distinct from 'bad' then
      insert into public.job_health_alerts (jobname, state, detail, message) values (f.jobname, 'bad', f.flag, f.message);
      changes := changes + 1;
    elsif f.flag is null and prev = 'bad' then
      insert into public.job_health_alerts (jobname, state, detail) values (f.jobname, 'ok', 'recovered');
      changes := changes + 1;
    end if;
  end loop;

  -- A red job that was unscheduled or paused: close its alert.
  insert into public.job_health_alerts (jobname, state, detail)
  select a.jobname, 'ok', 'removed'
  from (select distinct on (x.jobname) x.jobname, x.state from public.job_health_alerts x order by x.jobname, x.id desc) a
  where a.state = 'bad'
    and not exists (select 1 from cron.job j where j.jobname = a.jobname and j.active);
  get diagnostics closed = row_count;
  changes := changes + closed;

  delete from public.job_health_alerts a
  where a.notified_at is not null and a.created_at < now() - interval '90 days'
    and exists (select 1 from public.job_health_alerts b where b.jobname = a.jobname and b.id > a.id);

  if exists (select 1 from public.job_health_alerts where notified_at is null and created_at > now() - interval '7 days') then
    begin
      perform public.kick_alerts_dispatch();
    exception when others then
      raise warning 'job health kick failed: %', sqlerrm;
    end;
  end if;
  return changes;
end $$;
revoke execute on function public.check_job_health() from public, anon, authenticated;

-- Dispatcher side (service_role only).
create or replace function public.pending_job_health_notifications(p_limit int default 50)
returns table (id bigint, jobname text, state text, detail text, message text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.jobname, a.state, a.detail, a.message, a.created_at
  from public.job_health_alerts a
  where a.notified_at is null and a.created_at > now() - interval '7 days'
  order by a.created_at, a.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;
revoke execute on function public.pending_job_health_notifications(int) from public, anon, authenticated;
grant execute on function public.pending_job_health_notifications(int) to service_role;

create or replace function public.mark_job_health_notified(p_ids bigint[])
returns int
language sql
security definer
set search_path = public
as $$
  with u as (
    update public.job_health_alerts set notified_at = now()
    where id = any(coalesce(p_ids, '{}')) and notified_at is null
    returning 1
  )
  select count(*)::int from u
$$;
revoke execute on function public.mark_job_health_notified(bigint[]) from public, anon, authenticated;
grant execute on function public.mark_job_health_notified(bigint[]) to service_role;

-- Baseline: jobs already red when this ships are recorded as notified (no burst of old news).
insert into public.job_health_alerts (jobname, state, detail, message, notified_at)
select f.jobname, 'bad', f.flag, f.message, now() from public.job_health_flags() f where f.flag is not null;

select cron.schedule('pretzuri_job_health', '9,24,39,54 * * * *', $$select public.check_job_health()$$);
