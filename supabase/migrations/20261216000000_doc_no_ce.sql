-- Document numbers use the Christian-era year: QT-202612-0001 (was QT-256912-0001, Buddhist era).
-- The prefix follows the document's own date, so the running number starts again at 0001 every month
-- and every year by itself. Numbers stay unique across all users (index quotes_no_key). Safe to re-run.

-- 1. Preview of the next number (the real one is issued by the trigger below).
create or replace function public.next_doc_no(kind text, d date) returns text
language sql stable security definer set search_path = '' as $$
  with p as (
    select (case kind when 'invoice' then 'BL' when 'receipt' then 'RE' else 'QT' end)
           || '-' || extract(year from d)::int::text || lpad(extract(month from d)::text, 2, '0') || '-' as prefix
  )
  select p.prefix || lpad((coalesce(max(substring(q.quote_no from length(p.prefix) + 1)::int), 0) + 1)::text, 4, '0')
  from p left join public.quotes q
    on q.quote_no like p.prefix || '%' and substring(q.quote_no from length(p.prefix) + 1) ~ '^[0-9]+$'
  where (select public.is_sale())
  group by p.prefix
$$;

-- 2. The number given to a new document.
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
            || '-' || extract(year from d)::int::text || lpad(extract(month from d)::text, 2, '0') || '-';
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

-- 3. Existing documents: the same number with the year in the Christian era (2569 → 2026),
--    in the number itself and wherever another document refers to it.
create or replace function pg_temp.ce_no(no text) returns text language sql immutable as $$
  select case when no ~ '^(QT|BL|RE)-2[4-9][0-9]{2}(0[1-9]|1[0-2])-[0-9]+$' and substring(no from 4 for 4)::int >= 2443
    then substring(no from 1 for 3) || (substring(no from 4 for 4)::int - 543)::text || substring(no from 8)
    else no end
$$;

update public.quotes q
set quote_no = pg_temp.ce_no(q.quote_no),
    doc = q.doc
          || case when q.doc ? 'no' then jsonb_build_object('no', pg_temp.ce_no(q.doc ->> 'no')) else '{}'::jsonb end
          || case when q.doc ? 'refNo' then jsonb_build_object('refNo', pg_temp.ce_no(q.doc ->> 'refNo')) else '{}'::jsonb end
where q.quote_no is distinct from pg_temp.ce_no(q.quote_no)
   or (q.doc ->> 'no') is distinct from pg_temp.ce_no(q.doc ->> 'no')
   or (q.doc ->> 'refNo') is distinct from pg_temp.ce_no(q.doc ->> 'refNo');
