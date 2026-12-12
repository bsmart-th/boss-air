-- Service jobs (install / clean / repair), the customers' air-conditioners, technician rates.
-- Run after 20261211000000_roles_customers.sql. Safe to re-run.
--
-- * Admins and the sale who looks after a job create it, pick the technician (partner) and the date.
-- * Partners only see the jobs given to them. They can't change a job directly: they accept it,
--   ask to move it (with a reason and dates that suit them), or close it, through the functions below.
--   A new date is set only by an admin or the sale, after talking to the customer.
-- * The technician's fee comes from the rate table (by job type, air-con type and BTU) unless typed in.

-- ── helpers ────────────────────────────────────────────────────────────
create or replace function public.can_manage_customer(cid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.customers c where c.id = cid and c.owner_id = (select auth.uid()) and public.is_sale()
  )
$$;

-- Cleaning reminder: every N months, per customer (null = no reminder)
alter table public.customers add column if not exists clean_every_months integer
  check (clean_every_months is null or clean_every_months between 1 and 36);

-- ── air-conditioners at each customer ──────────────────────────────────
create table if not exists public.units (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.customers (id) on delete cascade,
  title        text not null default '',
  model        text not null default '',
  category     text not null default '',   -- catalog category id: wall, cassette, concealed…
  btu          integer,
  location     text not null default '',   -- room / floor
  serial       text not null default '',
  receipt_id   uuid references public.quotes (id) on delete set null,
  purchased_on date,
  installed_on date,
  note         text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists units_customer_idx on public.units (customer_id);

alter table public.units enable row level security;
drop policy if exists "units: manage" on public.units;
create policy "units: manage" on public.units for all
  using ((select public.can_manage_customer(customer_id)))
  with check ((select public.can_manage_customer(customer_id)));

-- ── technician rates (admin only) ──────────────────────────────────────
create table if not exists public.partner_rates (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('install', 'clean', 'repair', 'check', 'other')),
  category   text not null default '',    -- '' = every air-con type
  btu_min    integer not null default 0,
  btu_max    integer,                     -- null = no upper limit
  fee        numeric not null check (fee >= 0),   -- paid to the technician, per unit
  price      numeric check (price >= 0),          -- usual price for the customer, per unit (suggestion)
  note       text not null default '',
  created_at timestamptz not null default now()
);

alter table public.partner_rates enable row level security;
drop policy if exists "partner_rates: admin" on public.partner_rates;
create policy "partner_rates: admin" on public.partner_rates for all
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ── jobs ───────────────────────────────────────────────────────────────
create table if not exists public.jobs (
  id            uuid primary key default gen_random_uuid(),
  customer_id   uuid references public.customers (id) on delete set null,
  sale_id       uuid default auth.uid() references auth.users (id) on delete set null,
  partner_id    uuid references auth.users (id) on delete set null,
  kind          text not null default 'clean' check (kind in ('install', 'clean', 'repair', 'check', 'other')),
  -- new: no technician/date yet · assigned: waiting for the technician to accept · accepted: booked
  -- reschedule: the technician asked to move it · done · cancelled
  status        text not null default 'new' check (status in ('new', 'assigned', 'accepted', 'reschedule', 'done', 'cancelled')),
  scheduled_at  timestamptz,
  -- copy of the customer's details for the technician (partners can't read the customer list)
  customer_name text not null default '',
  address       text not null default '',
  contact       text not null default '',
  phone         text not null default '',
  items         jsonb not null default '[]'::jsonb,   -- [{unitId, title, category, btu, qty}]
  price         numeric not null default 0,           -- the customer pays for this job (incl. VAT)
  partner_fee   numeric,                              -- to the technician (from the rate table unless fee_manual)
  fee_manual    boolean not null default false,       -- an admin typed the fee: don't recalculate it
  pay_method    text not null default 'transfer' check (pay_method in ('transfer', 'onsite')),
  collected     numeric not null default 0,           -- money the technician took on site for the company
  remitted      boolean not null default false,       -- … and has handed over
  partner_paid_at timestamptz,
  receipt_id    uuid references public.quotes (id) on delete set null,
  request       jsonb,                                -- technician's reschedule request {reason, options, at}
  log           jsonb not null default '[]'::jsonb,   -- [{at, by, action, note}]
  note          text not null default '',
  done_note     text not null default '',
  done_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists jobs_scheduled_idx on public.jobs (scheduled_at);
create index if not exists jobs_partner_idx on public.jobs (partner_id, status);
create index if not exists jobs_customer_idx on public.jobs (customer_id);

alter table public.jobs enable row level security;
drop policy if exists "jobs: read" on public.jobs;
create policy "jobs: read" on public.jobs for select
  using ((select public.is_admin()) or (sale_id = (select auth.uid()) and (select public.is_sale())) or partner_id = (select auth.uid()));
drop policy if exists "jobs: insert" on public.jobs;
create policy "jobs: insert" on public.jobs for insert
  with check ((select public.is_admin()) or (sale_id = (select auth.uid()) and (select public.is_sale())));
drop policy if exists "jobs: update" on public.jobs;
create policy "jobs: update" on public.jobs for update
  using ((select public.is_admin()) or (sale_id = (select auth.uid()) and (select public.is_sale())))
  with check ((select public.is_admin()) or (sale_id = (select auth.uid()) and (select public.is_sale())));
drop policy if exists "jobs: delete" on public.jobs;
create policy "jobs: delete" on public.jobs for delete
  using ((select public.is_admin()) or (sale_id = (select auth.uid()) and (select public.is_sale())));

-- Technician's fee from the rate table: per unit, the most specific matching rate
-- (own air-con type before “every type”, then the narrowest BTU range). Null when any unit has no rate.
create or replace function public.job_fee(job_kind text, job_items jsonb) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare
  it    jsonb;
  r     numeric;
  total numeric := 0;
begin
  if jsonb_array_length(coalesce(job_items, '[]'::jsonb)) = 0 then
    return null;
  end if;
  for it in select * from jsonb_array_elements(job_items) loop
    select pr.fee into r
    from public.partner_rates pr
    where pr.kind = job_kind
      and (pr.category = '' or pr.category = coalesce(it ->> 'category', ''))
      and coalesce((it ->> 'btu')::int, 0) >= pr.btu_min
      and (pr.btu_max is null or coalesce((it ->> 'btu')::int, 0) <= pr.btu_max)
    order by (pr.category = '') , coalesce(pr.btu_max, 2147483647) - pr.btu_min
    limit 1;
    if r is null then
      return null;
    end if;
    total := total + r * greatest(coalesce((it ->> 'qty')::numeric, 1), 1);
  end loop;
  return total;
end $$;

-- Usual customer price from the rate table (for sales, who can't read the rates).
create or replace function public.job_suggest_price(job_kind text, job_items jsonb) returns numeric
language plpgsql stable security definer set search_path = '' as $$
declare
  it    jsonb;
  r     numeric;
  total numeric := 0;
begin
  if not public.is_sale() or jsonb_array_length(coalesce(job_items, '[]'::jsonb)) = 0 then
    return null;
  end if;
  for it in select * from jsonb_array_elements(job_items) loop
    select pr.price into r
    from public.partner_rates pr
    where pr.kind = job_kind and pr.price is not null
      and (pr.category = '' or pr.category = coalesce(it ->> 'category', ''))
      and coalesce((it ->> 'btu')::int, 0) >= pr.btu_min
      and (pr.btu_max is null or coalesce((it ->> 'btu')::int, 0) <= pr.btu_max)
    order by (pr.category = ''), coalesce(pr.btu_max, 2147483647) - pr.btu_min
    limit 1;
    if r is null then
      return null;
    end if;
    total := total + r * greatest(coalesce((it ->> 'qty')::numeric, 1), 1);
  end loop;
  return total;
end $$;

-- The fee follows the rate table until an admin types one in (fee_manual); only admins set it by hand.
create or replace function public.jobs_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if not public.is_admin() then
    new.fee_manual := case when tg_op = 'INSERT' then false else old.fee_manual end;
    if new.fee_manual then new.partner_fee := old.partner_fee; end if;
  end if;
  -- (a finished job keeps the fee it was closed with, even if the rates change later)
  if not new.fee_manual and (tg_op = 'INSERT' or old.status <> 'done') then
    new.partner_fee := public.job_fee(new.kind, new.items);
  end if;
  if new.status = 'done' and new.done_at is null then
    new.done_at := now();
  end if;
  return new;
end $$;

drop trigger if exists jobs_before_write on public.jobs;
create trigger jobs_before_write before insert or update on public.jobs
  for each row execute function public.jobs_before_write();

-- ── technicians: who can be picked, and what they may do to their own jobs ──
create or replace function public.list_partners() returns table (user_id uuid, name text, phone text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, coalesce(nullif(m.full_name, ''), m.email), m.phone
  from public.members m
  where m.status = 'approved' and m.is_partner and public.is_sale()
  order by 2
$$;

create or replace function public.partner_job_action(job_id uuid, action text, reason text default '', options timestamptz[] default '{}', amount numeric default null)
returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare
  j   public.jobs;
  me  uuid := (select auth.uid());
  entry jsonb;
begin
  select * into j from public.jobs where id = job_id for update;
  if j.id is null or j.partner_id is distinct from me
     or not exists (select 1 from public.members where user_id = me and status = 'approved' and is_partner) then
    raise exception 'not your job' using errcode = '42501';
  end if;
  entry := jsonb_build_object('at', now(), 'by', me, 'action', action, 'note', coalesce(reason, ''));

  if action = 'accept' then
    if j.status <> 'assigned' then raise exception 'job is not waiting for you (%)', j.status; end if;
    update public.jobs set status = 'accepted', log = log || entry where id = job_id returning * into j;
  elsif action = 'reschedule' then
    -- “can't make it”: before or after accepting, also when the job couldn't be finished on site
    if j.status not in ('assigned', 'accepted') then raise exception 'job can''t be moved now (%)', j.status; end if;
    if coalesce(btrim(reason), '') = '' then raise exception 'reason required'; end if;
    update public.jobs
    set status = 'reschedule',
        request = jsonb_build_object('reason', reason, 'options', to_jsonb(coalesce(options, '{}')), 'at', now()),
        log = log || (entry || jsonb_build_object('options', to_jsonb(coalesce(options, '{}'))))
    where id = job_id returning * into j;
  elsif action = 'done' then
    if j.status not in ('assigned', 'accepted') then raise exception 'job can''t be closed now (%)', j.status; end if;
    update public.jobs
    set status = 'done', done_at = now(), done_note = coalesce(reason, ''),
        collected = case when j.pay_method = 'onsite' then coalesce(amount, j.price) else 0 end,
        log = log || entry
    where id = job_id returning * into j;
  else
    raise exception 'unknown action %', action;
  end if;
  return j;
end $$;
