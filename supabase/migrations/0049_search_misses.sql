-- 0049: zero-result searches for admins (DECISIONS "Zero-result searches").
-- Counts normalized search texts that found no product, per day, so synonyms can be added where people actually
-- search. Aggregate only: no user id, IP, session, user agent or timestamp finer than the day. Texts that look like
-- personal data (email address, phone or ID numbers, URLs) are never stored. Rows are deleted after 90 days.

create table public.search_misses (
  day date not null default ((now() at time zone 'Europe/Bucharest')::date),
  query text not null check (char_length(query) between 2 and 60),
  hits int not null default 1 check (hits > 0),
  primary key (day, query)
);
comment on table public.search_misses is
  'Daily counts of normalized search texts with no results (no personal data). 90-day retention.';

alter table public.search_misses enable row level security;
-- Staff read it (admin synonyms page); writes only through record_search_miss() (security definer).
create policy search_misses_staff_select on public.search_misses
  for select to authenticated using (public.is_staff());
revoke all on public.search_misses from anon, authenticated;
grant select on public.search_misses to authenticated;

-- Normalized form, or null when the text must not be stored (pure, unit-tested via SQL on DEV).
create or replace function public.search_miss_text(p_query text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when q is null or char_length(q) < 2 or char_length(q) > 60 then null
    when q ~ '@' then null                                     -- email addresses
    when q ~ '(https?:|www\.|\.(ro|com|eu|net|org|md|io|info|biz|me)\y)' then null  -- URLs / domains
    -- A run of 6+ digits once spaces, dots, dashes and slashes between digits are removed: phone, CNP, IBAN,
    -- card or order numbers ("0722 123 456"), while model names like "s24 ultra 512gb 5g" stay.
    when regexp_replace(q, '([0-9])[ ./-]+(?=[0-9])', '\1', 'g') ~ '[0-9]{6,}' then null
    else q
  end
  from (select nullif(btrim(regexp_replace(public.norm_text(coalesce(p_query, '')), '\s+', ' ', 'g')), '') as q) s
$$;
revoke execute on function public.search_miss_text(text) from public;
grant execute on function public.search_miss_text(text) to anon, authenticated, service_role;

-- Called by the search page (anon key) after a search found nothing. Re-checks that the text really finds nothing,
-- so it cannot be used to plant arbitrary rows for texts that do find products. At most 2000 distinct texts a day.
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
revoke execute on function public.record_search_miss(text) from public;
grant execute on function public.record_search_miss(text) to anon, authenticated, service_role;

-- Admin list: top texts over the last p_days days. Security invoker: RLS returns rows to staff only.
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
  order by 2 desc, 4 desc, 1
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
$$;
revoke execute on function public.admin_search_misses(int, int) from public, anon;
grant execute on function public.admin_search_misses(int, int) to authenticated, service_role;

create or replace function public.purge_search_misses()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.search_misses where day < (now() at time zone 'Europe/Bucharest')::date - 90
$$;
revoke execute on function public.purge_search_misses() from public, anon, authenticated;

select cron.schedule('pretzuri_purge_search_misses', '50 1 * * *', $$select public.purge_search_misses()$$);
