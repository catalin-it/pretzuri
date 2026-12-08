-- 0059: merchant_price_stats without a full scan (review of 0058). Starts from the shop's own active offers
-- (offers_merchant_product_idx) and, per product, looks up the other shops' lowest total price; same semantics as
-- 0058 (ranking key total_price, active offers of active shops on active products, RON, ties count as lowest).

create or replace function public.merchant_price_stats(p_merchant_id bigint)
returns table (compared int, lowest int)
language sql
stable
security invoker
set search_path = public
as $$
  with mine as (
    select o.product_id, min(o.total_price) as price
    from public.offers o
    join public.merchants m on m.id = o.merchant_id and m.is_active
    join public.products p on p.id = o.product_id and p.status = 'active'
    where o.merchant_id = p_merchant_id and o.is_active and o.currency = 'RON'
    group by o.product_id
  ),
  cmp as (
    select mine.price,
           (select min(x.total_price)
            from public.offers x
            join public.merchants mx on mx.id = x.merchant_id and mx.is_active
            where x.product_id = mine.product_id and x.merchant_id <> p_merchant_id
              and x.is_active and x.currency = 'RON') as others
    from mine
  )
  select count(*)::int, count(*) filter (where price <= others)::int
  from cmp
  where others is not null
$$;
