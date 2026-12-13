-- Everyone signs their own documents. Run after 20261211000000_roles_customers.sql. Safe to re-run.
--
-- A member's signature is kept in their own profile (profiles.company ->> 'signature'), which only
-- they can read. Admins open every sale's documents, so they may read the issuer's signature too.
create or replace function public.member_signature(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(p.company ->> 'signature', '')
  from public.profiles p
  where p.id = uid and (uid = (select auth.uid()) or (select public.is_admin()))
$$;

revoke all on function public.member_signature(uuid) from public, anon;
grant execute on function public.member_signature(uuid) to authenticated;

-- Members set their own name (printed under their signature). Only admins can change other columns of members.
create or replace function public.set_my_name(name text) returns void
language sql security definer set search_path = '' as $$
  update public.members set full_name = left(btrim(coalesce(name, '')), 120) where user_id = (select auth.uid())
$$;

revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_my_name(text) to authenticated;
