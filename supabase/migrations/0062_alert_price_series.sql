-- 0062: alert_price_series(p_days) for the account alerts page: the lowest offer price per day over the last p_days
-- days (Europe/Bucharest) for every product the caller has a price alert on, in one call (no per-alert queries).
-- Same rule as the product chart (dailyMinSeries): each active offer keeps its last recorded price until the next
-- change; days before an offer's first record are skipped. Security invoker: the caller's own alerts (RLS) and the
-- public catalog only; anon gets nothing (auth.uid() is null).

create or replace function public.alert_price_series(p_days int default 30)
returns table (product_id bigint, day date, min_price numeric)
language sql
stable
security invoker
set search_path = public
as $$
  with bounds as (
    select (now() at time zone 'Europe/Bucharest')::date as today,
           least(greatest(coalesce(p_days, 30), 2), 90) as n
  ),
  prods as (
    select distinct a.product_id from public.price_alerts a where a.user_id = auth.uid()
  ),
  days as (
    select (b.today - g)::date as d from bounds b, generate_series(0, b.n - 1) g
  ),
  offs as (
    select o.id, o.product_id from public.offers o join prods p on p.product_id = o.product_id where o.is_active
  )
  select o.product_id, d.d, min(last.price)
  from offs o
  cross join days d
  cross join lateral (
    select ph.price
    from public.price_history ph
    where ph.offer_id = o.id
      and ph.recorded_at < ((d.d + 1)::timestamp at time zone 'Europe/Bucharest')
    order by ph.recorded_at desc
    limit 1
  ) last
  group by o.product_id, d.d
  order by o.product_id, d.d
$$;
revoke execute on function public.alert_price_series(int) from public, anon;
grant execute on function public.alert_price_series(int) to authenticated;
