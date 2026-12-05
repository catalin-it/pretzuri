-- Email the operator when a contact request arrives (ROADMAP Phase 6).
-- The alerts-dispatch edge function (already holding SMTP settings) sends one summary email to CONTACT_NOTIFY_EMAIL
-- (function env, NAS only). The email carries no requester data: only ids, categories and a link to /admin/contact.
-- Delivery: an insert kicks the dispatcher at once (pg_net, async); the 15-minute price-alert cron retries anything
-- still pending (for example when SMTP was down).

alter table public.contact_requests add column notified_at timestamptz;
comment on column public.contact_requests.notified_at is
  'When the operator was emailed about this request (alerts-dispatch). Null = pending.';
create index contact_requests_notify_idx on public.contact_requests (created_at) where notified_at is null;

-- Pending notifications (last 7 days only, so an unset CONTACT_NOTIFY_EMAIL does not build up a backlog forever).
create or replace function public.pending_contact_notifications(p_limit int default 50)
returns table (id bigint, category text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.category, c.created_at
  from public.contact_requests c
  where c.notified_at is null and c.created_at > now() - interval '7 days'
  order by c.created_at
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;
revoke execute on function public.pending_contact_notifications(int) from public, anon, authenticated;
grant execute on function public.pending_contact_notifications(int) to service_role;

create or replace function public.mark_contact_notified(p_ids bigint[])
returns int
language sql
security definer
set search_path = public
as $$
  with u as (
    update public.contact_requests set notified_at = now()
    where id = any(coalesce(p_ids, '{}')) and notified_at is null
    returning 1
  )
  select count(*)::int from u
$$;
revoke execute on function public.mark_contact_notified(bigint[]) from public, anon, authenticated;
grant execute on function public.mark_contact_notified(bigint[]) to service_role;

-- Kick the dispatcher right after a request is stored. Never fails the insert: pg_net only queues the call.
create or replace function public.contact_requests_kick()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.kick_alerts_dispatch();
  exception when others then
    raise warning 'contact notify kick failed: %', sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.contact_requests_kick() from public, anon, authenticated;

create trigger contact_requests_kick_trg
  after insert on public.contact_requests
  for each statement execute function public.contact_requests_kick();

-- Cron entry point (0012) extended: also kick when contact notifications are pending (older than 2 minutes, so the
-- insert-time kick gets the first try).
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
    select 1 from public.alert_outbox
    where (status = 'pending' or (status = 'sending' and claimed_at < now() - interval '5 minutes')) and attempts < 5
  ) or exists (
    select 1 from public.contact_requests
    where notified_at is null and created_at between now() - interval '7 days' and now() - interval '2 minutes'
  ) then
    perform public.kick_alerts_dispatch();
  end if;
  delete from public.alert_outbox where status in ('sent', 'failed') and created_at < now() - interval '30 days';
  return n;
end $$;
revoke execute on function public.run_price_alerts() from public, anon, authenticated;
