-- 1/3 Base tables (already applied on bsmart-air). Safe to re-run.
-- Every table has Row Level Security: each signed-in user sees only their own rows.

-- Shop details printed on quotations (one row per user)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  shop_name text not null default '',
  shop_info text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles for select using ((select auth.uid()) = id);
drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles for insert with check ((select auth.uid()) = id);
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Saved quotations
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  quote_no text not null,
  customer text not null default '',
  discount numeric not null default 0 check (discount between 0 and 100),
  valid_days integer not null default 30 check (valid_days > 0),
  lines jsonb not null default '[]'::jsonb,   -- [{key, model, desc, btu, price, qty, label, seriesId}]
  total numeric not null default 0,           -- net total incl. VAT, for listing
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists quotes_user_created_idx on public.quotes (user_id, created_at desc);

alter table public.quotes enable row level security;

drop policy if exists "quotes: read own" on public.quotes;
create policy "quotes: read own" on public.quotes for select using ((select auth.uid()) = user_id);
drop policy if exists "quotes: insert own" on public.quotes;
create policy "quotes: insert own" on public.quotes for insert with check ((select auth.uid()) = user_id);
drop policy if exists "quotes: update own" on public.quotes;
create policy "quotes: update own" on public.quotes for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "quotes: delete own" on public.quotes;
create policy "quotes: delete own" on public.quotes for delete using ((select auth.uid()) = user_id);
