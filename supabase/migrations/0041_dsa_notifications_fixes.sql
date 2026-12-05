-- DSA notification fixes after review of 0040:
--  * retries with backoff: a short SMTP outage must not fail a legally required email within minutes
--    (12 attempts, next try after 10 min x attempts, ~11 h in total);
--  * 'skipped' status for recipients without an e-mail address (not counted as sent);
--  * art. 17(3)(b): the author's email says whether the decision followed a report (via_notice) and its reason;
--  * the reporter's decision email says whether the review was actually removed (review_removed): the report is
--    decided before the review is removed in admin_decide_report, so the review trigger patches the same-
--    transaction row;
--  * retention counted from sending (privacy policy: "180 days after sending").

alter table public.notification_outbox
  add column next_attempt_at timestamptz not null default now(),
  add column via_notice boolean not null default false,
  add column review_removed boolean not null default false;
alter table public.notification_outbox drop constraint notification_outbox_status_check;
alter table public.notification_outbox add constraint notification_outbox_status_check
  check (status in ('pending', 'sending', 'sent', 'skipped', 'failed'));
drop index public.notification_outbox_pending_idx;
create index notification_outbox_pending_idx on public.notification_outbox (next_attempt_at)
  where status in ('pending', 'sending');

create or replace function public.review_reports_notify_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reporter_id is not null and old.status = 'open' and new.status in ('actioned', 'dismissed') then
    insert into public.notification_outbox
      (kind, user_id, report_id, review_id, merchant_name, reason, outcome, decision, review_removed)
    select 'dsa_decision', new.reporter_id, new.id, new.review_id, m.name, new.reason, new.status, new.decision_reason,
           r.status in ('removed', 'rejected')
    from public.reviews r join public.merchants m on m.id = r.merchant_id
    where r.id = new.review_id;
  end if;
  return null;
end $$;
revoke execute on function public.review_reports_notify_decision() from public, anon, authenticated;

create or replace function public.reviews_notify_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
begin
  if new.status in ('rejected', 'removed') and new.status is distinct from old.status then
    -- A report decided in this same transaction (admin_decide_report) is the notice that led to the decision.
    select rr.reason into v_reason
    from public.review_reports rr
    where rr.review_id = new.id and rr.status = 'actioned' and rr.decided_at = now()
    order by rr.id
    limit 1;
    insert into public.notification_outbox (kind, user_id, review_id, merchant_name, reason, outcome, decision, via_notice)
    select 'review_decision', new.user_id, new.id, m.name, v_reason, new.status, new.moderation_reason, v_reason is not null
    from public.merchants m
    where m.id = new.merchant_id;
    -- Reporters' decision emails queued earlier in this transaction: the review is now removed.
    update public.notification_outbox set review_removed = true
    where kind = 'dsa_decision' and review_id = new.id and status = 'pending' and created_at = now();
  end if;
  return null;
end $$;
revoke execute on function public.reviews_notify_decision() from public, anon, authenticated;

drop function public.claim_notification_outbox(int);
create function public.claim_notification_outbox(p_limit int default 50)
returns table (id bigint, kind text, email text, locale text, merchant_name text, reason text, outcome text,
               decision text, report_id bigint, created_at timestamptz, via_notice boolean, review_removed boolean)
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.notification_outbox set status = 'failed'
  where status in ('pending', 'sending') and attempts >= 12
    and (status = 'pending' or claimed_at < now() - interval '5 minutes');

  return query
  with picked as (
    select x.id from public.notification_outbox x
    where ((x.status = 'pending' and x.next_attempt_at <= now())
           or (x.status = 'sending' and x.claimed_at < now() - interval '5 minutes'))
      and x.attempts < 12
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
         c.report_id, c.created_at, c.via_notice, c.review_removed
  from claimed c
  join auth.users u on u.id = c.user_id
  left join public.profiles pr on pr.id = c.user_id;
end $$;
revoke execute on function public.claim_notification_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_notification_outbox(int) to service_role;

-- p_result: 'sent', 'skipped' (no address) or 'retry' (next try after 10 min x attempts).
drop function public.complete_notification_outbox(bigint, boolean);
create function public.complete_notification_outbox(p_id bigint, p_result text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.notification_outbox
  set status = case p_result when 'sent' then 'sent' when 'skipped' then 'skipped' else 'pending' end,
      sent_at = case when p_result in ('sent', 'skipped') then now() else sent_at end,
      next_attempt_at = case when p_result in ('sent', 'skipped') then next_attempt_at
                             else now() + attempts * interval '10 minutes' end
  where id = p_id and status = 'sending'
$$;
revoke execute on function public.complete_notification_outbox(bigint, text) from public, anon, authenticated;
grant execute on function public.complete_notification_outbox(bigint, text) to service_role;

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
