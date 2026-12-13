/* Service jobs (install / clean / repair), customers' air-conditioners and technician rates. */
import { supabase } from './supabase'
import type { CustomerRec } from './types'

const db = () => {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}
const NEED_SQL = 'ยังไม่ได้รัน SQL ไฟล์ 20261212000000_jobs.sql ใน Supabase'
const missing = (e: { code?: string }) => ['42P01', 'PGRST205', 'PGRST202', '42883', '42703', 'PGRST204'].includes(e.code ?? '')
const fail = (e: { code?: string; message?: string }) => (missing(e) ? new Error(NEED_SQL) : (e as Error))

/** Air-con types (same ids as the catalog categories; partners don't load the catalog). */
export const AIR_TYPES: Record<string, string> = {
  wall: 'ติดผนัง',
  'floor-ceiling': 'ตั้งพื้น / แขวนเพดาน',
  cassette: 'ฝังฝ้า 4 ทิศทาง',
  'one-way': 'ฝังฝ้า 1 ทิศทาง',
  concealed: 'ซ่อนฝ้า',
  'floor-standing': 'ตู้ตั้งพื้น',
  duct: 'ระบบท่อลม',
  package: 'แพ็คเกจ/ชิลเลอร์',
  solar: 'โซลาร์ไฮบริด',
  others: 'อื่นๆ',
}

export type JobKind = 'install' | 'clean' | 'repair' | 'check' | 'other'
export type JobStatus = 'new' | 'assigned' | 'accepted' | 'reschedule' | 'done' | 'cancelled'

export const JOB_KINDS: Record<JobKind, string> = {
  install: 'ติดตั้ง',
  clean: 'ล้างแอร์',
  repair: 'ซ่อม',
  check: 'ตรวจเช็ก/สำรวจหน้างาน',
  other: 'อื่นๆ',
}

/** Line title of a service charge on a quotation / receipt. */
export const svcTitle = (k: JobKind) =>
  ({ install: 'ค่าบริการติดตั้งแอร์', clean: 'ค่าบริการล้างแอร์', repair: 'ค่าบริการซ่อมแอร์', check: 'ค่าบริการตรวจเช็ก/สำรวจหน้างาน', other: 'ค่าบริการ' })[k]

export const JOB_STATUS: Record<JobStatus, { th: string; cls: string; partner: string }> = {
  new: { th: 'รอนัด', cls: 'bg-slate-100 text-slate-700', partner: 'รอนัด' },
  assigned: { th: 'รอช่างรับ', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200', partner: 'งานใหม่' },
  accepted: { th: 'นัดแล้ว', cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200', partner: 'รับงานแล้ว' },
  reschedule: { th: 'ช่างขอเลื่อน', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200', partner: 'รอยืนยันวันใหม่' },
  done: { th: 'เสร็จแล้ว', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200', partner: 'เสร็จแล้ว' },
  cancelled: { th: 'ยกเลิก', cls: 'bg-slate-100 text-slate-400 line-through', partner: 'ยกเลิก' },
}

export const PAY_METHODS = { transfer: 'ลูกค้าโอนเข้าบริษัท', onsite: 'ช่างเก็บเงินหน้างาน (ส่งเข้าบริษัท)' } as const

export interface JobItem {
  unitId?: string
  title: string
  category: string
  btu: number | null
  qty: number
}

export interface LogEntry {
  at: string
  by: string
  action: string
  note: string
  options?: string[]
}

export interface Job {
  id: string
  customer_id: string | null
  sale_id: string | null
  partner_id: string | null
  kind: JobKind
  status: JobStatus
  scheduled_at: string | null
  customer_name: string
  address: string
  contact: string
  phone: string
  items: JobItem[]
  price: number
  partner_fee: number | null
  fee_manual: boolean
  pay_method: 'transfer' | 'onsite'
  collected: number
  remitted: boolean
  partner_paid_at: string | null
  receipt_id: string | null
  request: { reason: string; options: string[]; at: string } | null
  log: LogEntry[]
  note: string
  done_note: string
  done_at: string | null
  created_at: string
  updated_at: string
}

export interface Unit {
  id: string
  customer_id: string
  title: string
  model: string
  category: string
  btu: number | null
  location: string
  serial: string
  receipt_id: string | null
  purchased_on: string | null
  installed_on: string | null
  note: string
  created_at: string
}

export interface Rate {
  id: string
  kind: JobKind
  category: string
  btu_min: number
  btu_max: number | null
  fee: number
  price: number | null
  note: string
}

export interface Partner { user_id: string; name: string; phone: string }

const num = (x: unknown) => (x == null ? null : Number(x))
const toJob = (r: Record<string, unknown>): Job => ({
  ...(r as unknown as Job),
  price: Number(r.price ?? 0),
  partner_fee: num(r.partner_fee),
  collected: Number(r.collected ?? 0),
  items: (r.items ?? []) as JobItem[],
  log: (r.log ?? []) as LogEntry[],
})

/* ── jobs ── */

export async function listJobs(): Promise<Job[]> {
  const { data, error } = await db().from('jobs').select('*').order('scheduled_at', { ascending: true, nullsFirst: true }).limit(3000)
  if (error) throw fail(error)
  return (data as Record<string, unknown>[]).map(toJob)
}

export type JobInput = Partial<Omit<Job, 'id' | 'created_at' | 'updated_at'>>

export async function saveJob(j: JobInput, id: string | null): Promise<Job> {
  const res = id
    ? await db().from('jobs').update(j).eq('id', id).select('*').single()
    : await db().from('jobs').insert(j).select('*').single()
  if (res.error) throw fail(res.error)
  return toJob(res.data as Record<string, unknown>)
}

export async function deleteJob(id: string) {
  const { error } = await db().from('jobs').delete().eq('id', id)
  if (error) throw fail(error)
}

/** Technician's actions on their own job: accept, ask to move it, close it. */
export async function partnerAction(id: string, action: 'accept' | 'reschedule' | 'done', p: { reason?: string; options?: string[]; amount?: number | null } = {}) {
  const { data, error } = await db().rpc('partner_job_action', {
    job_id: id, action, reason: p.reason ?? '', options: p.options ?? [], amount: p.amount ?? null,
  })
  if (error) throw fail(error)
  return toJob(data as Record<string, unknown>)
}

export async function listPartners(): Promise<Partner[]> {
  const { data, error } = await db().rpc('list_partners')
  if (error) throw fail(error)
  return (data ?? []) as Partner[]
}

export async function suggestPrice(kind: JobKind, items: JobItem[]): Promise<number | null> {
  const { data, error } = await db().rpc('job_suggest_price', { job_kind: kind, job_items: items })
  if (error) return null
  return num(data)
}

/** The technician's fee for these items — what the service costs the company. Admins only (null for anyone else). */
export async function suggestCost(kind: JobKind, items: JobItem[]): Promise<number | null> {
  const { data, error } = await db().rpc('job_cost', { job_kind: kind, job_items: items })
  if (error) return null
  return num(data)
}

/* ── units ── */

export async function listUnits(): Promise<Unit[]> {
  const { data, error } = await db().from('units').select('*').order('created_at').limit(5000)
  if (error) throw fail(error)
  return data as Unit[]
}

export type UnitInput = Partial<Omit<Unit, 'id' | 'created_at'>> & { customer_id: string }

export async function saveUnit(u: UnitInput, id: string | null): Promise<Unit> {
  const row = { ...u, updated_at: new Date().toISOString() }
  const res = id
    ? await db().from('units').update(row).eq('id', id).select('*').single()
    : await db().from('units').insert(row).select('*').single()
  if (res.error) throw fail(res.error)
  return res.data as Unit
}

export async function addUnits(us: UnitInput[]) {
  if (!us.length) return
  const { error } = await db().from('units').insert(us)
  if (error) throw fail(error)
}

export async function deleteUnit(id: string) {
  const { error } = await db().from('units').delete().eq('id', id)
  if (error) throw fail(error)
}

export async function setCleanInterval(customerId: string, months: number | null) {
  const { error } = await db().from('customers').update({ clean_every_months: months }).eq('id', customerId)
  if (error) throw fail(error)
}

/* ── rates ── */

export async function listRates(): Promise<Rate[]> {
  const { data, error } = await db().from('partner_rates').select('*').order('kind').order('category').order('btu_min')
  if (error) throw fail(error)
  return (data as Record<string, unknown>[]).map((r) => ({ ...(r as unknown as Rate), fee: Number(r.fee), price: num(r.price), btu_max: num(r.btu_max) }))
}

export async function saveRate(r: Omit<Rate, 'id'>, id: string | null) {
  const res = id ? await db().from('partner_rates').update(r).eq('id', id) : await db().from('partner_rates').insert(r)
  if (res.error) throw fail(res.error)
}

export async function deleteRate(id: string) {
  const { error } = await db().from('partner_rates').delete().eq('id', id)
  if (error) throw fail(error)
}

/* ── helpers ── */

const pad = (n: number) => String(n).padStart(2, '0')
/** ISO timestamp → value for <input type="datetime-local"> (local time) */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null)
export const whenText = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'ยังไม่นัด'
export const dayKey = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const todayKey = () => dayKey(new Date().toISOString())

export const itemsText = (items: JobItem[]) =>
  items.map((i) => `${i.title || 'แอร์'}${i.btu ? ` ${i.btu.toLocaleString()} BTU` : ''}${i.qty > 1 ? ` ×${i.qty}` : ''}`).join(', ')
export const unitCount = (items: JobItem[]) => items.reduce((a, i) => a + (i.qty || 1), 0)

/** A job's customer details, copied for the technician. */
export const customerSnapshot = (c: CustomerRec | undefined) => ({
  customer_name: c?.name ?? '', address: c?.address ?? '', contact: c?.contact ?? '', phone: c?.phone ?? '',
})

const addMonths = (iso: string, m: number) => {
  const d = new Date(iso)
  d.setMonth(d.getMonth() + m)
  return dayKey(d.toISOString())
}

/**
 * Cleaning reminders: customers with a cleaning interval whose next cleaning is due within `days`
 * (or overdue). Counted from the last finished cleaning, else from when their air-cons were installed/bought.
 * Customers that already have an open cleaning job are left out.
 */
export function cleaningDue(customers: CustomerRec[], jobs: Job[], units: Unit[], days = 14) {
  const limit = dayKey(new Date(Date.now() + days * 864e5).toISOString())
  return customers
    .filter((c) => c.cleanEveryMonths)
    .map((c) => {
      const cj = jobs.filter((j) => j.customer_id === c.id && j.kind === 'clean')
      if (cj.some((j) => !['done', 'cancelled'].includes(j.status))) return null
      const lastClean = cj.filter((j) => j.done_at).map((j) => dayKey(j.done_at!)).sort().pop()
      const since = lastClean ?? units.filter((u) => u.customer_id === c.id).map((u) => u.installed_on ?? u.purchased_on ?? '').filter(Boolean).sort().pop()
      if (!since) return null
      const due = addMonths(since, c.cleanEveryMonths!)
      return due <= limit ? { c, due, lastClean: lastClean ?? null } : null
    })
    .filter((x): x is { c: CustomerRec; due: string; lastClean: string | null } => !!x)
    .sort((a, b) => a.due.localeCompare(b.due))
}

/** What the technician gets: finished, not yet paid fees minus money they collected and still hold. */
export function payout(jobs: Job[]) {
  const unpaid = jobs.filter((j) => j.status === 'done' && !j.partner_paid_at)
  const fees = unpaid.reduce((a, j) => a + (j.partner_fee ?? 0), 0)
  const held = jobs.filter((j) => j.status === 'done' && j.pay_method === 'onsite' && !j.remitted).reduce((a, j) => a + j.collected, 0)
  return { unpaid, fees, held, net: fees - held, missingFee: unpaid.filter((j) => j.partner_fee == null).length }
}

export const unitLabel = (u: Unit): string =>
  [u.title || 'แอร์', u.btu ? `${u.btu.toLocaleString()} BTU` : '', AIR_TYPES[u.category], u.location && `(${u.location})`].filter(Boolean).join(' ')
