-- 0074: purge_cron_history() (0070) kept the history of every job not named 'pretzuri_%' by excluding
-- `jobid not in (select jobid from cron.job where jobname not like 'pretzuri\_%')`. An unnamed job (jobname null,
-- allowed by pg_cron) makes `null not like ...` null, so that job fell out of the list and its history was purged.
-- Now only the history of our own jobs, or of jobs that no longer exist, is purged; unnamed jobs are kept.

create or replace function public.purge_cron_history()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from cron.job_run_details r
  where r.start_time < now() - interval '30 days'
    and not exists (
      select 1 from cron.job j
      where j.jobid = r.jobid and (j.jobname is null or j.jobname not like 'pretzuri\_%')
    );
$$;
revoke execute on function public.purge_cron_history() from public, anon, authenticated;
