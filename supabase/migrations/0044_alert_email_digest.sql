-- 0044: opt-in daily digest for price alert emails (DECISIONS "Alert email digest").
-- profiles.alert_email_digest = true: the EMAIL part of a triggered alert waits until the next 08:00 Europe/Bucharest
-- after the alert fired; the dispatcher then sends one email per user listing every waiting alert. Push notifications
-- stay immediate. Default false: nothing changes for existing users.

alter table public.profiles add column if not exists alert_email_digest boolean not null default false;
comment on column public.profiles.alert_email_digest is
  'Price alert emails once a day (08:00 Europe/Bucharest), one message per user; push stays immediate.';

-- Next 08:00 Europe/Bucharest strictly after p_at.
create or replace function public.alert_digest_due(p_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = public
as $$
  select case
    when (date_trunc('day', p_at at time zone 'Europe/Bucharest') + interval '8 hours') at time zone 'Europe/Bucharest' > p_at
      then (date_trunc('day', p_at at time zone 'Europe/Bucharest') + interval '8 hours') at time zone 'Europe/Bucharest'
    else (date_trunc('day', p_at at time zone 'Europe/Bucharest') + interval '1 day 8 hours') at time zone 'Europe/Bucharest'
  end
$$;
revoke execute on function public.alert_digest_due(timestamptz) from public, anon, authenticated;

-- Whether the email part of an outbox row may be sent now.
create or replace function public.alert_email_due(p_user_id uuid, p_created_at timestamptz)
returns boolean
language sql
stable
set search_path = public
as $$
  select not coalesce((select pr.alert_email_digest from public.profiles pr where pr.id = p_user_id), false)
         or now() >= public.alert_digest_due(p_created_at)
$$;
revoke execute on function public.alert_email_due(uuid, timestamptz) from public, anon, authenticated;

-- claim_alert_outbox: a row is claimable when its push part is pending, or its email part is pending and due.
-- send_email is true only when the email is due; email_deferred tells the dispatcher not to count a missing email as
-- done. Rows of digest users come first per user so one batch usually holds a user's whole digest.
drop function public.claim_alert_outbox(int);
create function public.claim_alert_outbox(p_limit integer default 50)
returns table (outbox_id bigint, alert_id bigint, user_id uuid, locale text, email text, send_push boolean,
               send_email boolean, email_deferred boolean, digest boolean, product_slug text, product_title text,
               merchant_name text, price numeric, target_price numeric, subscriptions jsonb, unsubscribe_token uuid)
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
         a.unsubscribe_token
  from claimed c
  join auth.users u on u.id = c.user_id
  join public.products p on p.id = c.product_id
  join public.price_alerts a on a.id = c.alert_id
  left join public.profiles pr on pr.id = c.user_id
  left join public.offers o on o.id = c.offer_id
  left join public.merchants m on m.id = o.merchant_id
  -- The opt-out is checked at send time, not only when the row was queued: a digest email can wait up to ~24 h, and
  -- the user may turn off email alerts, this alert's email, or the alert itself (one-click link) meanwhile. A row
  -- whose email is no longer allowed gets send_email = false and email_deferred = false, so it completes as done.
  cross join lateral (
    select coalesce(pr.email_alerts, true) and a.notify_email and a.is_active as email_allowed
  ) v;
end $function$;
revoke execute on function public.claim_alert_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_alert_outbox(int) to service_role;

-- A deferred email is not an attempt: give the attempt back so waiting until 08:00 never exhausts the 5 tries.
create or replace function public.defer_alert_email(p_outbox_id bigint)
returns void
language sql
security definer
set search_path = public
as $$
  update public.alert_outbox x set attempts = greatest(0, x.attempts - 1)
  where x.id = p_outbox_id and x.status = 'sending'
$$;
revoke execute on function public.defer_alert_email(bigint) from public, anon, authenticated;
grant execute on function public.defer_alert_email(bigint) to service_role;

-- Cron (0041 version, unchanged except the alert_outbox condition): only kick the dispatcher when something is due
-- (digest emails waiting for 08:00 are not).
create or replace function public.run_price_alerts()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n int;
begin
  n := public.evaluate_price_alerts();
  if exists (
    select 1 from public.alert_outbox x
    where (x.status = 'pending' or (x.status = 'sending' and x.claimed_at < now() - interval '5 minutes'))
      and x.attempts < 5
      and ((x.send_push and not x.push_done)
           or (x.send_email and not x.email_done and public.alert_email_due(x.user_id, x.created_at)))
  ) or exists (
    select 1 from public.contact_requests
    where notified_at is null and created_at between now() - interval '7 days' and now() - interval '2 minutes'
  ) or exists (
    select 1 from public.notification_outbox
    where ((status = 'pending' and next_attempt_at <= now())
           or (status = 'sending' and claimed_at < now() - interval '5 minutes'))
      and attempts < 12 and created_at < now() - interval '2 minutes'
  ) then
    perform public.kick_alerts_dispatch();
  end if;
  delete from public.alert_outbox where status in ('sent', 'failed') and created_at < now() - interval '30 days';
  delete from public.notification_outbox
  where status in ('sent', 'skipped', 'failed') and coalesce(sent_at, created_at) < now() - interval '180 days';
  return n;
end $$;
revoke execute on function public.run_price_alerts() from public, anon, authenticated;
