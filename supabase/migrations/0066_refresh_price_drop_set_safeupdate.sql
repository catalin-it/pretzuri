-- 0066: refresh_price_drop_set (0064) failed when called through PostgREST: the authenticator role preloads
-- pg-safeupdate, which rejects a DELETE without a WHERE clause ("DELETE requires a WHERE clause"). pg_cron (postgres)
-- was not affected. Same function with an explicit "where true".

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
  delete from public.price_drop_set where true;
  insert into public.price_drop_set (offer_id, product_id, price, lowest_30d, percent, period_start, history_days)
  select r.offer_id, r.product_id, r.price, r.lowest_30d, r.percent, r.period_start, r.history_days
  from public.price_drops_rows(null) r;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.refresh_price_drop_set() from public, anon, authenticated;
grant execute on function public.refresh_price_drop_set() to service_role;
