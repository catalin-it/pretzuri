-- DSA notifications by email (open item): confirmation of receipt and decision to the person who reported a review
-- (DSA art. 16(4) and 16(5)), and the statement of reasons to the review's author when it is rejected or removed
-- (art. 17). Rows are queued by triggers and sent by the alerts-dispatch edge function (same SMTP, same kick as
-- price alerts and contact notifications). Each row keeps a snapshot of what the email says (shop name, reason,
-- decision), so a later deletion of the review does not change or block the message.

create table public.notification_outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('dsa_receipt', 'dsa_decision', 'review_decision')),
  user_id uuid not null references auth.users (id) on delete cascade,
  report_id bigint references public.review_reports (id) on delete set null,
  review_id bigint references public.reviews (id) on delete set null,
  merchant_name text not null,
  reason text,                      -- report reason code (dsa_*)
  outcome text,                     -- review_reports.status (dsa_decision) or reviews.status (review_decision)
  decision text,                    -- statement of reasons written by staff
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts int not null default 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.notification_outbox is
  'Transactional DSA emails (receipt, decision, statement of reasons). Written by triggers, sent by alerts-dispatch.';
create index notification_outbox_pending_idx on public.notification_outbox (created_at)
  where status in ('pending', 'sending');
create index notification_outbox_user_idx on public.notification_outbox (user_id);
create index notification_outbox_report_idx on public.notification_outbox (report_id) where report_id is not null;
create index notification_outbox_review_idx on public.notification_outbox (review_id) where review_id is not null;

alter table public.notification_outbox enable row level security;
-- Users never read the queue (they get the email); staff may inspect it. Writes only by triggers / service_role.
create policy notification_outbox_staff_select on public.notification_outbox
  for select to authenticated using (public.is_staff());
revoke all on public.notification_outbox from anon, authenticated;
grant select on public.notification_outbox to authenticated;

-- Queue: report received (only reports made by a signed-in user have someone to tell).
create or replace function public.review_reports_notify_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reporter_id is not null then
    insert into public.notification_outbox (kind, user_id, report_id, review_id, merchant_name, reason)
    select 'dsa_receipt', new.reporter_id, new.id, new.review_id, m.name, new.reason
    from public.reviews r join public.merchants m on m.id = r.merchant_id
    where r.id = new.review_id;
  end if;
  return null;
end $$;
revoke execute on function public.review_reports_notify_insert() from public, anon, authenticated;
create trigger review_reports_notify_insert_trg
  after insert on public.review_reports
  for each row execute function public.review_reports_notify_insert();

-- Queue: decision on a report (open -> actioned / dismissed).
create or replace function public.review_reports_notify_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reporter_id is not null and old.status = 'open' and new.status in ('actioned', 'dismissed') then
    insert into public.notification_outbox (kind, user_id, report_id, review_id, merchant_name, reason, outcome, decision)
    select 'dsa_decision', new.reporter_id, new.id, new.review_id, m.name, new.reason, new.status, new.decision_reason
    from public.reviews r join public.merchants m on m.id = r.merchant_id
    where r.id = new.review_id;
  end if;
  return null;
end $$;
revoke execute on function public.review_reports_notify_decision() from public, anon, authenticated;
create trigger review_reports_notify_decision_trg
  after update of status on public.review_reports
  for each row execute function public.review_reports_notify_decision();

-- Queue: statement of reasons to the author when a review is rejected or removed (art. 17).
create or replace function public.reviews_notify_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('rejected', 'removed') and new.status is distinct from old.status then
    insert into public.notification_outbox (kind, user_id, review_id, merchant_name, outcome, decision)
    select 'review_decision', new.user_id, new.id, m.name, new.status, new.moderation_reason
    from public.merchants m
    where m.id = new.merchant_id;
  end if;
  return null;
end $$;
revoke execute on function public.reviews_notify_decision() from public, anon, authenticated;
create trigger reviews_notify_decision_trg
  after update of status on public.reviews
  for each row execute function public.reviews_notify_decision();

-- Kick the dispatcher right after something is queued. Never fails the write: pg_net only queues the call.
create or replace function public.notification_outbox_kick()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  begin
    perform public.kick_alerts_dispatch();
  exception when others then
    raise warning 'notification kick failed: %', sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public.notification_outbox_kick() from public, anon, authenticated;
create trigger notification_outbox_kick_trg
  after insert on public.notification_outbox
  for each statement execute function public.notification_outbox_kick();

-- Dispatcher side (service_role only): claim a batch with the recipient's address and language.
create or replace function public.claim_notification_outbox(p_limit int default 50)
returns table (id bigint, kind text, email text, locale text, merchant_name text, reason text, outcome text,
               decision text, report_id bigint, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notification_outbox set status = 'failed'
  where status in ('pending', 'sending') and attempts >= 5
    and (status = 'pending' or claimed_at < now() - interval '5 minutes');

  return query
  with picked as (
    select x.id from public.notification_outbox x
    where (x.status = 'pending' or (x.status = 'sending' and x.claimed_at < now() - interval '5 minutes'))
      and x.attempts < 5
    order by x.created_at
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    for update skip locked
  ),
  claimed as (
    update public.notification_outbox x set status = 'sending', claimed_at = now(), attempts = x.attempts + 1
    from picked where x.id = picked.id
    returning x.*
  )
  select c.id, c.kind, u.email::text, coalesce(pr.locale, 'ro'), c.merchant_name, c.reason, c.outcome, c.decision,
         c.report_id, c.created_at
  from claimed c
  join auth.users u on u.id = c.user_id
  left join public.profiles pr on pr.id = c.user_id;
end $$;
revoke execute on function public.claim_notification_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_notification_outbox(int) to service_role;

-- Result of one send: sent, or back to pending for a retry (given up after 5 attempts by the next claim).
create or replace function public.complete_notification_outbox(p_id bigint, p_ok boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notification_outbox
  set status = case when p_ok then 'sent' else 'pending' end,
      sent_at = case when p_ok then now() else sent_at end
  where id = p_id and status = 'sending'
$$;
revoke execute on function public.complete_notification_outbox(bigint, boolean) from public, anon, authenticated;
grant execute on function public.complete_notification_outbox(bigint, boolean) to service_role;

-- Cron entry point (0012, 0036) extended: also kick for pending DSA notifications (older than 2 minutes, so the
-- insert-time kick gets the first try). Sent/failed rows are kept 180 days (evidence of notice handling).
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
  ) or exists (
    select 1 from public.notification_outbox
    where (status = 'pending' or (status = 'sending' and claimed_at < now() - interval '5 minutes'))
      and attempts < 5 and created_at < now() - interval '2 minutes'
  ) then
    perform public.kick_alerts_dispatch();
  end if;
  delete from public.alert_outbox where status in ('sent', 'failed') and created_at < now() - interval '30 days';
  delete from public.notification_outbox where status in ('sent', 'failed') and created_at < now() - interval '180 days';
  return n;
end $$;
revoke execute on function public.run_price_alerts() from public, anon, authenticated;
