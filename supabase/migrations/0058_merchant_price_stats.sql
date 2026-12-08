-- 0058: merchant_price_stats(p_merchant_id) for the merchant page (DECISIONS "Merchant lowest-price share"): among the
-- shop's listed products that at least one other shop also sells, how many it offers at the lowest total price.
-- Same key as the offer ranking (total_price = price + shipping, or price alone when shipping is unknown); a tie
-- counts as lowest for every tied shop. Facts computed the same way for every shop; the offer order is unchanged.
-- Active offers of active shops on active products, RON only. Security invoker: the catalog RLS applies.

create or replace function public.merchant_price_stats(p_merchant_id bigint)
returns table (compared int, lowest int)
language sql
stable
security invoker
set search_path = public
as $$
  with live as (
    select o.product_id, o.merchant_id, o.total_price
    from public.offers o
    join public.merchants m on m.id = o.merchant_id and m.is_active
    join public.products p on p.id = o.product_id and p.status = 'active'
    where o.is_active and o.currency = 'RON'
  ),
  per_product as (
    select l.product_id,
           min(l.total_price) filter (where l.merchant_id = p_merchant_id) as mine,
           min(l.total_price) filter (where l.merchant_id <> p_merchant_id) as others
    from live l
    where l.product_id in (select product_id from live where merchant_id = p_merchant_id)
    group by l.product_id
  )
  select count(*)::int, count(*) filter (where mine <= others)::int
  from per_product
  where others is not null
$$;
revoke execute on function public.merchant_price_stats(bigint) from public;
grant execute on function public.merchant_price_stats(bigint) to anon, authenticated;
