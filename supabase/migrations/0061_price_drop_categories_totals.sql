-- 0061: price_drop_categories counts every current drop (fix of 0060, which read price_drops() through its 60-row cap).
-- Per top-level category it takes price_drops(<path>)'s total_count (the subtree's full count, same Omnibus rules).
-- One price_drops() call per top-level category with products: a handful of calls on the home page.

create or replace function public.price_drop_categories(p_limit int default 6)
returns table (path text, name_ro text, name_en text, drops bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select x.path, x.name_ro, x.name_en, x.drops
  from (
    select top.path, top.name_ro, top.name_en,
           coalesce((select d.total_count from public.price_drops(top.path, 'newest', 1, 0) d limit 1), 0) as drops
    from public.categories top
    where top.parent_id is null
  ) x
  where x.drops > 0
  order by x.drops desc, x.path
  limit least(greatest(coalesce(p_limit, 6), 1), 20)
$$;
