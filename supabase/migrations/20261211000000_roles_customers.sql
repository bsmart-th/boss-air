-- Sales / partner roles, one company: shared document numbers, company details and a customer list.
-- Run after 20261210000000_doc_numbers.sql. Safe to re-run.
--
-- * admin    : sees and edits everything (all documents, all customers, cost prices).
-- * sale     : catalog, own quotations/receipts and own customers.
-- * partner  : technician (install / cleaning). Job pages come later; for now no catalog or documents.
--   One person can be sale and partner at the same time.

-- ── Roles ──────────────────────────────────────────────────────────────
alter table public.members add column if not exists is_sale boolean not null default true;
alter table public.members add column if not exists is_partner boolean not null default false;

create or replace function public.is_sale() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members
    where user_id = (select auth.uid()) and status = 'approved' and (is_sale or role = 'admin')
  )
$$;

-- Catalog prices: sales and admins only (partners don't see air-con prices).
drop policy if exists "catalog: approved read" on public.catalog;
drop policy if exists "catalog: sale read" on public.catalog;
create policy "catalog: sale read" on public.catalog for select using ((select public.is_sale()));

-- ── Company details: one company, set by the admin, used on everyone's documents ──
-- Sales get the admin's details without the signature (they sign printed documents by hand).
create or replace function public.company_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select (jsonb_build_object('name', p.shop_name, 'address', p.shop_info) || coalesce(p.company, '{}'::jsonb))
         - case when public.is_admin() then '' else 'signature' end
  from public.profiles p
  join public.members m on m.user_id = p.id
  where m.role = 'admin' and m.status = 'approved' and (select public.is_sale())
  order by m.created_at
  limit 1
$$;

-- ── Quotations / receipts: admins see and edit all; sales their own ────
drop policy if exists "quotes: read own" on public.quotes;
create policy "quotes: read own" on public.quotes for select
  using (((select auth.uid()) = user_id and (select public.is_sale())) or (select public.is_admin()));
drop policy if exists "quotes: insert own" on public.quotes;
create policy "quotes: insert own" on public.quotes for insert
  with check (((select auth.uid()) = user_id and (select public.is_sale())) or (select public.is_admin()));
drop policy if exists "quotes: update own" on public.quotes;
create policy "quotes: update own" on public.quotes for update
  using (((select auth.uid()) = user_id and (select public.is_sale())) or (select public.is_admin()))
  with check (((select auth.uid()) = user_id and (select public.is_sale())) or (select public.is_admin()));
drop policy if exists "quotes: delete own" on public.quotes;
create policy "quotes: delete own" on public.quotes for delete
  using (((select auth.uid()) = user_id and (select public.is_sale())) or (select public.is_admin()));

-- ── Document numbers: one running number for the whole company ─────────
-- (before: each user had their own QT-…-0001). Existing duplicates across users get a suffix.
with d as (
  select id, row_number() over (partition by quote_no order by created_at, id) as n
  from public.quotes
)
update public.quotes q
set quote_no = q.quote_no || '-' || d.n,
    doc = jsonb_set(q.doc, '{no}', to_jsonb(q.quote_no || '-' || d.n))
from d
where d.id = q.id and d.n > 1;

drop index if exists public.quotes_user_no_key;
create unique index if not exists quotes_no_key on public.quotes (quote_no);

create or replace function public.next_doc_no(kind text, d date) returns text
language sql stable security definer set search_path = '' as $$
  with p as (
    select (case kind when 'invoice' then 'BL' when 'receipt' then 'RE' else 'QT' end)
           || '-' || (extract(year from d)::int + 543)::text || lpad(extract(month from d)::text, 2, '0') || '-' as prefix
  )
  select p.prefix || lpad((coalesce(max(substring(q.quote_no from length(p.prefix) + 1)::int), 0) + 1)::text, 4, '0')
  from p left join public.quotes q
    on q.quote_no like p.prefix || '%' and substring(q.quote_no from length(p.prefix) + 1) ~ '^[0-9]+$'
  where (select public.is_sale())
  group by p.prefix
$$;

-- security definer: the next number has to see every user's documents, not only the caller's
create or replace function public.quotes_assign_no() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  kind   text := coalesce(nullif(new.doc ->> 'kind', ''), 'quotation');
  d      date := coalesce(nullif(new.doc ->> 'date', '')::date, (now() at time zone 'Asia/Bangkok')::date);
  prefix text;
  n      integer;
begin
  if coalesce(new.quote_no, '') <> '' then
    return new;
  end if;
  prefix := case kind when 'invoice' then 'BL' when 'receipt' then 'RE' else 'QT' end
            || '-' || (extract(year from d)::int + 543)::text || lpad(extract(month from d)::text, 2, '0') || '-';
  -- one numbering at a time per prefix, so two saves can't take the same number
  perform pg_advisory_xact_lock(hashtext('quotes_no:' || prefix));
  select coalesce(max(substring(quote_no from length(prefix) + 1)::int), 0) + 1 into n
  from public.quotes
  where quote_no like prefix || '%'
    and substring(quote_no from length(prefix) + 1) ~ '^[0-9]+$';
  new.quote_no := prefix || lpad(n::text, 4, '0');
  new.doc := jsonb_set(coalesce(new.doc, '{}'::jsonb), '{no}', to_jsonb(new.quote_no));
  return new;
end $$;

drop trigger if exists quotes_assign_no on public.quotes;
create trigger quotes_assign_no before insert on public.quotes
  for each row execute function public.quotes_assign_no();

-- ── Customers ──────────────────────────────────────────────────────────
create table if not exists public.customers (
  id         uuid primary key default gen_random_uuid(),
  -- the sale who looks after this customer (kept when that account is deleted: admins still see it)
  owner_id   uuid default auth.uid() references auth.users (id) on delete set null,
  code       text not null default '',
  name       text not null check (btrim(name) <> ''),
  tax_id     text not null default '',
  branch     text not null default '',
  address    text not null default '',
  contact    text not null default '',
  phone      text not null default '',
  email      text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customers_owner_name_idx on public.customers (owner_id, lower(name));

alter table public.customers enable row level security;

drop policy if exists "customers: read" on public.customers;
create policy "customers: read" on public.customers for select
  using ((owner_id = (select auth.uid()) and (select public.is_sale())) or (select public.is_admin()));
drop policy if exists "customers: insert" on public.customers;
create policy "customers: insert" on public.customers for insert
  with check ((owner_id = (select auth.uid()) and (select public.is_sale())) or (select public.is_admin()));
drop policy if exists "customers: update" on public.customers;
create policy "customers: update" on public.customers for update
  using ((owner_id = (select auth.uid()) and (select public.is_sale())) or (select public.is_admin()))
  with check ((owner_id = (select auth.uid()) and (select public.is_sale())) or (select public.is_admin()));
drop policy if exists "customers: delete" on public.customers;
create policy "customers: delete" on public.customers for delete
  using ((owner_id = (select auth.uid()) and (select public.is_sale())) or (select public.is_admin()));

-- Customers of documents saved so far go into the list (one per owner + name, latest details),
-- and the documents are linked to them.
insert into public.customers (owner_id, code, name, tax_id, branch, address, contact, phone, email, created_at)
select distinct on (q.user_id, lower(btrim(q.doc -> 'customer' ->> 'name')))
  q.user_id,
  coalesce(q.doc -> 'customer' ->> 'code', ''),
  btrim(q.doc -> 'customer' ->> 'name'),
  coalesce(q.doc -> 'customer' ->> 'taxId', ''),
  coalesce(q.doc -> 'customer' ->> 'branch', ''),
  coalesce(q.doc -> 'customer' ->> 'address', ''),
  coalesce(q.doc -> 'customer' ->> 'contact', ''),
  coalesce(q.doc -> 'customer' ->> 'phone', ''),
  coalesce(q.doc -> 'customer' ->> 'email', ''),
  q.created_at
from public.quotes q
where coalesce(btrim(q.doc -> 'customer' ->> 'name'), '') <> ''
  and coalesce(q.doc ->> 'customerId', '') = ''
  and not exists (
    select 1 from public.customers c
    where c.owner_id = q.user_id and lower(c.name) = lower(btrim(q.doc -> 'customer' ->> 'name'))
  )
order by q.user_id, lower(btrim(q.doc -> 'customer' ->> 'name')), q.updated_at desc;

update public.quotes q
set doc = jsonb_set(q.doc, '{customerId}', to_jsonb(c.id::text))
from public.customers c
where c.owner_id = q.user_id
  and lower(c.name) = lower(btrim(q.doc -> 'customer' ->> 'name'))
  and coalesce(q.doc ->> 'customerId', '') = '';
