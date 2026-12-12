-- Document numbers are issued by the database when a document is first saved,
-- e.g. QT-256912-0001: prefix by kind (QT / BL / RE), Buddhist year + month of the
-- document date, running number that restarts every month. Unique per user.
-- Safe to re-run.

-- 1) Existing duplicates (same user, same number) get a suffix so the unique index can be created.
with d as (
  select id, row_number() over (partition by user_id, quote_no order by created_at, id) as n
  from public.quotes
)
update public.quotes q
set quote_no = q.quote_no || '-' || d.n,
    doc = jsonb_set(q.doc, '{no}', to_jsonb(q.quote_no || '-' || d.n))
from d
where d.id = q.id and d.n > 1;

create unique index if not exists quotes_user_no_key on public.quotes (user_id, quote_no);

-- 2) Number new documents on insert (when the client sends an empty number).
create or replace function public.quotes_assign_no() returns trigger
language plpgsql set search_path = '' as $$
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
  -- one numbering at a time per user + prefix, so two saves can't take the same number
  perform pg_advisory_xact_lock(hashtext(new.user_id::text || prefix));
  select coalesce(max(substring(quote_no from length(prefix) + 1)::int), 0) + 1 into n
  from public.quotes
  where user_id = new.user_id
    and quote_no like prefix || '%'
    and substring(quote_no from length(prefix) + 1) ~ '^[0-9]+$';
  new.quote_no := prefix || lpad(n::text, 4, '0');
  new.doc := jsonb_set(coalesce(new.doc, '{}'::jsonb), '{no}', to_jsonb(new.quote_no));
  return new;
end $$;

drop trigger if exists quotes_assign_no on public.quotes;
create trigger quotes_assign_no before insert on public.quotes
  for each row execute function public.quotes_assign_no();
