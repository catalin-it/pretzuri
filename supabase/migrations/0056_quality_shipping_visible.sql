-- 0056: admin_quality_shipping counts only offers visitors can see (review of 0055): active offer of an active shop on an
-- active product. Admin RLS would otherwise also include offers of deactivated shops and hidden/merged products.

create or replace function public.admin_quality_shipping()
returns table (merchant_id bigint, merchant_name text, missing bigint, total bigint)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
  select m.id, m.name, count(*) filter (where o.shipping_cost is null), count(*)
  from public.offers o
  join public.merchants m on m.id = o.merchant_id and m.is_active
  join public.products p on p.id = o.product_id and p.status = 'active'
  where o.is_active
  group by m.id, m.name
  having count(*) filter (where o.shipping_cost is null) > 0
  order by 3 desc, m.name;
end $$;
