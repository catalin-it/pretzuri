-- 0050: phrase synonyms (DECISIONS "Search synonyms", phrases). A synonym term may now be a phrase of 2-4 words
-- ("placa video", "masina de spalat vase"), next to single words. Prefix path only (search_prefix_tsquery); full-text
-- (path 1) and the typo fallback are unchanged.
--   * A phrase term matches a product whose text has ALL its words (any order, like the rest of the prefix path).
--   * In a query, the longest run of consecutive words that equals a phrase term of a group is replaced by:
--       (the same words as before, each with its own expansion) | (every term of the group(s)).
--     The first alternative keeps every result the query found before; synonyms only add results.
--   * A single query word that belongs to a group expands to all terms of the group, phrases included.
-- Words in a term: a-z0-9, the first 2-30 characters, the others 1-30, each optionally ending in * (prefix).

create or replace function public.search_synonym_terms(p_terms text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  res text[] := '{}';
  t text;
begin
  foreach t in array coalesce(p_terms, '{}') loop
    t := btrim(regexp_replace(public.norm_text(t), '\s+', ' ', 'g'));
    continue when t = '';
    if t !~ '^[a-z0-9]{2,30}\*?( [a-z0-9]{1,30}\*?){0,3}$' or char_length(t) > 60 then
      raise exception 'invalid synonym term: %', t using errcode = '22023';
    end if;
    if not t = any(res) then res := res || t; end if;
  end loop;
  if cardinality(res) < 2 or cardinality(res) > 12 then
    raise exception 'a synonym group needs 2 to 12 terms' using errcode = '22023';
  end if;
  return res;
end $$;
revoke execute on function public.search_synonym_terms(text[]) from public;
grant execute on function public.search_synonym_terms(text[]) to authenticated, service_role;

-- tsquery fragment for one stored term: "telefo*" -> telefo:*, "tv" -> tv, "placa video" -> (placa & video).
create or replace function public.search_term_tsq(p_term text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case when count(*) > 1 then '(' || string_agg(r, ' & ' order by o) || ')' else max(r) end
  from (
    select case when right(w, 1) = '*' then left(w, -1) || ':*' else w end as r, o
    from unnest(string_to_array(p_term, ' ')) with ordinality as u (w, o)
    where w <> ''
  ) z
$$;
revoke execute on function public.search_term_tsq(text) from public;
grant execute on function public.search_term_tsq(text) to anon, authenticated, service_role;

-- One query word: itself (letters-only words of 2+ characters as a prefix, as before) OR every term of the groups
-- that contain it as a single-word term (phrase terms are matched by search_prefix_tsquery, not word by word).
create or replace function public.search_word_tsq(p_word text)
returns text
language sql
stable
parallel safe
set search_path = ''
as $$
  select string_agg(distinct e.t, ' | ')
  from (
    select p_word || case when p_word ~ '^[a-z]{2,}$' then ':*' else '' end as t
    union
    select public.search_term_tsq(x)
    from public.search_synonyms s
    cross join lateral unnest(s.terms) as x
    where exists (
      select 1 from unnest(s.terms) as y
      where position(' ' in y) = 0
        and (y = p_word or (right(y, 1) = '*' and starts_with(p_word, left(y, -1))))
    )
  ) e
$$;
revoke execute on function public.search_word_tsq(text) from public;
grant execute on function public.search_word_tsq(text) to anon, authenticated, service_role;

-- Prefix tsquery from free text with word and phrase synonyms. Null for operator queries or no words (as 0039/0045).
create or replace function public.search_prefix_tsquery(p_query text)
returns tsquery
language plpgsql
stable
parallel safe
set search_path = ''
as $$
declare
  words text[];
  n int;
  i int := 1;
  k int;
  best_k int;
  best_groups bigint[];
  parts text[] := '{}';
  ph record;
  tw text[];
  ok boolean;
  same text;
  alt text;
begin
  if coalesce(p_query, '') ~* '(^|\s)-\S|"[^"]*"|\mor\M' then
    return null;
  end if;
  select coalesce(array_agg(t.w order by t.o), '{}') into words
  from regexp_split_to_table(public.norm_text(left(coalesce(p_query, ''), 200)), '[^a-z0-9]+') with ordinality as t (w, o)
  where t.w <> '';
  n := cardinality(words);
  if n = 0 then
    return null;
  end if;

  while i <= n loop
    best_k := 0;
    best_groups := '{}';
    for ph in
      select s.id, x as term
      from public.search_synonyms s
      cross join lateral unnest(s.terms) as x
      where position(' ' in x) > 0
    loop
      tw := string_to_array(ph.term, ' ');
      k := cardinality(tw);
      continue when k < best_k or i + k - 1 > n;
      ok := true;
      for j in 1..k loop
        if not (tw[j] = words[i + j - 1]
                or (right(tw[j], 1) = '*' and starts_with(words[i + j - 1], left(tw[j], -1)))) then
          ok := false;
          exit;
        end if;
      end loop;
      continue when not ok;
      if k > best_k then
        best_k := k;
        best_groups := array[ph.id];
      elsif not ph.id = any(best_groups) then
        best_groups := best_groups || ph.id;
      end if;
    end loop;

    if best_k > 0 then
      select string_agg('(' || public.search_word_tsq(w) || ')', ' & ' order by o) into same
      from unnest(words[i:i + best_k - 1]) with ordinality as u (w, o);
      select string_agg(distinct public.search_term_tsq(x), ' | ') into alt
      from public.search_synonyms s
      cross join lateral unnest(s.terms) as x
      where s.id = any(best_groups);
      parts := parts || ('((' || same || ') | ' || alt || ')');
      i := i + best_k;
    else
      parts := parts || ('(' || public.search_word_tsq(words[i]) || ')');
      i := i + 1;
    end if;
  end loop;
  return to_tsquery('public.simple_unaccent', array_to_string(parts, ' & '));
end $$;
revoke execute on function public.search_prefix_tsquery(text) from public;
grant execute on function public.search_prefix_tsquery(text) to anon, authenticated, service_role;

-- Starter phrase groups (editable in /admin/synonyms): a phrase and the single words people use for the same thing.
insert into public.search_synonyms (terms) values
  (array['placa video', 'placa grafica', 'gpu', 'graphics card']),
  (array['masina de spalat vase', 'masina spalat vase', 'dishwasher*']),
  (array['masina de spalat rufe', 'masina spalat rufe', 'washing machine*']);
