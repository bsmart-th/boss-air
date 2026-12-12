-- Dealer prices: what STAR-AIRE actually charges this user per model (incl. VAT),
-- keyed by catalog item key. Private to the user (profiles RLS). Safe to re-run.
alter table public.profiles add column if not exists dealer_prices jsonb not null default '{}'::jsonb;

-- Only admins may record dealer prices (the page is admin-only; this enforces it in the database too).
create or replace function public.profiles_dealer_prices_admin_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'INSERT' and new.dealer_prices <> '{}'::jsonb)
     or (tg_op = 'UPDATE' and new.dealer_prices is distinct from old.dealer_prices) then
    if not public.is_admin() then
      raise exception 'only admins can change dealer prices' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_dealer_prices_admin_only on public.profiles;
create trigger profiles_dealer_prices_admin_only before insert or update on public.profiles
  for each row execute function public.profiles_dealer_prices_admin_only();
