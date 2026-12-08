-- 0063: one source for the price drop set (scale check 2026-12-08: at 50k offers price_drop_categories ran price_drops
-- once per top-level category, ~5 s). price_drops_rows(p_category_path) holds the CTEs of price_drops (0042)
-- unchanged and returns every current drop (one per product), unsorted and unpaged. price_drops keeps its signature,
-- result and ordering and now selects from it; price_drop_categories reads it once and groups by top-level category.
-- Security invoker throughout (catalog RLS applies).

create or replace function public.price_drops_rows(p_category_path text default null)
returns table (
  offer_id bigint,
  price numeric,
  lowest_30d numeric,
  percent int,
  period_start timestamptz,
  history_days int,
  merchant_name text,
  product_id bigint,
  product_slug text,
  product_title text,
  product_image_path text
)
language sql
stable
set search_path = public
as $$
  with cand as (
    -- A current price period that started in the last 30 days has a row with the current price in that window.
    select distinct ph.offer_id
    from public.price_history ph
    join public.offers oc on oc.id = ph.offer_id and ph.price = oc.price
    where ph.recorded_at > now() - interval '30 days'
  ),
  eligible as materialized (
    -- Cheap filters first, so the history functions below run only for offers that could be listed: active offer of
    -- an active shop, not out of stock, active product in the category, and no cheaper live offer for the product
    -- (checked against the offers: products.min_price lags until refresh_product_stats runs).
    select o.id, o.price, o.total_price, o.product_id, o.merchant_id, public.offer_tracked_since(o.id) as tracked_since
    from cand
    join public.offers o on o.id = cand.offer_id
    join public.merchants om on om.id = o.merchant_id and om.is_active
    join public.products p on p.id = o.product_id and p.status = 'active'
    where o.is_active and o.availability <> 'out_of_stock'
      and (p_category_path is null or p.category_id in (select public.category_subtree(p_category_path)))
      and not exists (
        select 1 from public.offers o2
        join public.merchants m2 on m2.id = o2.merchant_id and m2.is_active
        where o2.product_id = o.product_id and o2.is_active and o2.total_price < o.total_price
      )
  ),
  periods as materialized (
    select e.*, public.offer_price_period_start(e.id) as start
    from eligible e
  ),
  drops as (
    select pr.*, l.lowest, floor((l.lowest - pr.price) / l.lowest * 100)::int as pct
    from periods pr
    cross join lateral (select public.offer_lowest_30d(pr.id) as lowest) l
    where pr.start > now() - interval '30 days'
      and l.lowest > pr.price
  ),
  best as (
    -- One row per product (several shops can share the best total price).
    select distinct on (d.product_id) d.*
    from drops d
    where d.pct >= 1
    order by d.product_id, d.pct desc, d.id
  )
  select b.id, b.price, b.lowest, b.pct, b.start,
         least(30, greatest(0, extract(day from b.start - b.tracked_since)::int)),
         m.name, p.id, p.slug, p.title, p.image_path
  from best b
  join public.products p on p.id = b.product_id
  join public.merchants m on m.id = b.merchant_id and m.is_active
$$;
revoke execute on function public.price_drops_rows(text) from public;
grant execute on function public.price_drops_rows(text) to anon, authenticated;

create or replace function public.price_drops(
  p_category_path text default null,
  p_sort text default 'newest',
  p_limit int default 24,
  p_offset int default 0
)
returns table (
  offer_id bigint,
  price numeric,
  lowest_30d numeric,
  percent int,
  period_start timestamptz,
  history_days int,
  merchant_name text,
  product_slug text,
  product_title text,
  product_image_path text,
  total_count bigint
)
language sql
stable
set search_path = public
as $$
  select r.offer_id, r.price, r.lowest_30d, r.percent, r.period_start, r.history_days, r.merchant_name,
         r.product_slug, r.product_title, r.product_image_path, count(*) over ()
  from public.price_drops_rows(p_category_path) r
  order by
    case when p_sort = 'percent' then r.percent end desc nulls last,
    case when p_sort = 'price_asc' then r.price end asc nulls last,
    r.period_start desc, r.offer_id
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

create or replace function public.price_drop_categories(p_limit int default 6)
returns table (path text, name_ro text, name_en text, drops bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select top.path, top.name_ro, top.name_en, count(*)
  from public.price_drops_rows(null) r
  join public.products p on p.id = r.product_id
  join public.categories c on c.id = p.category_id
  join public.categories top on top.path = split_part(c.path, '/', 1) and top.parent_id is null
  group by top.path, top.name_ro, top.name_en
  order by count(*) desc, top.path
  limit least(greatest(coalesce(p_limit, 6), 1), 20)
$$;
