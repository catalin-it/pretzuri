-- 0045: search synonyms (DECISIONS "Search synonyms").
-- A synonym group lists equivalent search terms. A query word that matches a term of a group is expanded to every
-- term of the group in the PREFIX matching path (search_prefix_tsquery, used by search_products, search_facets and
-- the suggestions). Full-text (path 1) and the typo fallback (path 3) are unchanged.
-- Term syntax (normalized: lowercase, no diacritics, a-z0-9 only, 2-30 characters):
--   "telefon"   exact word;   "telefon*"   word prefix ("telefoane", "telefonul").
-- Prefixes are explicit on purpose: "mobil*" would also find furniture ("mobila").
-- Single words only (no phrases). Public data: anyone may read; only admins write, through the RPCs below.

create table public.search_synonyms (
  id bigint generated always as identity primary key,
  terms text[] not null check (cardinality(terms) between 2 and 12),
  updated_at timestamptz not null default now()
);
comment on table public.search_synonyms is 'Search synonym groups (prefix path of search_products); admin-editable.';

alter table public.search_synonyms enable row level security;
create policy search_synonyms_public_select on public.search_synonyms for select using (true);
grant select on public.search_synonyms to anon, authenticated;
revoke insert, update, delete on public.search_synonyms from anon, authenticated;

-- Normalized, validated, de-duplicated terms (order kept). Raises 22023 on invalid input.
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
    t := regexp_replace(public.norm_text(t), '\s+', '', 'g');
    continue when t = '';
    if t !~ '^[a-z0-9]{2,30}\*?$' then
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

-- tsquery fragment for one normalized query word: the word itself (letters-only words of 2+ characters as a prefix,
-- as before) OR every term of the synonym groups the word belongs to.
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
    select case when right(x, 1) = '*' then left(x, -1) || ':*' else x end
    from public.search_synonyms s
    cross join lateral unnest(s.terms) as x
    where exists (
      select 1 from unnest(s.terms) as y
      where y = p_word or (right(y, 1) = '*' and starts_with(p_word, left(y, -1)))
    )
  ) e
$$;
revoke execute on function public.search_word_tsq(text) from public;
grant execute on function public.search_word_tsq(text) to anon, authenticated, service_role;

-- Prefix tsquery from free text (0039), now with synonym expansion per word. Null for operator queries or no words.
create or replace function public.search_prefix_tsquery(p_query text)
returns tsquery
language sql
stable
parallel safe
set search_path = ''
as $$
  select case when count(*) = 0 or coalesce(p_query, '') ~* '(^|\s)-\S|"[^"]*"|\mor\M' then null
              else to_tsquery('public.simple_unaccent',
                     string_agg('(' || public.search_word_tsq(w) || ')', ' & ')) end
  from regexp_split_to_table(public.norm_text(left(coalesce(p_query, ''), 200)), '[^a-z0-9]+') as w
  where w <> ''
$$;

-- Admin RPCs (aal2 via admin_guard), logged in moderation_log.
create or replace function public.admin_save_synonyms(p_id bigint, p_terms text[])
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.admin_guard();
  clean text[] := public.search_synonym_terms(p_terms);
  rid bigint;
begin
  if p_id is null then
    insert into public.search_synonyms (terms) values (clean) returning id into rid;
  else
    update public.search_synonyms set terms = clean, updated_at = now() where id = p_id returning id into rid;
    if rid is null then raise exception 'synonym group not found' using errcode = 'P0002'; end if;
  end if;
  perform public.admin_log(me, 'synonyms_save', 'search_synonyms', rid::text, null, jsonb_build_object('terms', clean));
  return rid;
end $$;
revoke execute on function public.admin_save_synonyms(bigint, text[]) from public, anon;
grant execute on function public.admin_save_synonyms(bigint, text[]) to authenticated;

create or replace function public.admin_delete_synonyms(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := public.admin_guard();
  old text[];
begin
  delete from public.search_synonyms where id = p_id returning terms into old;
  if old is null then raise exception 'synonym group not found' using errcode = 'P0002'; end if;
  perform public.admin_log(me, 'synonyms_delete', 'search_synonyms', p_id::text, null, jsonb_build_object('terms', old));
end $$;
revoke execute on function public.admin_delete_synonyms(bigint) from public, anon;
grant execute on function public.admin_delete_synonyms(bigint) to authenticated;

-- Starter groups (editable in /admin/sinonime). Conservative: prefixes only where no other product word shares them.
insert into public.search_synonyms (terms) values
  (array['telefo*', 'smartphone*']),
  (array['televiz*', 'tv']),
  (array['laptop*', 'notebook*']),
  (array['casti', 'castile', 'headphones', 'headset*']),
  (array['imprimant*', 'printer*']),
  (array['boxa', 'boxe', 'difuzor*', 'speaker*']),
  (array['ceas', 'ceasuri', 'smartwatch*']);
