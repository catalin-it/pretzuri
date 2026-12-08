-- 0055: data-quality report for admins (/admin/quality, DECISIONS "Admin data-quality report"). Read-only, catalog data
-- only (no personal data). Covers active products that have at least one active offer (what visitors see):
--   no_image    image_path is null
--   no_category category_id is null
--   no_brand    brand_id is null
--   no_code     no GTIN and no MPN (matching falls back to the title)
-- plus active offers without a shipping cost, per shop (the ranking then uses the price alone).
-- Security invoker (the catalog RLS applies) and an explicit admin check, so non-admins get an error, not counts.

create or replace function public.admin_quality_counts()
returns table (issue text, n bigint)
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
  with p as (
    select * from public.products where status = 'active' and offer_count > 0
  )
  select 'no_image'::text, count(*) filter (where p.image_path is null) from p
  union all select 'no_category', count(*) filter (where p.category_id is null) from p
  union all select 'no_brand', count(*) filter (where p.brand_id is null) from p
  union all select 'no_code', count(*) filter (where cardinality(p.gtins) = 0 and p.mpn_norm is null) from p
  union all select 'listed', count(*) from p;
end $$;

create or replace function public.admin_quality_products(p_issue text, p_limit int default 50)
returns table (id bigint, slug text, title text, offer_count int, min_price numeric)
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_issue not in ('no_image', 'no_category', 'no_brand', 'no_code') then
    raise exception 'unknown issue' using errcode = '22023';
  end if;
  -- Most visible first: the products with the most offers.
  return query
  select p.id, p.slug, p.title, p.offer_count, p.min_price
  from public.products p
  where p.status = 'active' and p.offer_count > 0
    and case p_issue
          when 'no_image' then p.image_path is null
          when 'no_category' then p.category_id is null
          when 'no_brand' then p.brand_id is null
          else cardinality(p.gtins) = 0 and p.mpn_norm is null
        end
  order by p.offer_count desc, p.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;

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
  join public.merchants m on m.id = o.merchant_id
  where o.is_active
  group by m.id, m.name
  having count(*) filter (where o.shipping_cost is null) > 0
  order by 3 desc, m.name;
end $$;

revoke execute on function public.admin_quality_counts() from public, anon;
revoke execute on function public.admin_quality_products(text, int) from public, anon;
revoke execute on function public.admin_quality_shipping() from public, anon;
grant execute on function public.admin_quality_counts() to authenticated;
grant execute on function public.admin_quality_products(text, int) to authenticated;
grant execute on function public.admin_quality_shipping() to authenticated;
