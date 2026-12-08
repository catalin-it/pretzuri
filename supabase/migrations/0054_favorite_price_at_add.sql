-- 0054: remember the product's lowest price when it is added to favorites, so /cont/favorite can show how the price
-- moved since. Set only by the database (the client cannot choose it): on insert it is products.min_price at that
-- moment (null when the product has no active offer), and an update never changes it. Existing favorites keep null
-- (we do not know their price at the time; no change is shown for them).
-- RLS unchanged: favorites_own_all already limits every row to its owner.

alter table public.favorites add column price_at_add numeric(12, 2);

create or replace function public.favorites_price_at_add()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.price_at_add := (select p.min_price from public.products p where p.id = new.product_id);
  else
    new.price_at_add := old.price_at_add;
  end if;
  return new;
end $$;
revoke execute on function public.favorites_price_at_add() from public, anon;

drop trigger if exists favorites_price_at_add on public.favorites;
create trigger favorites_price_at_add
  before insert or update on public.favorites
  for each row execute function public.favorites_price_at_add();
