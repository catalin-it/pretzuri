-- 0042: price_drops() for the home page and the /reduceri page (DECISIONS "Price drops").
-- A product is listed when one of its active offers is a reduction by our Omnibus rule: the current price is at least
-- 1% below offer_lowest_30d (our lowest price of the 30 days before the current price period), the current price
-- period started in the last 30 days, the offer is not out of stock and it is the product's best total price now.
-- The shop's own old_price plays no part (recent_price_drops listed offers by old_price only, so the home page showed
-- "drops" that the product page did not call reductions). Security invoker: RLS applies (active rows only).

-- Candidates are offers with a price change in the last 30 days.
create index if not exists price_history_recorded_idx on public.price_history (recorded_at desc);

-- Start of the offer's current price period: the first history row with the current price after the last row with a
-- different price (same definition as inside offer_lowest_30d). Null when the offer has no history.
create or replace function public.offer_price_period_start(p_offer_id bigint)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select min(ph.recorded_at)
  from public.price_history ph
  join public.offers o on o.id = ph.offer_id
  where ph.offer_id = p_offer_id and ph.price = o.price
    and ph.recorded_at > coalesce(
      (select max(d.recorded_at) from public.price_history d where d.offer_id = p_offer_id and d.price <> o.price),
      '-infinity')
$$;
revoke execute on function public.offer_price_period_start(bigint) from public;
grant execute on function public.offer_price_period_start(bigint) to anon, authenticated;

-- Since when we have price data for the offer: its first history row, never earlier than first_seen_at (so a label
-- "tracked N days" cannot overstate our data if history started later or was purged).
create or replace function public.offer_tracked_since(p_offer_id bigint)
returns timestamptz
language sql
stable
set search_path = public
as $$
  select greatest(o.first_seen_at, coalesce(
           (select min(ph.recorded_at) from public.price_history ph where ph.offer_id = p_offer_id), o.first_seen_at))
  from public.offers o
  where o.id = p_offer_id
$$;
revoke execute on function public.offer_tracked_since(bigint) from public;
grant execute on function public.offer_tracked_since(bigint) to anon, authenticated;

-- history_days = how many of the 30 days before the current price period we tracked the offer (the window that
-- offer_lowest_30d looks at), not the days since first seen. Return type and ordering unchanged (DECISIONS "Ranking").
create or replace function public.product_offers(p_product_id bigint)
returns table (
  offer_id bigint,
  merchant_id bigint,
  merchant_slug text,
  merchant_name text,
  merchant_rating numeric,
  merchant_rating_count int,
  has_affiliate boolean,
  title text,
  price numeric,
  old_price numeric,
  currency char(3),
  shipping_cost numeric,
  shipping_days text,
  total_price numeric,
  availability text,
  lowest_30d numeric,
  history_days int,
  last_seen_at timestamptz
)
language sql
stable
set search_path = public
as $$
  select o.id, m.id, m.slug, m.name, m.rating_avg, m.rating_count, (o.affiliate_url is not null),
         o.title, o.price, o.old_price, o.currency, o.shipping_cost, o.shipping_days, o.total_price,
         o.availability, public.offer_lowest_30d(o.id),
         least(30, greatest(0, extract(day from
           coalesce(public.offer_price_period_start(o.id), now()) - public.offer_tracked_since(o.id))::int)),
         o.last_seen_at
  from public.offers o
  join public.merchants m on m.id = o.merchant_id and m.is_active
  where o.product_id = p_product_id and o.is_active
  order by o.total_price asc,
           case o.availability when 'in_stock' then 0 when 'limited' then 1 when 'preorder' then 2
                               when 'unknown' then 3 else 4 end,
           m.rating_avg desc nulls last,
           m.name asc
$$;

-- Dropped first so a re-apply with a changed return type works (DEV only ever had an earlier draft).
drop function if exists public.price_drops(text, text, int, int);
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
         m.name, p.slug, p.title, p.image_path,
         count(*) over ()
  from best b
  join public.products p on p.id = b.product_id
  join public.merchants m on m.id = b.merchant_id and m.is_active
  order by
    case when p_sort = 'percent' then b.pct end desc nulls last,
    case when p_sort = 'price_asc' then b.price end asc nulls last,
    b.start desc, b.id
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
comment on function public.price_drops(text, text, int, int) is
  'Current reductions by the Omnibus rule (price below our 30-day lowest), one per product. p_sort: newest | percent | price_asc.';
revoke execute on function public.price_drops(text, text, int, int) from public;
grant execute on function public.price_drops(text, text, int, int) to anon, authenticated;

-- recent_price_drops stays until the next PROD release has shipped the web app that no longer calls it (a running
-- 0.10.0 web container would fail on the home page between db-migrate and deploy-web); drop it in a later migration.
