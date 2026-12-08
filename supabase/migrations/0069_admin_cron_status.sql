-- 0069: scheduled jobs on the admin dashboard (DECISIONS "Scheduled jobs status"). pg_cron's history is readable only
-- by its owner, so admins get a summary through a definer RPC: per pretzuri_* job its schedule, the newest run and
-- the failures of the last 24 hours (the dashboard flags failed and overdue jobs). The history is purged after 30
-- days (only rows of pretzuri_* jobs).

create or replace function public.admin_cron_status()
returns table (
  jobname text,
  schedule text,
  active boolean,
  last_start timestamptz,
  last_end timestamptz,
  last_status text,
  last_message text,
  failures_24h int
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
         left(d.return_message, 300)::text,
         (select count(*)::int from cron.job_run_details f
          where f.jobid = j.jobid and f.status = 'failed' and f.start_time > now() - interval '24 hours')
  from cron.job j
  left join lateral (
    select r.start_time, r.end_time, r.status, r.return_message
    from cron.job_run_details r
    where r.jobid = j.jobid
    order by r.start_time desc nulls last
    limit 1
  ) d on true
  where j.jobname like 'pretzuri\_%'
  order by j.jobname;
end $$;
revoke execute on function public.admin_cron_status() from public, anon;
grant execute on function public.admin_cron_status() to authenticated;

create or replace function public.purge_cron_history()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from cron.job_run_details r
  where r.start_time < now() - interval '30 days'
    and r.jobid in (select j.jobid from cron.job j where j.jobname like 'pretzuri\_%');
$$;
revoke execute on function public.purge_cron_history() from public, anon, authenticated;

select cron.schedule('pretzuri_purge_cron_history', '55 1 * * *', $$select public.purge_cron_history()$$);
