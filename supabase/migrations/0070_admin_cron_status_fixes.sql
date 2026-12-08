-- 0070: review fixes of 0069 (DECISIONS "Scheduled jobs status"): admin_cron_status also returns the newest failure
-- (time and message), so a job whose newest run succeeded is shown with the error it actually had; the purge also
-- removes history of jobs that no longer exist (any jobid that is not another project's job).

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
  last_error text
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
         e.start_time, left(e.return_message, 300)::text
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

create or replace function public.purge_cron_history()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from cron.job_run_details r
  where r.start_time < now() - interval '30 days'
    and r.jobid not in (select j.jobid from cron.job j where j.jobname not like 'pretzuri\_%');
$$;
revoke execute on function public.purge_cron_history() from public, anon, authenticated;
