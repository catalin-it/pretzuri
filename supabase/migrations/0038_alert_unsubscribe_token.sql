-- One-click unsubscribe for price-alert emails (RFC 8058), without signing in.
-- Every alert gets a random, unguessable token (uuid v4, 122 random bits). The alert email carries it in
--   List-Unsubscribe: <https://<site>/api/alerts/unsubscribe?t=<token>>  +  List-Unsubscribe-Post: List-Unsubscribe=One-Click
-- and in a footer link to a confirmation page (/<locale>/alerte/dezabonare?t=<token>). A token only turns ITS alert
-- off; it never reveals the account or the e-mail address. No new secret is needed.

alter table public.price_alerts
  add column unsubscribe_token uuid not null default gen_random_uuid();
create unique index price_alerts_unsubscribe_token_key on public.price_alerts (unsubscribe_token);
comment on column public.price_alerts.unsubscribe_token is
  'Secret for one-click unsubscribe from alert emails (RFC 8058). Turns off only this alert.';

-- What the confirmation page shows before the visitor confirms (a GET must never change anything: mail scanners
-- prefetch links). Returns no row for an unknown token.
create or replace function public.alert_unsubscribe_preview(p_token uuid)
returns table (product_title text, is_active boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.title, a.is_active
  from public.price_alerts a
  join public.products p on p.id = a.product_id
  where p_token is not null and a.unsubscribe_token = p_token
$$;
revoke execute on function public.alert_unsubscribe_preview(uuid) from public;
grant execute on function public.alert_unsubscribe_preview(uuid) to anon, authenticated, service_role;

-- Turns the alert off (idempotent) and drops its notifications not yet picked up by the dispatcher.
-- Returns true when the token matched an alert (already off counts as success), false otherwise.
create or replace function public.alert_unsubscribe(p_token uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_token is null then
    return false;
  end if;
  update public.price_alerts set is_active = false
  where unsubscribe_token = p_token
  returning id into v_id;
  if v_id is null then
    return false;
  end if;
  delete from public.alert_outbox where alert_id = v_id and status = 'pending';
  return true;
end
$$;
revoke execute on function public.alert_unsubscribe(uuid) from public;
grant execute on function public.alert_unsubscribe(uuid) to anon, authenticated, service_role;

-- The dispatcher needs the token to build the links. Changing the result type needs drop + create.
drop function public.claim_alert_outbox(int);
create function public.claim_alert_outbox(p_limit integer default 50)
returns table (outbox_id bigint, alert_id bigint, locale text, email text, send_push boolean, send_email boolean,
               product_slug text, product_title text, merchant_name text, price numeric, target_price numeric,
               subscriptions jsonb, unsubscribe_token uuid)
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
    order by x.created_at
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    for update skip locked
  ),
  claimed as (
    update public.alert_outbox x set status = 'sending', claimed_at = now(), attempts = x.attempts + 1
    from picked where x.id = picked.id
    returning x.*
  )
  select c.id, c.alert_id, coalesce(pr.locale, 'ro'), u.email::text,
         c.send_push and not c.push_done, c.send_email and not c.email_done and u.email is not null,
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
  left join public.merchants m on m.id = o.merchant_id;
end $function$;
revoke execute on function public.claim_alert_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_alert_outbox(int) to service_role;
