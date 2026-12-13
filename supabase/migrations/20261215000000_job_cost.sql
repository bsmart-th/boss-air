-- Technician fees are for admins only.
--
-- job_fee() (the rate-table fee of a job) is security definer and was callable by anyone through
-- the API, so a sale — or a visitor who is not signed in — could read the technicians' rates with it.
-- Only the jobs trigger needs it (the trigger runs as its owner), so nobody else may call it now.
revoke all on function public.job_fee(text, jsonb) from public, anon, authenticated;

-- The usual customer price is for signed-in members only.
revoke all on function public.job_suggest_price(text, jsonb) from public, anon;
grant execute on function public.job_suggest_price(text, jsonb) to authenticated;

-- What a service costs the company (the technician's fee), for the profit shown to admins on a quotation.
create or replace function public.job_cost(job_kind text, job_items jsonb) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then public.job_fee(job_kind, job_items) end
$$;
revoke all on function public.job_cost(text, jsonb) from public, anon;
grant execute on function public.job_cost(text, jsonb) to authenticated;
