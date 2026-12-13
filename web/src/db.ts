import { supabase } from './supabase'
import type { Catalog, Company, CustomerRec, DocStatus, Member, QuoteDoc } from './types'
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

export async function updateMember(userId: string, patch: Partial<Pick<Member, 'status' | 'role' | 'is_sale' | 'is_partner'>>, reviewer: string) {
  const { error } = await db()
    .from('members')
    .update({ ...patch, reviewed_at: new Date().toISOString(), reviewed_by: reviewer })
    .eq('user_id', userId)
  if (error) {
    if (error.code === 'PGRST204' || error.code === '42703') throw new Error(NEED_ROLES_SQL)
    throw error
  }
}

const NEED_ROLES_SQL = 'ยังไม่ได้รัน SQL ไฟล์ 20261211000000_roles_customers.sql ใน Supabase'
/** errors of a missing table / column / function → “run the SQL file” */
const missing = (e: { code?: string }) => ['42P01', 'PGRST205', 'PGRST202', '42883', '42703', 'PGRST204'].includes(e.code ?? '')

/* ── Catalog ────────────────────────────────────────────────────────── */

export async function loadCatalog(): Promise<Catalog | null> {
  const { data, error } = await db().from('catalog').select('data').eq('id', 1).maybeSingle()
  if (error) throw error
  return (data?.data as Catalog) ?? null
}

/* ── Company profile (printed on quotations) ────────────────────────── */

/**
 * Company details for documents. Admins edit their own; everyone else gets the admin's
 * (one company), without the signature. Before migration 20261211000000: the user's own.
 */
export async function loadCompany(userId: string, shared: boolean): Promise<{ company: Company; shared: boolean }> {
  let saved: Partial<Company> | null = null
  let fromAdmin = false
  if (shared) {
    const { data, error } = await db().rpc('company_profile')
    if (error && !missing(error)) throw error
    if (!error) { saved = (data ?? {}) as Partial<Company>; fromAdmin = true }
  }
  if (!saved) {
    const { data, error } = await db().from('profiles').select('shop_name, shop_info, company').eq('id', userId).maybeSingle()
    if (error) throw error
    saved = { name: data?.shop_name ?? '', address: data?.shop_info ?? '', ...((data?.company ?? {}) as Partial<Company>) }
  }
  // empty fields fall back to the site's company (บริษัท เซต บี โซลูชันส์)
  const out = { ...emptyCompany }
  for (const k of Object.keys(saved) as (keyof Company)[]) if (saved[k]) out[k] = saved[k] as string
  return { company: out, shared: fromAdmin }
}

export async function saveCompany(userId: string, company: Company) {
  const { error } = await db()
    .from('profiles')
    .upsert({ id: userId, shop_name: company.name, company, updated_at: new Date().toISOString() })
  if (error) throw error
}

/** A sale's own signature (kept in their own profile; the company details come from the admin). */
export async function loadOwnSignature(userId: string): Promise<string> {
  const { data, error } = await db().from('profiles').select('company').eq('id', userId).maybeSingle()
  if (error) throw error
  return ((data?.company ?? {}) as Partial<Company>).signature ?? ''
}

export async function saveOwnSignature(userId: string, signature: string) {
  const { error } = await db().from('profiles').upsert({ id: userId, company: { signature }, updated_at: new Date().toISOString() })
  if (error) throw error
}

/** The signed-in member's own name (printed under their signature). */
export async function setMyName(name: string) {
  const { error } = await db().rpc('set_my_name', { name })
  if (error) throw error.code === 'PGRST202' ? new Error('ยังไม่ได้รัน SQL ไฟล์ 20261214000100_signatures.sql ใน Supabase') : error
}

/** Signature of the member who issued a document (admins only; '' when there is none or the SQL is not run yet). */
export async function loadMemberSignature(userId: string): Promise<string> {
  const { data, error } = await db().rpc('member_signature', { uid: userId })
  if (error) return ''
  return (data as string | null) ?? ''
}

/* ── Quotations ─────────────────────────────────────────────────────── */

export interface SavedQuote {
  id: string
  /** who made it (the sale); admins see everyone's */
  user_id: string
  quote_no: string
  customer: string
  total: number
  doc: QuoteDoc
  created_at: string
  updated_at: string
}

interface QuoteRow {
  id: string
  user_id: string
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
    user_id: r.user_id,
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

/**
 * Insert or update a document. New documents are sent without a number: the database
 * issues the next one (see migration 20261210000000_doc_numbers.sql) and returns it.
 */
export async function saveQuote(doc: QuoteDoc, total: number, id: string | null, ownerId?: string): Promise<{ id: string; no: string }> {
  const no = id ? doc.no : ''
  const row = {
    // admins can issue a document for a sale (e.g. the receipt of that sale's quotation)
    ...(!id && ownerId ? { user_id: ownerId } : {}),
    quote_no: no,
    customer: doc.customer.name,
    discount: 0,
    valid_days: doc.validDays,
    lines: doc.lines,
    total,
    doc: { ...doc, no },
    updated_at: new Date().toISOString(),
  }
  const res = id
    ? await db().from('quotes').update(row).eq('id', id).select('id, quote_no').single()
    : await db().from('quotes').insert(row).select('id, quote_no').single()
  if (res.error) {
    if (res.error.code === '23505') throw new Error(`เลขที่ ${doc.no} มีอยู่แล้ว — เลขที่เอกสารห้ามซ้ำ`)
    throw res.error
  }
  if (!res.data.quote_no) {
    // the numbering trigger is missing: don't keep a document without a number
    await db().from('quotes').delete().eq('id', res.data.id)
    throw new Error('ระบบออกเลขที่ยังไม่พร้อม — ต้องรัน SQL ไฟล์ 20261210000000_doc_numbers.sql ใน Supabase ก่อน')
  }
  return { id: res.data.id as string, no: res.data.quote_no as string }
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

/* ── Dealer prices (cost from STAR-AIRE, per model) ─────────────────── */

export async function loadDealerPrices(userId: string): Promise<Record<string, number>> {
  const { data, error } = await db().from('profiles').select('dealer_prices').eq('id', userId).maybeSingle()
  if (error) {
    if (error.code === '42703') throw new Error('ยังไม่ได้รัน SQL ไฟล์ 20261210000100_dealer_prices.sql ใน Supabase')
    throw error
  }
  return (data?.dealer_prices ?? {}) as Record<string, number>
}

/** The company's cost prices as recorded by the admin — what a sale sees (read only). */
export async function loadCompanyDealerPrices(): Promise<Record<string, number>> {
  const { data, error } = await db().rpc('company_dealer_prices')
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new Error('ยังไม่ได้รัน SQL ไฟล์ 20261214000000_dealer_prices_read.sql ใน Supabase')
    throw error
  }
  return (data ?? {}) as Record<string, number>
}

export async function saveDealerPrices(userId: string, prices: Record<string, number>) {
  const { error } = await db().from('profiles').upsert({ id: userId, dealer_prices: prices, updated_at: new Date().toISOString() })
  if (error) {
    if (error.code === '42703' || error.code === 'PGRST204') throw new Error('ยังไม่ได้รัน SQL ไฟล์ 20261210000100_dealer_prices.sql ใน Supabase')
    throw error
  }
}

/** Next number the database would issue (preview only; another save may take it first). */
export async function nextDocNo(kind: string, date: string): Promise<string | null> {
  const { data, error } = await db().rpc('next_doc_no', { kind, d: date })
  if (error) return null
  return (data as string | null) ?? null
}

/* ── Customers ──────────────────────────────────────────────────────── */

interface CustomerRow {
  id: string
  owner_id: string | null
  code: string
  name: string
  tax_id: string
  branch: string
  address: string
  contact: string
  phone: string
  email: string
  note: string
  clean_every_months?: number | null
  created_at: string
  updated_at: string
}

const fromRow = (r: CustomerRow): CustomerRec => ({
  id: r.id, ownerId: r.owner_id, code: r.code, name: r.name, taxId: r.tax_id, branch: r.branch, address: r.address,
  contact: r.contact, phone: r.phone, email: r.email, note: r.note, cleanEveryMonths: r.clean_every_months ?? null, createdAt: r.created_at, updatedAt: r.updated_at,
})

export async function listCustomers(): Promise<CustomerRec[]> {
  const { data, error } = await db().from('customers').select('*').order('name').limit(5000)
  if (error) throw missing(error) ? new Error(NEED_ROLES_SQL) : error
  return (data as CustomerRow[]).map(fromRow)
}

export type CustomerInput = Omit<CustomerRec, 'id' | 'createdAt' | 'updatedAt' | 'ownerId' | 'cleanEveryMonths'> & { ownerId?: string | null }

/** Insert (id null) or update a customer; returns the saved record. */
export async function saveCustomer(c: CustomerInput, id: string | null): Promise<CustomerRec> {
  const row = {
    code: c.code.trim(), name: c.name.trim(), tax_id: c.taxId.trim(), branch: c.branch.trim(), address: c.address.trim(),
    contact: c.contact.trim(), phone: c.phone.trim(), email: c.email.trim(), note: c.note.trim(),
    ...(c.ownerId !== undefined ? { owner_id: c.ownerId } : {}),
    updated_at: new Date().toISOString(),
  }
  const res = id
    ? await db().from('customers').update(row).eq('id', id).select('*').maybeSingle()
    : await db().from('customers').insert(row).select('*').single()
  if (res.error) throw missing(res.error) ? new Error(NEED_ROLES_SQL) : res.error
  if (!res.data) throw new Error('ไม่พบลูกค้ารายนี้ (อาจถูกลบไปแล้ว)')
  return fromRow(res.data as CustomerRow)
}

export async function deleteCustomer(id: string) {
  const { error } = await db().from('customers').delete().eq('id', id)
  if (error) throw error
}
