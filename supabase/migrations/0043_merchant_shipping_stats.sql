-- 0043: merchant_shipping_stats(p_merchant_id) for the merchant page: what the shop's active offers on Pretzuri say
-- about delivery (share with free shipping, paid shipping range, the delivery time it states most often). Computed
-- from feed data only; nothing is estimated. Security invoker: RLS applies (active offers of active shops only).
-- Only RON offers count (amounts are shown in lei). Served by offers_merchant_product_idx (0009), no new index.

create or replace function public.merchant_shipping_stats(p_merchant_id bigint)
returns table (
  offers int,
  known int,
  free int,
  min_paid numeric,
  max_paid numeric,
  common_days text,
  common_days_count int
)
language sql
stable
set search_path = public
as $$
  with o as (
    select ofr.shipping_cost, nullif(btrim(ofr.shipping_days), '') as days
    from public.offers ofr
    join public.merchants m on m.id = ofr.merchant_id and m.is_active
    where ofr.merchant_id = p_merchant_id and ofr.is_active and ofr.currency = 'RON'
  ),
  d as (
    select days, count(*)::int as n
    from o
    where days is not null
    group by days
    order by n desc, days
    limit 1
  )
  select count(*)::int,
         count(o.shipping_cost)::int,
         count(*) filter (where o.shipping_cost = 0)::int,
         min(o.shipping_cost) filter (where o.shipping_cost > 0),
         max(o.shipping_cost) filter (where o.shipping_cost > 0),
         (select days from d),
         coalesce((select n from d), 0)
  from o
$$;
comment on function public.merchant_shipping_stats(bigint) is
  'Merchant page: delivery facts from the shop''s active offers (free share, paid range, most stated delivery time).';
revoke execute on function public.merchant_shipping_stats(bigint) from public;
grant execute on function public.merchant_shipping_stats(bigint) to anon, authenticated;
