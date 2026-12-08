-- 0067: set a product's category and brand from its admin page (DECISIONS "Data-quality links"). The data-quality
-- report (/admin/quality) links products without a category or brand straight to these fields.
-- An empty value leaves the field unchanged (the report fixes gaps; nothing is cleared by accident). The brand is
-- found like the worker does (brands.name_norm, then brand_aliases.alias_norm) and created when unknown. The worker
-- never overwrites a product's category or brand once set, so the fix stays.

create or replace function public.admin_set_product_details(
  p_product_id bigint,
  p_category_path text default null,
  p_brand text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me uuid := public.admin_guard();
  v_cat bigint;
  v_brand bigint;
  brand_name text := nullif(btrim(regexp_replace(coalesce(p_brand, ''), '\s+', ' ', 'g')), '');
  base_slug text;
  i int := 0;
  cur record;
begin
  select p.category_id, p.brand_id, p.status into cur from public.products p where p.id = p_product_id for update;
  if not found or cur.status = 'merged' then
    raise exception 'product not found' using errcode = 'P0002';
  end if;

  if nullif(btrim(coalesce(p_category_path, '')), '') is not null then
    select c.id into v_cat from public.categories c where c.path = btrim(p_category_path);
    if v_cat is null then
      raise exception 'category not found' using errcode = 'P0002';
    end if;
  end if;

  if brand_name is not null then
    if char_length(brand_name) > 80 then
      raise exception 'brand too long' using errcode = '22023';
    end if;
    select b.id into v_brand from public.brands b where b.name_norm = public.norm_text(brand_name);
    if v_brand is null then
      select a.brand_id into v_brand from public.brand_aliases a where a.alias_norm = public.norm_text(brand_name);
    end if;
    if v_brand is null then
      base_slug := left(public.slugify(brand_name), 60);
      while v_brand is null and i < 5 loop
        insert into public.brands (name, slug)
        values (brand_name, case when i = 0 then base_slug else base_slug || '-' || substr(md5(random()::text), 1, 4) end)
        on conflict do nothing
        returning id into v_brand;
        if v_brand is null then
          -- Lost a race on name_norm, or the slug is taken by another brand: look the name up again.
          select b.id into v_brand from public.brands b where b.name_norm = public.norm_text(brand_name);
        end if;
        i := i + 1;
      end loop;
      if v_brand is null then
        raise exception 'brand not created' using errcode = 'P0001';
      end if;
    end if;
  end if;

  update public.products p
  set category_id = coalesce(v_cat, p.category_id),
      brand_id = coalesce(v_brand, p.brand_id)
  where p.id = p_product_id;

  perform public.admin_log(me, 'product_details', 'product', p_product_id::text, null,
    jsonb_build_object('category_from', cur.category_id, 'category_to', coalesce(v_cat, cur.category_id),
                       'brand_from', cur.brand_id, 'brand_to', coalesce(v_brand, cur.brand_id)));
  return jsonb_build_object('category_id', coalesce(v_cat, cur.category_id), 'brand_id', coalesce(v_brand, cur.brand_id));
end $$;
revoke execute on function public.admin_set_product_details(bigint, text, text) from public, anon;
grant execute on function public.admin_set_product_details(bigint, text, text) to authenticated;
