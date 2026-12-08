-- 0072: review fixes of 0071 (DECISIONS "Scheduled job emails"):
-- * a red job counts as recovered only after its two newest runs succeeded, so a job that fails every other run
--   stays red instead of sending an email at every check;
-- * a red job with no run yet (unscheduled and scheduled again: new jobid, empty history) keeps its red state instead
--   of sending a false "recovered";
-- * no job is "late" until twice its expected gap has passed since the database started (after DEV is started in the
--   morning every frequent job looked late and a burst of emails went out).

drop function if exists public.job_health_flags(timestamptz);
create function public.job_health_flags(p_now timestamptz default now())
returns table (jobname text, flag text, message text, healthy boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select j.jobname::text,
         case
           when d.status = 'failed' then 'failed'
           -- A job that never ran is not late (it may have been scheduled a minute ago). Nor is any job right after a
           -- database restart (DEV is stopped and started often): runs missed while it was down are not news.
           when g.gap is not null and d.start_time < p_now - make_interval(mins => 2 * g.gap + 5)
                and pg_postmaster_start_time() < p_now - make_interval(mins => 2 * g.gap + 5) then 'late'
         end,
         case when d.status = 'failed' then left(d.return_message, 300) end,
         -- Healthy enough to close a red alert: the two newest runs succeeded and the newest is not late.
         (select count(*) = 2 and bool_and(x.status = 'succeeded')
          from (select r.status from cron.job_run_details r where r.jobid = j.jobid
                order by r.start_time desc nulls last limit 2) x)
           and not (g.gap is not null and d.start_time < p_now - make_interval(mins => 2 * g.gap + 5))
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
    elsif f.flag is null and prev = 'bad' and f.healthy then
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
