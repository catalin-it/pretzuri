-- 0065: review fixes of 0064 (DECISIONS "RPC load and search-miss privacy").
-- * rpc_throttle_take: the budget is read first (no lock) and calls over it write nothing; accepted calls count in one
--   of 32 random slots, so the row lock held until the caller's transaction ends (record_search_miss runs a search
--   after it) rarely blocks another caller. Old counters are purged daily instead of on the call path.
-- * price_drop_set: no foreign keys (an offer deleted during a refresh no longer aborts it; rows of deleted offers
--   are invisible through the live joins and gone at the next refresh).
-- * price_drop_set_rows: a row is dropped when the offer had any other price since the drop started (A -> B -> A
--   within 15 minutes keeps the same price but a new period).
-- * search_misses: index on query for the purge's "seen on another day" check.

-- Throttle --------------------------------------------------------------------------------------------------------

alter table public.rpc_throttle add column slot smallint not null default 0;
alter table public.rpc_throttle drop constraint rpc_throttle_pkey;
alter table public.rpc_throttle add primary key (name, minute, slot);
comment on table public.rpc_throttle is
  'Per-minute call counters of expensive anon RPCs, 32 slots per minute (no personal data, purged daily). Deny-all: '
  'RLS on, no policies, no grants; written only by rpc_throttle_take (security definer).';

create or replace function public.rpc_throttle_take(p_name text, p_per_minute int)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  m timestamptz := date_trunc('minute', now());
begin
  -- Plain read: never waits for a slot lock. Concurrent callers can overshoot the budget by a few calls.
  if coalesce((select sum(t.calls) from public.rpc_throttle t where t.name = p_name and t.minute = m), 0)
     >= p_per_minute then
    return false;
  end if;
  insert into public.rpc_throttle as t (name, minute, slot, calls)
  values (p_name, m, floor(random() * 32)::smallint, 1)
  on conflict (name, minute, slot) do update set calls = t.calls + 1;
  return true;
end $$;
revoke execute on function public.rpc_throttle_take(text, int) from public, anon, authenticated;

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
  delete from public.rpc_throttle where minute < now() - interval '1 hour';
$$;
revoke execute on function public.purge_search_misses() from public, anon, authenticated;

create index if not exists search_misses_query_idx on public.search_misses (query);

-- Drop set --------------------------------------------------------------------------------------------------------

alter table public.price_drop_set drop constraint if exists price_drop_set_offer_id_fkey;
alter table public.price_drop_set drop constraint if exists price_drop_set_product_id_fkey;
comment on table public.price_drop_set is
  'Current Omnibus price drops (one per product), rebuilt every 15 min from price_drops_rows. Deny-all: RLS on, no '
  'policies, no grants; read only through price_drop_set_rows (security definer, live re-checks). No foreign keys on '
  'purpose: rows of deleted offers are hidden by the live joins and removed at the next refresh.';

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
    -- The price period is unbroken: no other price recorded since the drop started.
    and not exists (
      select 1 from public.price_history ph
      where ph.offer_id = s.offer_id and ph.recorded_at > s.period_start and ph.price <> s.price
    )
    and not exists (
      select 1 from public.offers o2
      join public.merchants m2 on m2.id = o2.merchant_id and m2.is_active
      where o2.product_id = s.product_id and o2.is_active and o2.total_price < o.total_price
    )
$$;
revoke execute on function public.price_drop_set_rows(text) from public;
grant execute on function public.price_drop_set_rows(text) to anon, authenticated, service_role;
