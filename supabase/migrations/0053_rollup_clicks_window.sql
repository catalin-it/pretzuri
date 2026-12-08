-- 0053: rollup_clicks re-aggregates the last 7 finished days instead of only yesterday (review of 0052). A night the
-- cron job misses is then filled in on the next run instead of being lost when raw clicks are deleted after 30 days.
-- The upsert recomputes each day from the raw rows (all still present: raw clicks are kept 30 days), so re-running
-- is idempotent. Unchanged: today is never rolled up; raw clicks older than 30 days are deleted.

create or replace function public.rollup_clicks()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today_start timestamptz := date_trunc('day', now() at time zone 'Europe/Bucharest') at time zone 'Europe/Bucharest';
begin
  insert into public.click_daily (day, offer_id, merchant_id, source, clicks, bot_clicks)
  select (clicked_at at time zone 'Europe/Bucharest')::date, offer_id, merchant_id, source,
         count(*) filter (where not is_bot), count(*) filter (where is_bot)
  from public.clicks
  where clicked_at < today_start
    and clicked_at >= ((now() at time zone 'Europe/Bucharest')::date - 7)::timestamp at time zone 'Europe/Bucharest'
  group by 1, 2, 3, 4
  on conflict (day, offer_id, source) do update
    set clicks = excluded.clicks, bot_clicks = excluded.bot_clicks, merchant_id = excluded.merchant_id;
  delete from public.clicks where clicked_at < now() - interval '30 days';
end $$;
revoke execute on function public.rollup_clicks() from public, anon, authenticated;
