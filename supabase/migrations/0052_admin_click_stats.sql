-- 0052: clicks per shop per day for admins (DECISIONS "Admin click stats"), for affiliate reconciliation.
-- Days already rolled up come from click_daily; days without any click_daily row (today, or a day the rollup has not
-- reached yet) are counted from the raw clicks (kept 30 days). Only counts, shop and day: no personal data exists in
-- either table (AGENTS rule 8). Security invoker: the admin-only RLS policies of both tables apply.

create or replace function public.admin_click_stats(p_days int default 30)
returns table (merchant_id bigint, merchant_name text, day date, clicks bigint, bot_clicks bigint)
language sql
stable
security invoker
set search_path = public
as $$
  with bounds as (
    select (now() at time zone 'Europe/Bucharest')::date as today,
           least(greatest(coalesce(p_days, 30), 1), 90) as n
  ),
  rolled as (
    select d.merchant_id, d.day, sum(d.clicks)::bigint as clicks, sum(d.bot_clicks)::bigint as bot_clicks
    from public.click_daily d, bounds b
    where d.day > b.today - b.n and d.day <= b.today
    group by d.merchant_id, d.day
  ),
  raw as (
    select c.merchant_id, (c.clicked_at at time zone 'Europe/Bucharest')::date as day,
           count(*) filter (where not c.is_bot)::bigint as clicks,
           count(*) filter (where c.is_bot)::bigint as bot_clicks
    from public.clicks c, bounds b
    where c.clicked_at >= ((b.today - b.n + 1)::timestamp at time zone 'Europe/Bucharest')
    group by 1, 2
  )
  select x.merchant_id, m.name, x.day, x.clicks, x.bot_clicks
  from (
    select * from rolled
    union all
    select r.* from raw r where not exists (select 1 from rolled d where d.day = r.day)
  ) x
  join public.merchants m on m.id = x.merchant_id
  order by m.name, x.merchant_id, x.day
$$;
revoke execute on function public.admin_click_stats(int) from public, anon;
grant execute on function public.admin_click_stats(int) to authenticated, service_role;
