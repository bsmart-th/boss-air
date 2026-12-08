-- 2/3 Members with admin approval, protected catalog, richer quotations. Safe to re-run.
--
-- * Anyone can sign up; new accounts are 'pending' until an admin approves them.
-- * The very first account in the project becomes the admin automatically.
-- * Only approved members can read the catalog (prices) or use quotations.

-- ── Members ─────────────────────────────────────────────────────────────
create table if not exists public.members (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  email       text not null default '',
  full_name   text not null default '',
  phone       text not null default '',
  company     text not null default '',
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  role        text not null default 'user' check (role in ('user', 'admin')),
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null
);

alter table public.members enable row level security;

create or replace function public.is_approved() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = (select auth.uid()) and status = 'approved')
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = (select auth.uid()) and status = 'approved' and role = 'admin')
$$;

drop policy if exists "members: read own or admin" on public.members;
create policy "members: read own or admin" on public.members for select
  using ((select auth.uid()) = user_id or (select public.is_admin()));
drop policy if exists "members: admin update" on public.members;
create policy "members: admin update" on public.members for update
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "members: admin delete" on public.members;
create policy "members: admin delete" on public.members for delete
  using ((select public.is_admin()) and user_id <> (select auth.uid()));

-- New sign-ups get a members row (first one ever = approved admin).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare first_user boolean := not exists (select 1 from public.members where role = 'admin');
begin
  insert into public.members (user_id, email, full_name, phone, company, status, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    coalesce(new.raw_user_meta_data ->> 'company', ''),
    case when first_user then 'approved' else 'pending' end,
    case when first_user then 'admin' else 'user' end
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users created before this migration: approve them, oldest becomes admin.
insert into public.members (user_id, email, status, role, created_at)
select id, coalesce(email, ''), 'approved', 'user', created_at from auth.users
on conflict (user_id) do nothing;

update public.members set role = 'admin'
where user_id = (select user_id from public.members order by created_at limit 1)
  and not exists (select 1 from public.members where role = 'admin');

-- ── Catalog (one JSON document, readable only by approved members) ──────
create table if not exists public.catalog (
  id         integer primary key default 1 check (id = 1),
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.catalog enable row level security;

drop policy if exists "catalog: approved read" on public.catalog;
create policy "catalog: approved read" on public.catalog for select using ((select public.is_approved()));
drop policy if exists "catalog: admin insert" on public.catalog;
create policy "catalog: admin insert" on public.catalog for insert with check ((select public.is_admin()));
drop policy if exists "catalog: admin update" on public.catalog;
create policy "catalog: admin update" on public.catalog for update using ((select public.is_admin())) with check ((select public.is_admin()));

-- ── Company details printed on quotations ──────────────────────────────
alter table public.profiles add column if not exists company jsonb not null default '{}'::jsonb;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles for select
  using ((select auth.uid()) = id and (select public.is_approved()));
drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles for insert
  with check ((select auth.uid()) = id and (select public.is_approved()));
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update
  using ((select auth.uid()) = id and (select public.is_approved()))
  with check ((select auth.uid()) = id and (select public.is_approved()));

-- ── Quotations: full document (customer, lines, discounts, VAT mode…) ──
alter table public.quotes add column if not exists doc jsonb not null default '{}'::jsonb;

drop policy if exists "quotes: read own" on public.quotes;
create policy "quotes: read own" on public.quotes for select
  using ((select auth.uid()) = user_id and (select public.is_approved()));
drop policy if exists "quotes: insert own" on public.quotes;
create policy "quotes: insert own" on public.quotes for insert
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
drop policy if exists "quotes: update own" on public.quotes;
create policy "quotes: update own" on public.quotes for update
  using ((select auth.uid()) = user_id and (select public.is_approved()))
  with check ((select auth.uid()) = user_id and (select public.is_approved()));
drop policy if exists "quotes: delete own" on public.quotes;
create policy "quotes: delete own" on public.quotes for delete
  using ((select auth.uid()) = user_id and (select public.is_approved()));
