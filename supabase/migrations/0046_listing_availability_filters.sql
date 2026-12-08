-- 0046: listing filters "in stock only" and "free shipping" (DECISIONS "Listing availability filters").
-- search_products gets p_in_stock / p_free_shipping (default false: existing callers, including the PROD web app,
-- keep working). In stock = an active offer with availability in_stock or limited; free shipping = an active offer
-- with shipping_cost = 0 (null = unknown, not free). Offer-level filters (shop, in stock, free shipping) must hold
-- for the same offer. search_facets adds the two counts over the unfiltered set, like the other facets.
-- The old 10-argument search_products is dropped so named-argument calls are never ambiguous.

-- Load pg_trgm first so the function-level pg_trgm setting is known (as in 0039).
select extensions.similarity('a', 'a');

drop function public.search_products(text, text, bigint[], bigint[], numeric, numeric, jsonb, text, integer, integer);

CREATE OR REPLACE FUNCTION public.search_products(p_query text DEFAULT NULL::text, p_category_path text DEFAULT NULL::text, p_brand_ids bigint[] DEFAULT NULL::bigint[], p_merchant_ids bigint[] DEFAULT NULL::bigint[], p_price_min numeric DEFAULT NULL::numeric, p_price_max numeric DEFAULT NULL::numeric, p_specs jsonb DEFAULT NULL::jsonb, p_sort text DEFAULT 'relevance'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0, p_in_stock boolean DEFAULT false, p_free_shipping boolean DEFAULT false)
 RETURNS TABLE(id bigint, slug text, title text, brand_name text, category_path text, image_path text, min_price numeric, max_price numeric, offer_count integer, rank real, total_count bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
 SET pg_trgm.word_similarity_threshold TO '0.4'
AS $function$
  with q as (
    select nullif(btrim(left(p_query, 200)), '') as raw,
           case when nullif(btrim(left(p_query, 200)), '') is null then null
                else websearch_to_tsquery('public.simple_unaccent', left(p_query, 200)) end as tsq,
           public.search_prefix_tsquery(p_query) as ptsq,
           public.norm_text(left(coalesce(p_query, ''), 200)) as norm
  ),
  -- Does anything in the category match exactly or by prefix? Then no typo matches (same in both functions).
  strict_hit as (
    select q.raw is not null and exists (
      select 1 from public.products s
      where s.status = 'active' and s.offer_count > 0
        and (p_category_path is null or s.category_id in (select public.category_subtree(p_category_path)))
        and (s.search_tsv @@ q.tsq or coalesce(s.search_tsv @@ q.ptsq, false))
    ) as v
    from q
  ),
  base as (
    select p.*,
      case when q.raw is null then 0::real
           else (ts_rank(p.search_tsv, q.tsq) + coalesce(ts_rank(p.search_tsv, q.ptsq), 0)
                 + word_similarity(q.norm, p.title_norm))::real end as rnk
    from public.products p, q, strict_hit h
    where p.status = 'active'
      and p.offer_count > 0
      and (p_category_path is null or p.category_id in (select public.category_subtree(p_category_path)))
      and (p_brand_ids is null or p.brand_id = any (p_brand_ids))
      and (p_price_min is null or p.min_price >= p_price_min)
      and (p_price_max is null or p.min_price <= p_price_max)
      -- Offer-level filters must hold for the SAME offer ("free shipping at shop X", "in stock at shop X").
      and ((p_merchant_ids is null and not coalesce(p_in_stock, false) and not coalesce(p_free_shipping, false))
           or exists (
            select 1 from public.offers o
            where o.product_id = p.id and o.is_active
              and (p_merchant_ids is null or o.merchant_id = any (p_merchant_ids))
              and (not coalesce(p_in_stock, false) or o.availability in ('in_stock', 'limited'))
              and (not coalesce(p_free_shipping, false) or o.shipping_cost = 0)))
      and (q.raw is null or p.search_tsv @@ q.tsq or coalesce(p.search_tsv @@ q.ptsq, false)
           or (q.ptsq is not null and not h.v and q.norm <% p.title_norm))
      and (p_specs is null or not exists (
            select 1 from jsonb_each(p_specs) f
            where not coalesce(jsonb_typeof(f.value) = 'array' and f.value @> (p.specs -> f.key), false)))
  )
  select b.id, b.slug, b.title, br.name, c.path, b.image_path, b.min_price, b.max_price, b.offer_count, b.rnk,
         count(*) over ()
  from base b
  left join public.brands br on br.id = b.brand_id
  left join public.categories c on c.id = b.category_id
  order by
    case when p_sort = 'price_asc' then b.min_price end asc nulls last,
    case when p_sort = 'price_desc' then b.min_price end desc nulls last,
    case when p_sort = 'offers' then b.offer_count end desc,
    case when p_sort = 'newest' then b.created_at end desc,
    case when p_sort = 'relevance' then b.rnk end desc,
    b.offer_count desc,
    b.id
  limit least(greatest(coalesce(p_limit, 24), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$function$;

CREATE OR REPLACE FUNCTION public.search_facets(p_query text DEFAULT NULL::text, p_category_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
 SET pg_trgm.word_similarity_threshold TO '0.4'
AS $function$
  with q as (
    select nullif(btrim(left(p_query, 200)), '') as raw,
           case when nullif(btrim(left(p_query, 200)), '') is null then null
                else websearch_to_tsquery('public.simple_unaccent', left(p_query, 200)) end as tsq,
           public.search_prefix_tsquery(p_query) as ptsq,
           public.norm_text(left(coalesce(p_query, ''), 200)) as norm
  ),
  -- Does anything in the category match exactly or by prefix? Then no typo matches (same in both functions).
  strict_hit as (
    select q.raw is not null and exists (
      select 1 from public.products s
      where s.status = 'active' and s.offer_count > 0
        and (p_category_path is null or s.category_id in (select public.category_subtree(p_category_path)))
        and (s.search_tsv @@ q.tsq or coalesce(s.search_tsv @@ q.ptsq, false))
    ) as v
    from q
  ),
  base as (
    select p.id, p.brand_id, p.min_price, p.specs
    from public.products p, q, strict_hit h
    where p.status = 'active' and p.offer_count > 0
      and (p_category_path is null or p.category_id in (select public.category_subtree(p_category_path)))
      and (q.raw is null or p.search_tsv @@ q.tsq or coalesce(p.search_tsv @@ q.ptsq, false)
           or (q.ptsq is not null and not h.v and q.norm <% p.title_norm))
  ),
  spec_keys as (
    select f ->> 'key' as key
    from public.categories c, jsonb_array_elements(c.spec_filters) f
    where p_category_path is not null and c.path = p_category_path
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'price', (select jsonb_build_object('min', min(min_price), 'max', max(min_price)) from base),
    'brands', coalesce((
      select jsonb_agg(jsonb_build_object('id', br.id, 'name', br.name, 'count', x.n) order by x.n desc, br.name)
      from (select brand_id, count(*) as n from base where brand_id is not null group by brand_id) x
      join public.brands br on br.id = x.brand_id), '[]'),
    -- Products in the base set with at least one active offer in stock / with free shipping (global counts,
    -- like the other facets).
    'in_stock', (select count(*) from base where exists (
      select 1 from public.offers o where o.product_id = base.id and o.is_active and o.availability in ('in_stock', 'limited'))),
    'free_shipping', (select count(*) from base where exists (
      select 1 from public.offers o where o.product_id = base.id and o.is_active and o.shipping_cost = 0)),
    'merchants', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'count', x.n) order by x.n desc, m.name)
      from (select o.merchant_id, count(distinct o.product_id) as n
            from public.offers o join base on base.id = o.product_id
            where o.is_active group by o.merchant_id) x
      join public.merchants m on m.id = x.merchant_id and m.is_active), '[]'),
    'specs', coalesce((
      select jsonb_object_agg(k.key, k.vals)
      from (
        select sk.key, jsonb_agg(jsonb_build_object('value', v.val, 'count', v.n) order by v.n desc) as vals
        from spec_keys sk
        join lateral (
          select base.specs -> sk.key as val, count(*) as n
          from base where base.specs ? sk.key
          group by 1 order by 2 desc limit 30
        ) v on true
        group by sk.key
      ) k), '{}')
  )
$function$;

-- The drop removed the explicit grants of 0009: restore them for the new signature.
grant execute on function public.search_products(text, text, bigint[], bigint[], numeric, numeric, jsonb, text, integer, integer, boolean, boolean)
  to anon, authenticated, service_role;
