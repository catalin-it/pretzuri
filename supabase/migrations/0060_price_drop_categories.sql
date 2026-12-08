-- 0060: price_drop_categories(p_limit) for the home page (DECISIONS "Drops by category"): the top-level categories with
-- the most current price drops. Reuses price_drops() so the Omnibus rules (reference = lowest price of the last 30
-- days, best offer only) are defined in one place; each drop counts for the top-level category of its product.
-- Security invoker: the catalog RLS applies. Capped at 2000 drops read (enough for ranking a handful of categories).

create or replace function public.price_drop_categories(p_limit int default 6)
returns table (path text, name_ro text, name_en text, drops bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select top.path, top.name_ro, top.name_en, count(*)
  from public.price_drops(null, 'newest', 2000, 0) d
  join public.products p on p.slug = d.product_slug
  join public.categories c on c.id = p.category_id
  join public.categories top on top.path = split_part(c.path, '/', 1)
  group by top.path, top.name_ro, top.name_en
  order by count(*) desc, top.path
  limit least(greatest(coalesce(p_limit, 6), 1), 20)
$$;
grant execute on function public.price_drop_categories(int) to anon, authenticated;
