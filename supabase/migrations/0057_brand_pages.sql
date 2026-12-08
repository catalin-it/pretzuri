-- 0057: brand pages (/brand/<slug>, DECISIONS "Brand pages"). Brands with at least one listed product (active, with
-- an active offer) and their product counts: used by the brand page (404 when the count is 0) and the sitemap.
-- Public catalog data only; security invoker, so the catalog RLS applies.

create or replace function public.brand_product_counts(p_slug text default null)
returns table (id bigint, slug text, name text, product_count bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select b.id, b.slug, b.name, count(p.id)
  from public.brands b
  join public.products p on p.brand_id = b.id and p.status = 'active' and p.offer_count > 0
  where p_slug is null or b.slug = p_slug
  group by b.id, b.slug, b.name
  order by b.id
$$;
grant execute on function public.brand_product_counts(text) to anon, authenticated;
