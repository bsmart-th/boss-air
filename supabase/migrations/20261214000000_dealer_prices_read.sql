-- Sales may see the company's cost prices (read only). Run after 20261211000000_roles_customers.sql. Safe to re-run.
--
-- Cost prices stay in the admin's profile and only admins can change them
-- (trigger profiles_dealer_prices_admin_only). This function lets admins and sales read them;
-- technicians without the sale role get nothing.
create or replace function public.company_dealer_prices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select p.dealer_prices
  from public.profiles p
  join public.members m on m.user_id = p.id
  where m.role = 'admin' and m.status = 'approved' and (select public.is_sale())
  order by (p.dealer_prices = '{}'::jsonb), m.created_at
  limit 1
$$;

revoke all on function public.company_dealer_prices() from public, anon;
grant execute on function public.company_dealer_prices() to authenticated;
