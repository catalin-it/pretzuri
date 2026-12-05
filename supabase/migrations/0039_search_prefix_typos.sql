-- Search: word prefixes and typo tolerance (ROADMAP Phase 7).
-- Before: full-text (exact words) OR trigram similarity of the WHOLE title, so a short query with a typo
-- ("samsng", "lapotp") or an unfinished word ("iphon") found nothing, and "laptop" missed products whose only link
-- to the word is the category "Laptopuri" (the simple dictionary does not stem).
-- Now a product matches when any of these holds:
--   1. websearch full-text query (as before: "quoted phrase", or, -exclusion);
--   2. every query word as a prefix: letters-only words of 2+ characters get :* ("laptop" -> "laptopuri",
--      "iphon" -> "iphone", "tv" -> "TVs"); numbers and words with digits stay exact ("15" must not match "150W");
--      punctuation splits words ("wi-fi" -> wi & fi);
--   3. ONLY when 1 and 2 find nothing in the category (user filters ignored, so the decision is the same in
--      search_products and search_facets): pg_trgm word similarity >= 0.4 to the closest part of the title, for
--      typos ("samsng", "lapotp"). As a fallback it cannot pull TVs into "telefon".
-- 2 and 3 are off for queries with operators (a quoted phrase, -word, or), which keep the exact websearch meaning.
-- The query is capped at 200 characters. Relevance = full-text rank + prefix rank + word similarity.
-- Typo matching uses the `<%` operator (GIN trigram index); its threshold is set per function. pg_trgm is loaded
-- first so the setting is known (otherwise CREATE FUNCTION ... SET is refused for a non-superuser).
select extensions.similarity('a', 'a');

-- Prefix tsquery from free text (normalized: lowercase, unaccented). Null for operator queries or no words.
create or replace function public.search_prefix_tsquery(p_query text)
returns tsquery
language sql
stable
parallel safe
set search_path = ''
as $$
  select case when count(*) = 0 or coalesce(p_query, '') ~* '(^|\s)-\S|"[^"]*"|\mor\M' then null
              else to_tsquery('public.simple_unaccent',
                     string_agg(w || case when w ~ '^[a-z]{2,}$' then ':*' else '' end, ' & ')) end
  from regexp_split_to_table(public.norm_text(left(coalesce(p_query, ''), 200)), '[^a-z0-9]+') as w
  where w <> ''
$$;
revoke execute on function public.search_prefix_tsquery(text) from public;
grant execute on function public.search_prefix_tsquery(text) to anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.search_products(p_query text DEFAULT NULL::text, p_category_path text DEFAULT NULL::text, p_brand_ids bigint[] DEFAULT NULL::bigint[], p_merchant_ids bigint[] DEFAULT NULL::bigint[], p_price_min numeric DEFAULT NULL::numeric, p_price_max numeric DEFAULT NULL::numeric, p_specs jsonb DEFAULT NULL::jsonb, p_sort text DEFAULT 'relevance'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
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
      and (p_merchant_ids is null or exists (
            select 1 from public.offers o
            where o.product_id = p.id and o.is_active and o.merchant_id = any (p_merchant_ids)))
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
