-- 0064: follow-ups of the 0.39.1 release review (DECISIONS "RPC load and search-miss privacy").
-- (a) Anon RPCs that each ran a heavy query:
--     * price drops: the Omnibus drop set is materialized every 15 minutes (price_drop_set, filled from
--       price_drops_rows). price_drops / price_drop_categories read the set and re-check each row against the live
--       offers (same price, still active and in stock, shop and product active, still the cheapest), so a listed drop
--       is never staler than the offer itself; a new drop appears within 15 minutes. price_drops_rows is no longer
--       callable by anon / authenticated.
--     * record_search_miss: at most 60 calls a minute in total do the re-check search; the rest return false.
-- (b) admin_search_misses lists only texts searched at least twice; texts searched once are deleted after 7 days.
-- (c) alert_current_price / alert_last_known_price are security invoker with explicit shop / product filters.

-- (a) Materialized drop set --------------------------------------------------------------------------------------

create table public.price_drop_set (
  offer_id bigint primary key references public.offers (id) on delete cascade,
  product_id bigint not null unique references public.products (id) on delete cascade,
  price numeric(12, 2) not null,
  lowest_30d numeric(12, 2) not null,
  percent int not null,
  period_start timestamptz not null,
  history_days int not null
);
comment on table public.price_drop_set is
  'Current Omnibus price drops (one per product), rebuilt every 15 min from price_drops_rows. Read via price_drops.';
alter table public.price_drop_set enable row level security;
-- No policies and no grants: read only through the definer functions below, which re-check visibility.
revoke all on public.price_drop_set from anon, authenticated;

create or replace function public.refresh_price_drop_set()
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n int;
begin
  -- One refresh at a time (cron and a manual call can overlap).
  if not pg_try_advisory_xact_lock(hashtext('pretzuri_refresh_price_drop_set')) then
    return -1;
  end if;
  -- delete, not truncate: readers keep the old set (MVCC) until this transaction commits.
  delete from public.price_drop_set;
  insert into public.price_drop_set (offer_id, product_id, price, lowest_30d, percent, period_start, history_days)
  select r.offer_id, r.product_id, r.price, r.lowest_30d, r.percent, r.period_start, r.history_days
  from public.price_drops_rows(null) r;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.refresh_price_drop_set() from public, anon, authenticated;
grant execute on function public.refresh_price_drop_set() to service_role;

-- Live view of the set: same columns as price_drops_rows. Definer (the table has no grants), so every visibility
-- rule of the catalog RLS is written out here.
create or replace function public.price_drop_set_rows(p_category_path text default null)
returns table (
  offer_id bigint,
  price numeric,
  lowest_30d numeric,
  percent int,
  period_start timestamptz,
  history_days int,
  merchant_name text,
  product_id bigint,
  product_slug text,
  product_title text,
  product_image_path text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select s.offer_id, s.price, s.lowest_30d, s.percent, s.period_start, s.history_days,
         m.name, p.id, p.slug, p.title, p.image_path
  from public.price_drop_set s
  join public.offers o on o.id = s.offer_id
  join public.merchants m on m.id = o.merchant_id and m.is_active
  join public.products p on p.id = s.product_id and p.status = 'active'
  where o.is_active and o.availability <> 'out_of_stock' and o.price = s.price
    and o.product_id = s.product_id
    and s.period_start > now() - interval '30 days'
    and (p_category_path is null or p.category_id in (select public.category_subtree(p_category_path)))
    and not exists (
      select 1 from public.offers o2
      join public.merchants m2 on m2.id = o2.merchant_id and m2.is_active
      where o2.product_id = s.product_id and o2.is_active and o2.total_price < o.total_price
    )
$$;
revoke execute on function public.price_drop_set_rows(text) from public;
grant execute on function public.price_drop_set_rows(text) to anon, authenticated, service_role;

-- Same signature, result and ordering as 0063; reads the set instead of computing it.
create or replace function public.price_drops(
  p_category_path text default null,
  p_sort text default 'newest',
  p_limit int default 24,
  p_offset int default 0
)
returns table (
  offer_id bigint,
  price numeric,
  lowest_30d numeric,
  percent int,
  period_start timestamptz,
  history_days int,
  merchant_name text,
  product_slug text,
  product_title text,
  product_image_path text,
  total_count bigint
)
language sql
stable
set search_path = public
as $$
  select r.offer_id, r.price, r.lowest_30d, r.percent, r.period_start, r.history_days, r.merchant_name,
         r.product_slug, r.product_title, r.product_image_path, count(*) over ()
  from public.price_drop_set_rows(p_category_path) r
  order by
    case when p_sort = 'percent' then r.percent end desc nulls last,
    case when p_sort = 'price_asc' then r.price end asc nulls last,
    r.period_start desc, r.offer_id
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

create or replace function public.price_drop_categories(p_limit int default 6)
returns table (path text, name_ro text, name_en text, drops bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select top.path, top.name_ro, top.name_en, count(*)
  from public.price_drop_set_rows(null) r
  join public.products p on p.id = r.product_id
  join public.categories c on c.id = p.category_id
  join public.categories top on top.path = split_part(c.path, '/', 1) and top.parent_id is null
  group by top.path, top.name_ro, top.name_en
  order by count(*) desc, top.path
  limit least(greatest(coalesce(p_limit, 6), 1), 20)
$$;

-- The heavy computation is for the refresh job only.
revoke execute on function public.price_drops_rows(text) from public, anon, authenticated;
grant execute on function public.price_drops_rows(text) to service_role;

select public.refresh_price_drop_set();
select cron.schedule('pretzuri_refresh_price_drops', '3,18,33,48 * * * *', $$select public.refresh_price_drop_set()$$);

-- (a) Global per-minute budget for record_search_miss -------------------------------------------------------------

create table public.rpc_throttle (
  name text not null,
  minute timestamptz not null,
  calls int not null,
  primary key (name, minute)
);
comment on table public.rpc_throttle is 'Per-minute call counters of expensive anon RPCs (no personal data, kept 1 hour).';
alter table public.rpc_throttle enable row level security;
revoke all on public.rpc_throttle from anon, authenticated;

-- True while p_name has been taken at most p_per_minute times in the current minute (all callers together).
create or replace function public.rpc_throttle_take(p_name text, p_per_minute int)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  n int;
begin
  insert into public.rpc_throttle as t (name, minute, calls) values (p_name, date_trunc('minute', now()), 1)
  on conflict (name, minute) do update set calls = t.calls + 1
  returning t.calls into n;
  if n = 1 then
    delete from public.rpc_throttle where minute < now() - interval '1 hour';
  end if;
  return n <= p_per_minute;
end $$;
revoke execute on function public.rpc_throttle_take(text, int) from public, anon, authenticated;

create or replace function public.record_search_miss(p_query text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  q text := public.search_miss_text(p_query);
  today date := (now() at time zone 'Europe/Bucharest')::date;
begin
  if q is null then
    return false;
  end if;
  -- Budget before the re-check search, which is the expensive part.
  if not public.rpc_throttle_take('record_search_miss', 60) then
    return false;
  end if;
  if coalesce((public.search_facets(p_query => p_query) ->> 'total')::int, 0) > 0 then
    return false;
  end if;
  update public.search_misses set hits = hits + 1 where day = today and query = q;
  if found then
    return true;
  end if;
  if (select count(*) from public.search_misses where day = today) >= 2000 then
    return false;
  end if;
  insert into public.search_misses (day, query) values (today, q)
  on conflict (day, query) do update set hits = public.search_misses.hits + 1;
  return true;
end $$;

-- (b) Search misses: only repeated texts ---------------------------------------------------------------------------

create or replace function public.admin_search_misses(p_days int default 30, p_limit int default 50)
returns table (query text, hits bigint, days bigint, last_day date)
language sql
stable
security invoker
set search_path = public
as $$
  select m.query, sum(m.hits)::bigint, count(*)::bigint, max(m.day)
  from public.search_misses m
  where m.day > (now() at time zone 'Europe/Bucharest')::date - least(greatest(coalesce(p_days, 30), 1), 90)
  group by m.query
  having sum(m.hits) >= 2
  order by 2 desc, 4 desc, 1
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;

-- 90-day retention as before; a text searched only once in the whole retention window goes after 7 days.
create or replace function public.purge_search_misses()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.search_misses where day < (now() at time zone 'Europe/Bucharest')::date - 90;
  delete from public.search_misses m
  where m.day < (now() at time zone 'Europe/Bucharest')::date - 7
    and m.hits = 1
    and not exists (select 1 from public.search_misses o where o.query = m.query and o.day <> m.day);
$$;
revoke execute on function public.purge_search_misses() from public, anon, authenticated;

-- (c) Alert prices without definer ---------------------------------------------------------------------------------

-- Lowest total price of an offer the user could buy now. Invoker: the caller's catalog RLS applies too.
create or replace function public.alert_current_price(p_product_id bigint)
returns numeric
language sql
stable
security invoker
set search_path = public
as $$
  select min(o.total_price) from public.offers o
  join public.merchants m on m.id = o.merchant_id and m.is_active
  join public.products p on p.id = o.product_id and p.status = 'active'
  where o.product_id = p_product_id and o.is_active and o.availability <> 'out_of_stock'
$$;

-- Lowest total price of any active offer (available or not): what a "stock" alert shows as the last known price.
create or replace function public.alert_last_known_price(p_product_id bigint)
returns numeric
language sql
stable
security invoker
set search_path = public
as $$
  select min(o.total_price) from public.offers o
  join public.merchants m on m.id = o.merchant_id and m.is_active
  join public.products p on p.id = o.product_id and p.status = 'active'
  where o.product_id = p_product_id and o.is_active
$$;
