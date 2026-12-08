-- 0047: similar products on the product page (DECISIONS "Similar products").
-- Same category, active, with offers, not the product itself; ordered by title similarity (pg_trgm on title_norm),
-- then by offer count. Below a minimum similarity nothing is returned, so unrelated products never appear just
-- because they share a category. Security invoker: RLS on products applies (anon sees active products only).

-- Load pg_trgm first so the function-level pg_trgm setting is known (as in 0039).
select extensions.similarity('a', 'a');

create or replace function public.similar_products(p_product_id bigint, p_limit int default 6)
returns table (
  id bigint,
  slug text,
  title text,
  brand_name text,
  image_path text,
  min_price numeric,
  offer_count int,
  similarity real
)
language sql
stable
security invoker
set search_path = public, extensions
-- The % operator uses this threshold and the GIN trigram index on title_norm (no per-row scan of the category).
set pg_trgm.similarity_threshold = '0.2'
as $$
  with me as (
    select p.id, p.category_id, p.title_norm from public.products p
    where p.id = p_product_id and p.status = 'active' and p.category_id is not null
  )
  select s.id, s.slug, s.title, b.name, s.image_path, s.min_price, s.offer_count,
         extensions.similarity(s.title_norm, me.title_norm) as sim
  from me
  join public.products s on s.category_id = me.category_id
  left join public.brands b on b.id = s.brand_id
  where s.status = 'active' and s.offer_count > 0 and s.id <> me.id
    and s.title_norm operator(extensions.%) me.title_norm
  order by sim desc, s.offer_count desc, s.id
  limit least(greatest(coalesce(p_limit, 6), 1), 12)
$$;
revoke execute on function public.similar_products(bigint, int) from public;
grant execute on function public.similar_products(bigint, int) to anon, authenticated, service_role;
