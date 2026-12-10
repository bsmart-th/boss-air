import { supabase } from './supabase'
import type { Catalog, Company, DocStatus, Member, QuoteDoc } from './types'
import { emptyCompany, normalizeDoc } from './quote'

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}

/* ── Members / approval ─────────────────────────────────────────────── */

export async function getMember(userId: string): Promise<Member | null> {
  const { data, error } = await db().from('members').select('*').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return data as Member | null
}

export async function listMembers(): Promise<Member[]> {
  const { data, error } = await db().from('members').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data as Member[]
}

export async function updateMember(userId: string, patch: Partial<Pick<Member, 'status' | 'role'>>, reviewer: string) {
  const { error } = await db()
    .from('members')
    .update({ ...patch, reviewed_at: new Date().toISOString(), reviewed_by: reviewer })
    .eq('user_id', userId)
  if (error) throw error
}

/* ── Catalog ────────────────────────────────────────────────────────── */

export async function loadCatalog(): Promise<Catalog | null> {
  const { data, error } = await db().from('catalog').select('data').eq('id', 1).maybeSingle()
  if (error) throw error
  return (data?.data as Catalog) ?? null
}

/* ── Company profile (printed on quotations) ────────────────────────── */

export async function loadCompany(userId: string): Promise<Company> {
  const { data, error } = await db().from('profiles').select('shop_name, shop_info, company').eq('id', userId).maybeSingle()
  if (error) throw error
  const saved: Partial<Company> = { name: data?.shop_name ?? '', address: data?.shop_info ?? '', ...((data?.company ?? {}) as Partial<Company>) }
  // empty fields fall back to the site's company (บริษัท เซต บี โซลูชันส์)
  const out = { ...emptyCompany }
  for (const k of Object.keys(saved) as (keyof Company)[]) if (saved[k]) out[k] = saved[k] as string
  return out
}

export async function saveCompany(userId: string, company: Company) {
  const { error } = await db()
    .from('profiles')
    .upsert({ id: userId, shop_name: company.name, company, updated_at: new Date().toISOString() })
  if (error) throw error
}

/* ── Quotations ─────────────────────────────────────────────────────── */

export interface SavedQuote {
  id: string
  quote_no: string
  customer: string
  total: number
  doc: QuoteDoc
  created_at: string
  updated_at: string
}

interface QuoteRow {
  id: string
  quote_no: string
  customer: string
  discount: number
  valid_days: number
  lines: unknown[]
  total: number
  doc: Partial<QuoteDoc> | null
  created_at: string
  updated_at: string
}

export async function listQuotes(): Promise<SavedQuote[]> {
  const { data, error } = await db().from('quotes').select('*').order('updated_at', { ascending: false }).limit(1000)
  if (error) throw error
  return (data as QuoteRow[]).map((r) => ({
    id: r.id,
    quote_no: r.quote_no,
    customer: r.customer,
    total: Number(r.total),
    created_at: r.created_at,
    updated_at: r.updated_at,
    // rows saved before `doc` existed only have the flat columns
    doc: normalizeDoc(r.doc && Object.keys(r.doc).length
      ? r.doc
      : { no: r.quote_no, validDays: r.valid_days, customer: { name: r.customer } as QuoteDoc['customer'], lines: r.lines as QuoteDoc['lines'], discount: Number(r.discount) || 0 }),
  }))
}

export async function saveQuote(doc: QuoteDoc, total: number, id: string | null): Promise<string> {
  const row = {
    quote_no: doc.no,
    customer: doc.customer.name,
    discount: 0,
    valid_days: doc.validDays,
    lines: doc.lines,
    total,
    doc,
    updated_at: new Date().toISOString(),
  }
  const res = id
    ? await db().from('quotes').update(row).eq('id', id).select('id').single()
    : await db().from('quotes').insert(row).select('id').single()
  if (res.error) throw res.error
  return res.data.id as string
}

export async function deleteQuote(id: string) {
  const { error } = await db().from('quotes').delete().eq('id', id)
  if (error) throw error
}

/** Change the status of a saved document (kept inside its `doc` JSON). */
export async function setQuoteStatus(id: string, status: DocStatus) {
  const { data, error } = await db().from('quotes').select('doc').eq('id', id).single()
  if (error) throw error
  const doc = { ...((data?.doc ?? {}) as Partial<QuoteDoc>), status }
  const res = await db().from('quotes').update({ doc, updated_at: new Date().toISOString() }).eq('id', id)
  if (res.error) throw res.error
}
