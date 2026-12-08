-- 0051: price alert variants (DECISIONS "Price alert variants"). price_alerts.kind:
--   target  (default, unchanged): notify when the lowest total price of available offers is <= target_price;
--   drop    "any drop": the reference (ref_price) is that lowest price when the alert is saved; notify when the price
--           falls at least 1 leu AND at least 1 % below it (target_price holds that threshold). After a notification
--           the reference becomes the notified price, so only new, lower prices notify again. No 7-day repeat.
--   stock   "back in stock": may be saved only while no offer of the product is available; notifies once when an
--           available offer appears, then the alert switches itself off.
-- Reference and threshold are computed here (trigger), never taken from the client. The outbox keeps the kind and
-- the reference of each notification, so the message says what the user was told before.

alter table public.price_alerts
  add column if not exists kind text not null default 'target' check (kind in ('target', 'drop', 'stock')),
  add column if not exists ref_price numeric(12, 2) check (ref_price > 0);
comment on column public.price_alerts.kind is 'target | drop (any drop below ref_price) | stock (back in stock, one-shot)';
comment on column public.price_alerts.ref_price is
  'drop: lowest available total price when saved or last notified; stock: last known price (display only).';

alter table public.alert_outbox
  add column if not exists kind text not null default 'target' check (kind in ('target', 'drop', 'stock')),
  add column if not exists ref_price numeric(12, 2);

-- Lowest total price of the product's active, available offers (same basis as alerts and ranking); null if none.
create or replace function public.alert_current_price(p_product_id bigint)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select min(o.total_price) from public.offers o
  where o.product_id = p_product_id and o.is_active and o.availability <> 'out_of_stock'
$$;
revoke execute on function public.alert_current_price(bigint) from public, anon;
grant execute on function public.alert_current_price(bigint) to authenticated;

-- Lowest total price of any active offer (available or not): what a "stock" alert shows as the last known price.
create or replace function public.alert_last_known_price(p_product_id bigint)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select min(o.total_price) from public.offers o where o.product_id = p_product_id and o.is_active
$$;
revoke execute on function public.alert_last_known_price(bigint) from public, anon;
grant execute on function public.alert_last_known_price(bigint) to authenticated;

-- "Any drop" threshold: at least 1 leu and at least 1 % below the reference.
create or replace function public.alert_drop_threshold(p_ref numeric)
returns numeric
language sql
immutable
set search_path = public
as $$
  -- Rounded DOWN to the ban, so the drop is never smaller than 1 leu / 1 % (150.50 -> 148.99, not 149.00).
  select greatest(0.01, floor((p_ref - greatest(1, p_ref * 0.01)) * 100) / 100)::numeric(12, 2)
$$;
revoke execute on function public.alert_drop_threshold(numeric) from public, anon;
grant execute on function public.alert_drop_threshold(numeric) to authenticated;

-- Client writes (authenticated): compute reference and threshold when a drop/stock alert is created, switched to
-- that kind, or turned back on; keep them otherwise (pausing, channel changes, re-saving the same kind).
-- Any writer: an alert moved to another product (admin merge) that is not a target alert is switched off and loses
-- its reference, because the reference / stock state belonged to the old product.
-- Runs before price_alerts_reset_state (alphabetical), so a new threshold also starts a fresh notification cycle.
-- Security invoker on purpose: current_user must be the caller's role (a definer function would see its owner).
create or replace function public.price_alerts_kind()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  cur numeric;
  last_known numeric;
begin
  if tg_op = 'UPDATE' and new.product_id <> old.product_id and new.kind <> 'target' then
    new.is_active := false;
    new.ref_price := null;
    return new;
  end if;
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'UPDATE' and (not new.is_active
      or (new.kind = old.kind and old.is_active and new.product_id = old.product_id)) then
    new.kind := old.kind;
    new.ref_price := old.ref_price;
    if old.kind <> 'target' then new.target_price := old.target_price; end if;
    return new;
  end if;
  if new.kind = 'target' then
    new.ref_price := null;
    return new;
  end if;
  cur := public.alert_current_price(new.product_id);
  if new.kind = 'drop' then
    if cur is null then
      raise exception 'alert_no_price' using errcode = '22023';
    end if;
    new.ref_price := cur;
    new.target_price := public.alert_drop_threshold(cur);
  else -- stock
    if cur is not null then
      raise exception 'alert_in_stock' using errcode = '22023';
    end if;
    last_known := public.alert_last_known_price(new.product_id);
    new.ref_price := last_known;
    new.target_price := coalesce(last_known, 1);
  end if;
  return new;
end $$;
revoke execute on function public.price_alerts_kind() from public, anon, authenticated;
drop trigger if exists price_alerts_kind on public.price_alerts;
create trigger price_alerts_kind before insert or update on public.price_alerts
  for each row execute function public.price_alerts_kind();

-- A user who pauses an alert gets nothing more for it: pending (unsent or digest-deferred) outbox rows of their own
-- alert are dropped. Needed for "stock" alerts, whose email is allowed while the alert is off (it switches itself
-- off when it fires); harmless for the others (their emails were already suppressed at send time).
create or replace function public.alert_cancel_pending(p_alert_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.alert_outbox x
  where x.alert_id = p_alert_id and x.user_id = auth.uid() and x.status = 'pending'
$$;
revoke execute on function public.alert_cancel_pending(bigint) from public, anon;
grant execute on function public.alert_cancel_pending(bigint) to authenticated;

-- Security invoker: only client pauses (current_user authenticated) cancel; the evaluator switching a fired "stock"
-- alert off must not drop the row it just queued.
create or replace function public.price_alerts_paused()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' and old.is_active and not new.is_active then
    perform public.alert_cancel_pending(new.id);
  end if;
  return null;
end $$;
revoke execute on function public.price_alerts_paused() from public, anon, authenticated;
drop trigger if exists price_alerts_paused on public.price_alerts;
create trigger price_alerts_paused after update of is_active on public.price_alerts
  for each row execute function public.price_alerts_paused();

-- Reset only on CLIENT changes: evaluate_price_alerts moves the threshold of "drop" alerts after a notification and
-- must keep last_notified_* (0011 reset on any target change).
create or replace function public.price_alerts_reset_state()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.target_price is distinct from old.target_price or new.kind is distinct from old.kind
     or (new.is_active and not old.is_active) then
    new.last_notified_at := null;
    new.last_notified_price := null;
  elsif not public.is_admin() then
    -- Clients cannot fake the notification state (it is written by evaluate_price_alerts only).
    new.last_notified_at := old.last_notified_at;
    new.last_notified_price := old.last_notified_price;
  end if;
  return new;
end $$;

create or replace function public.evaluate_price_alerts()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  with best as (
    select distinct on (a.id)
      a.id as alert_id, a.user_id, a.product_id, a.target_price, a.kind, a.ref_price,
      a.notify_push, (a.notify_email and coalesce(pr.email_alerts, true)) as send_email,
      o.id as offer_id, o.total_price as price
    from public.price_alerts a
    join public.products p on p.id = a.product_id and p.status = 'active'
    join public.offers o on o.product_id = a.product_id and o.is_active and o.availability <> 'out_of_stock'
    left join public.profiles pr on pr.id = a.user_id
    where a.is_active
    order by a.id, o.total_price, o.id
  ),
  due as (
    select b.* from best b
    join public.price_alerts a on a.id = b.alert_id
    where (b.notify_push or b.send_email)
      and (
        (b.kind = 'target' and b.price <= b.target_price and (
          a.last_notified_at is null
          or b.price < a.last_notified_price
          or a.last_notified_at < now() - interval '7 days'))
        or (b.kind = 'drop' and b.price <= b.target_price)
        or b.kind = 'stock'
      )
      and not exists (
        select 1 from public.alert_outbox x where x.alert_id = b.alert_id and x.status in ('pending', 'sending')
      )
  ),
  ins as (
    insert into public.alert_outbox (alert_id, user_id, product_id, offer_id, price, target_price, send_push, send_email,
                                     kind, ref_price)
    select alert_id, user_id, product_id, offer_id, price, target_price, notify_push, send_email, kind, ref_price from due
    returning alert_id, price, kind
  ),
  upd as (
    update public.price_alerts a
    set last_notified_at = now(),
        last_notified_price = ins.price,
        ref_price = case when ins.kind = 'drop' then ins.price else a.ref_price end,
        target_price = case when ins.kind = 'drop' then public.alert_drop_threshold(ins.price) else a.target_price end,
        is_active = case when ins.kind = 'stock' then false else a.is_active end
    from ins where a.id = ins.alert_id
    returning 1
  )
  select count(*) into n from upd;
  return n;
end $$;
revoke execute on function public.evaluate_price_alerts() from public, anon, authenticated;

-- claim_alert_outbox (0044) plus kind and ref_price of the notification.
drop function public.claim_alert_outbox(int);
create function public.claim_alert_outbox(p_limit integer default 50)
returns table (outbox_id bigint, alert_id bigint, user_id uuid, locale text, email text, send_push boolean,
               send_email boolean, email_deferred boolean, digest boolean, product_slug text, product_title text,
               merchant_name text, price numeric, target_price numeric, subscriptions jsonb, unsubscribe_token uuid,
               kind text, ref_price numeric)
language plpgsql
security definer
set search_path = public
as $function$
begin
  -- Rows that ran out of attempts are given up.
  update public.alert_outbox set status = 'failed'
  where status in ('pending', 'sending') and attempts >= 5
    and (status = 'pending' or claimed_at < now() - interval '5 minutes');

  return query
  with picked as (
    select x.id from public.alert_outbox x
    where (x.status = 'pending' or (x.status = 'sending' and x.claimed_at < now() - interval '5 minutes'))
      and x.attempts < 5
      and ((x.send_push and not x.push_done)
           or (x.send_email and not x.email_done and public.alert_email_due(x.user_id, x.created_at)))
    order by x.user_id, x.created_at
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    for update skip locked
  ),
  claimed as (
    update public.alert_outbox x set status = 'sending', claimed_at = now(), attempts = x.attempts + 1
    from picked where x.id = picked.id
    returning x.*
  )
  select c.id, c.alert_id, c.user_id, coalesce(pr.locale, 'ro'), u.email::text,
         c.send_push and not c.push_done,
         c.send_email and not c.email_done and u.email is not null and v.email_allowed
           and public.alert_email_due(c.user_id, c.created_at),
         c.send_email and not c.email_done and u.email is not null and v.email_allowed
           and not public.alert_email_due(c.user_id, c.created_at),
         coalesce(pr.alert_email_digest, false),
         p.slug, p.title, m.name, c.price, c.target_price,
         case when c.send_push and not c.push_done then coalesce((
           select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
           from public.push_subscriptions s where s.user_id = c.user_id
         ), '[]'::jsonb) else '[]'::jsonb end,
         a.unsubscribe_token,
         c.kind, c.ref_price
  from claimed c
  join auth.users u on u.id = c.user_id
  join public.products p on p.id = c.product_id
  join public.price_alerts a on a.id = c.alert_id
  left join public.profiles pr on pr.id = c.user_id
  left join public.offers o on o.id = c.offer_id
  left join public.merchants m on m.id = o.merchant_id
  -- Opt-out checked at send time (0044). A fired "stock" alert is switched off by design, so is_active is not
  -- required for it.
  cross join lateral (
    select coalesce(pr.email_alerts, true) and a.notify_email and (a.is_active or c.kind = 'stock') as email_allowed
  ) v;
end $function$;
revoke execute on function public.claim_alert_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_alert_outbox(int) to service_role;
