import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  AlertTriangle, CalendarClock, Check, CheckCircle2, ClipboardList, Loader2, LogOut, MapPin, Phone, Plus, RefreshCw,
  Search, Sparkles, Trash2, Undo2, Wallet, Wrench, X,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { StarLogo } from './ui'
import { CustomerPicker } from './Customers'
import { money, thaiDate } from '../quote'
import type { CustomerRec } from '../types'
import {
  AIR_TYPES, JOB_KINDS, JOB_STATUS, PAY_METHODS, cleaningDue, customerSnapshot, dayKey, deleteJob, deleteRate, fromLocalInput, itemsText,
  listJobs, listPartners, listRates, listUnits, partnerAction, payout, saveJob, saveRate, saveUnit, suggestPrice, toLocalInput,
  todayKey, unitLabel, whenText, type Job, type JobInput, type JobItem, type JobKind, type JobStatus, type Partner, type Rate, type Unit,
} from '../jobs'


const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100'
const Chip = ({ s, partner }: { s: JobStatus; partner?: boolean }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${JOB_STATUS[s].cls}`}>{partner ? JOB_STATUS[s].partner : JOB_STATUS[s].th}</span>

/* ── data ── */

export function useJobsData(enabled: boolean) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [partners, setPartners] = useState<Partner[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    if (!enabled) return
    setLoading(true)
    Promise.all([listJobs(), listUnits(), listPartners()])
      .then(([j, u, p]) => { setJobs(j); setUnits(u); setPartners(p); setError(null) })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [enabled])
  useEffect(() => { reload() }, [reload])
  const partnerName = useCallback((id: string | null) => (id ? partners.find((p) => p.user_id === id)?.name ?? 'ช่าง' : ''), [partners])
  return { jobs, units, partners, loading, error, reload, partnerName }
}
export type JobsData = ReturnType<typeof useJobsData>

/* ── jobs page (admins and sales) ── */

type Tab = 'todo' | 'upcoming' | 'done' | 'cancelled' | 'all'
const TABS: { id: Tab; th: string; has: (j: Job) => boolean }[] = [
  { id: 'todo', th: 'ต้องจัดการ', has: (j) => j.status === 'new' || j.status === 'reschedule' },
  { id: 'upcoming', th: 'นัดแล้ว / รอช่างรับ', has: (j) => j.status === 'assigned' || j.status === 'accepted' },
  { id: 'done', th: 'เสร็จแล้ว', has: (j) => j.status === 'done' },
  { id: 'cancelled', th: 'ยกเลิก', has: (j) => j.status === 'cancelled' },
  { id: 'all', th: 'ทั้งหมด', has: () => true },
]

export function JobsPage({ jd, customers, onEdit, onNew, saleName }: {
  jd: JobsData
  customers: CustomerRec[]
  onEdit: (j: Job) => void
  onNew: (preset?: JobInput) => void
  /** admins: who looks after each job */
  saleName?: (id: string | null) => string | null
}) {
  const [tab, setTab] = useState<Tab>('todo')
  const [q, setQ] = useState('')
  const shown = jd.jobs
    .filter(TABS.find((t) => t.id === tab)!.has)
    .filter((j) => `${j.customer_name} ${j.phone} ${j.address} ${jd.partnerName(j.partner_id)} ${itemsText(j.items)}`.toLowerCase().includes(q.trim().toLowerCase()))
  if (tab === 'done' || tab === 'cancelled' || tab === 'all') shown.reverse()
  const groups = new Map<string, Job[]>()
  for (const j of shown) {
    const k = j.scheduled_at ? dayKey(j.scheduled_at) : ''
    groups.set(k, [...(groups.get(k) ?? []), j])
  }
  const due = useMemo(() => cleaningDue(customers, jd.jobs, jd.units), [customers, jd.jobs, jd.units])
  const today = todayKey()

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-navy-900">งานบริการ</h1>
          <p className="mt-0.5 text-sm text-slate-500">มอบหมายช่าง นัดวัน และยืนยันเมื่อช่างขอเลื่อน · งานใหม่เกิดเองเมื่อยืนยันใบเสนอราคาที่มีรายการงานบริการ</p>
        </div>
        <button onClick={jd.reload} title="โหลดใหม่" aria-label="โหลดใหม่" className="rounded-xl p-2.5 text-slate-500 ring-1 ring-slate-200 hover:bg-white"><RefreshCw size={16} /></button>
      </div>

      {due.length > 0 && (
        <section className="rounded-2xl bg-sky-50 p-3 ring-1 ring-sky-200">
          <div className="mb-2 flex items-center gap-2 px-1 text-sm font-bold text-sky-900"><Sparkles size={16} /> ถึงรอบล้างแอร์ ({due.length}) — โทรนัดลูกค้า แล้วออกใบเสนอราคา</div>
          <ul className="space-y-1">
            {due.map(({ c, due: d, lastClean }) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white px-3 py-2 text-sm">
                <span className="font-semibold text-navy-900">{c.name}</span>
                {c.phone && <a href={`tel:${c.phone}`} className="text-xs text-navy-700 underline">{c.phone}</a>}
                <span className={`text-xs ${d < today ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>
                  ครบรอบ {thaiDate(d)}{lastClean ? ` · ล้างล่าสุด ${thaiDate(lastClean)}` : ''}
                </span>
                <button onClick={() => onNew({ customer_id: c.id, kind: 'clean' })} className="ml-auto rounded-lg bg-sky-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-800">เสนอราคาล้าง</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-slate-200">
          {TABS.map((t) => {
            const n = jd.jobs.filter(t.has).length
            return (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === t.id ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                {t.th}
                <span className={`rounded px-1 text-[11px] tabular ${tab === t.id ? 'bg-white/20' : t.id === 'todo' && n ? 'bg-star text-white' : 'bg-slate-100 text-slate-500'}`}>{n}</span>
              </button>
            )
          })}
        </div>
        <div className="relative ml-auto w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาลูกค้า ช่าง หรือรุ่น"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
        </div>
      </div>

      {jd.loading && !jd.jobs.length ? (
        <div className="flex justify-center py-16 text-slate-400"><Loader2 className="animate-spin" /></div>
      ) : jd.error ? (
        <div className="rounded-2xl bg-white py-12 text-center text-sm text-rose-700 ring-1 ring-slate-200">โหลดไม่สำเร็จ: {jd.error} <button onClick={jd.reload} className="ml-2 font-semibold underline">ลองใหม่</button></div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl bg-white py-16 text-center text-sm text-slate-500 ring-1 ring-slate-200">
          <ClipboardList className="mx-auto mb-2 text-slate-300" />
          {jd.jobs.length ? 'ไม่มีงานในหมวดนี้' : 'ยังไม่มีงาน — งานจะขึ้นที่นี่เมื่อยืนยันใบเสนอราคาที่มีรายการงานบริการ'}
        </div>
      ) : (
        <div className="space-y-4">
          {[...groups].map(([day, js]) => (
            <section key={day || 'none'}>
              <h2 className={`mb-1.5 px-1 text-sm font-bold ${day === today ? 'text-star' : day && day < today && tab !== 'done' ? 'text-rose-700' : 'text-slate-500'}`}>
                {day ? `${day === today ? 'วันนี้ · ' : ''}${new Date(day).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}` : 'ยังไม่ได้นัดวัน'}
              </h2>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
                {js.map((j) => (
                  <li key={j.id}>
                    <button onClick={() => onEdit(j)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-slate-50">
                      <span className="w-12 shrink-0 text-sm font-semibold tabular text-navy-900">
                        {j.scheduled_at ? new Date(j.scheduled_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </span>
                      <span className="rounded bg-navy-50 px-1.5 py-0.5 text-[11px] font-semibold text-navy-700">{JOB_KINDS[j.kind]}</span>
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold text-slate-800">{j.customer_name || 'ไม่ระบุลูกค้า'}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {[itemsText(j.items), j.partner_id ? `ช่าง ${jd.partnerName(j.partner_id)}` : 'ยังไม่มีช่าง', saleName?.(j.sale_id) && `โดย ${saleName(j.sale_id)}`].filter(Boolean).join(' · ')}
                        </span>
                        {j.status === 'reschedule' && j.request && (
                          <span className="mt-1 block rounded-lg bg-rose-50 px-2 py-1 text-xs text-rose-800">
                            ช่างขอเลื่อน: {j.request.reason}{j.request.options?.length ? ` · สะดวก ${j.request.options.map(whenText).join(' / ')}` : ''}
                          </span>
                        )}
                      </span>
                      <span className="font-semibold tabular">{money(j.price)}</span>
                      <Chip s={j.status} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

/* ── job editor (admins and sales) ── */

export function JobEditor({ job, preset, jd, customers, onCustomersChanged, isAdmin, me, onClose, onSaved, onReceipt, onOpenReceipt, link }: {
  job: Job | null
  preset?: JobInput
  jd: JobsData
  customers: CustomerRec[]
  onCustomersChanged: () => void
  isAdmin: boolean
  me: string
  onClose: () => void
  onSaved: () => void
  /** issue the receipt for this job's service charge */
  onReceipt?: (j: Job) => void
  onOpenReceipt?: (receiptId: string) => void
  /** the documents behind this job: the quotation it came from and / or its receipt */
  link?: { quote?: { id: string; no: string }; receiptId?: string }
}) {
  const start: JobInput = job ?? { kind: 'clean', status: 'new', items: [], price: 0, pay_method: 'transfer', note: '', ...preset }
  const [f, setF] = useState<JobInput>(start)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hint, setHint] = useState<number | null>(null)
  const [newUnit, setNewUnit] = useState<{ title: string; category: string; btu: string; location: string } | null>(null)
  const set = (p: JobInput) => setF((x) => ({ ...x, ...p }))
  const cust = customers.find((c) => c.id === f.customer_id)
  const units = jd.units.filter((u) => u.customer_id === f.customer_id)
  const items = f.items ?? []
  const status = (job?.status ?? 'new') as JobStatus
  const closed = status === 'done' || status === 'cancelled'

  // a new job for a customer: their air-cons are all ticked
  useEffect(() => {
    if (job || !f.customer_id || items.length) return
    const us = jd.units.filter((u) => u.customer_id === f.customer_id)
    if (us.length) set({ items: us.map(unitItem) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.customer_id])
  useEffect(() => {
    let live = true
    if (!f.items?.length) { setHint(null); return }
    suggestPrice(f.kind as JobKind, f.items).then((p) => live && setHint(p))
    return () => { live = false }
  }, [f.kind, f.items])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const toggleUnit = (u: Unit) =>
    set({ items: items.some((i) => i.unitId === u.id) ? items.filter((i) => i.unitId !== u.id) : [...items, unitItem(u)] })
  const addUnit = async () => {
    if (!newUnit || !f.customer_id) return
    try {
      const u = await saveUnit({ customer_id: f.customer_id, title: newUnit.title || 'แอร์', category: newUnit.category, btu: Number(newUnit.btu.replace(/,/g, '')) || null, location: newUnit.location }, null)
      jd.reload()
      set({ items: [...items, unitItem(u)] })
      setNewUnit(null)
    } catch (e) { setError((e as Error).message) }
  }

  const log = (action: string, note = '') => [...(job?.log ?? []), { at: new Date().toISOString(), by: me, action, note }]
  const save = async (extra: JobInput = {}, action = job ? 'edit' : 'create') => {
    if (!f.customer_id && !f.customer_name) return setError('เลือกลูกค้าก่อน')
    setBusy(true)
    setError(null)
    try {
      const next: JobInput = { ...f, ...extra }
      // technician + date set: waiting for the technician; a changed date/technician must be accepted again
      if (!extra.status && !closed) {
        const changed = !job || job.partner_id !== next.partner_id || job.scheduled_at !== next.scheduled_at
        if (next.partner_id && next.scheduled_at) { if (changed || status === 'new' || status === 'reschedule') next.status = 'assigned' }
        else next.status = 'new'
        if (next.status === 'assigned' && status === 'reschedule') next.request = null
      }
      const row: JobInput = {
        ...next,
        // a new job belongs to the sale who looks after the customer (so they see it too)
        ...(!job && cust?.ownerId ? { sale_id: cust.ownerId } : {}),
        ...(cust ? customerSnapshot(cust) : {}),
        log: log(action, extra.status === 'cancelled' ? 'ยกเลิก' : ''),
      }
      if (!isAdmin) { delete row.partner_fee; delete row.fee_manual }
      delete (row as Partial<Job>).id
      delete (row as Partial<Job>).created_at
      delete (row as Partial<Job>).updated_at
      await saveJob(row, job?.id ?? null)
      onSaved()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!job || !window.confirm('ลบงานนี้? (ถ้าแค่ไม่ทำแล้ว ใช้ “ยกเลิกงาน” จะเก็บประวัติไว้)')) return
    setBusy(true)
    try { await deleteJob(job.id); onSaved() } catch (e) { setError((e as Error).message); setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-navy-900/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-400">{job ? 'งานบริการ' : 'สร้างงานใหม่'}</div>
            <h2 className="truncate text-xl font-bold text-navy-900">{JOB_KINDS[f.kind as JobKind]}{cust ? ` · ${cust.name}` : f.customer_name ? ` · ${f.customer_name}` : ''}</h2>
            {job && <div className="mt-1"><Chip s={status} /></div>}
          </div>
          <button onClick={onClose} aria-label="ปิด" className="rounded-full p-2 text-slate-500 ring-1 ring-slate-200 hover:text-slate-900"><X size={18} /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {status === 'reschedule' && job?.request && (
            <div className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900 ring-1 ring-rose-200">
              <div className="font-bold">ช่างขอเลื่อนนัด</div>
              <div className="mt-0.5">เหตุผล: {job.request.reason}</div>
              {job.request.options?.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs">ช่างสะดวก (โทรถามลูกค้าก่อน แล้วกดเลือก):</span>
                  {job.request.options.map((o) => (
                    <button key={o} onClick={() => set({ scheduled_at: o })}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ${f.scheduled_at === o ? 'bg-rose-700 text-white ring-rose-700' : 'bg-white text-rose-800 ring-rose-300 hover:bg-rose-100'}`}>
                      {whenText(o)}
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-2 text-xs">หรือใส่วันอื่นที่ลูกค้าสะดวก / เปลี่ยนช่าง แล้วกด “บันทึก” — ช่างจะต้องกดรับงานอีกครั้ง</div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <L label="ประเภทงาน">
              <select value={f.kind} onChange={(e) => set({ kind: e.target.value as JobKind })} disabled={closed} className={field}>
                {Object.entries(JOB_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </L>
            <L label="วันเวลานัด">
              <input type="datetime-local" value={toLocalInput(f.scheduled_at ?? null)} onChange={(e) => set({ scheduled_at: fromLocalInput(e.target.value) })} disabled={closed} className={field} />
            </L>
          </div>

          {/* customer */}
          <section>
            <h3 className="mb-1.5 text-sm font-bold text-navy-900">ลูกค้า</h3>
            {cust ? (
              <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-800">{cust.name}</div>
                  <div className="text-xs text-slate-500">{[cust.address, cust.contact, cust.phone].filter(Boolean).join(' · ') || 'ยังไม่มีที่อยู่/เบอร์ — แก้ได้ในหน้าลูกค้า'}</div>
                </div>
                {!job && <button onClick={() => set({ customer_id: null, items: [] })} className="text-xs font-semibold text-navy-700 hover:underline">เปลี่ยน</button>}
              </div>
            ) : job ? (
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm ring-1 ring-slate-200">{f.customer_name || 'ไม่ระบุลูกค้า'} <span className="block text-xs text-slate-500">{f.address}</span></div>
            ) : (
              <>
                <CustomerPicker customers={customers} onPick={(c) => set({ customer_id: c.id, items: [] })}
                  onNew={() => setError('ลูกค้าใหม่: เพิ่มในหน้า “ลูกค้า” ก่อน (ใส่ที่อยู่และเบอร์ให้ช่าง) แล้วค่อยสร้างงาน')} />
                <button onClick={onCustomersChanged} className="mt-1 text-xs text-slate-500 hover:underline">โหลดรายชื่อลูกค้าใหม่</button>
              </>
            )}
          </section>

          {/* air-cons */}
          {(cust || items.length > 0) && (
            <section>
              <h3 className="mb-1.5 text-sm font-bold text-navy-900">เครื่องที่ต้องทำ <span className="font-normal text-slate-400">({items.reduce((a, i) => a + (i.qty || 1), 0)} เครื่อง)</span></h3>
              {cust && units.length > 0 && (
                <ul className="space-y-1">
                  {units.map((u) => (
                    <li key={u.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                        <input type="checkbox" checked={items.some((i) => i.unitId === u.id)} onChange={() => toggleUnit(u)} disabled={closed} className="h-4 w-4 accent-navy-800" />
                        <span className="flex-1">{unitLabel(u)}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              {items.filter((i) => !i.unitId || !units.some((u) => u.id === i.unitId)).map((i, n) => (
                <div key={n} className="px-2 py-1 text-sm text-slate-700">• {itemsText([i])}</div>
              ))}
              {cust && !closed && (newUnit ? (
                <div className="mt-2 grid gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2">
                  <input value={newUnit.title} onChange={(e) => setNewUnit({ ...newUnit, title: e.target.value })} placeholder="ชื่อ/รุ่น เช่น CM-125 FIV" className={field} />
                  <input value={newUnit.location} onChange={(e) => setNewUnit({ ...newUnit, location: e.target.value })} placeholder="ห้อง เช่น ห้องนอนชั้น 2" className={field} />
                  <select value={newUnit.category} onChange={(e) => setNewUnit({ ...newUnit, category: e.target.value })} className={field}>
                    <option value="">ประเภทแอร์</option>
                    {Object.entries(AIR_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <input value={newUnit.btu} onChange={(e) => setNewUnit({ ...newUnit, btu: e.target.value })} inputMode="numeric" placeholder="BTU เช่น 12000" className={field} />
                  <div className="flex gap-2 sm:col-span-2">
                    <button onClick={addUnit} className="rounded-lg bg-navy-800 px-3 py-1.5 text-sm font-semibold text-white">เพิ่มเครื่อง</button>
                    <button onClick={() => setNewUnit(null)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
                  </div>
                </div>
              ) : (
                <button onClick={() => setNewUnit({ title: '', category: 'wall', btu: '', location: '' })} className="mt-1 flex items-center gap-1 text-sm font-semibold text-navy-700 hover:underline">
                  <Plus size={14} /> เพิ่มเครื่องของลูกค้า
                </button>
              ))}
            </section>
          )}

          {/* technician + money */}
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="ช่าง (partner)" className="sm:col-span-2">
              <select value={f.partner_id ?? ''} onChange={(e) => set({ partner_id: e.target.value || null })} disabled={closed} className={field}>
                <option value="">— ยังไม่เลือกช่าง —</option>
                {jd.partners.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}{p.phone ? ` · ${p.phone}` : ''}</option>)}
              </select>
              {!jd.partners.length && <span className="mt-1 block text-xs text-amber-700">ยังไม่มีช่าง — ตั้งสมาชิกเป็น “ช่าง” ในหน้าสมาชิก</span>}
            </L>
            <L label="ค่าบริการที่ลูกค้าจ่าย (บาท รวม VAT)">
              <input inputMode="decimal" value={f.price ? String(f.price) : ''} onChange={(e) => set({ price: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} placeholder="0" className={field} />
              {hint != null && hint !== f.price && (
                <button onClick={() => set({ price: hint })} className="mt-1 text-xs font-semibold text-navy-700 hover:underline">ใช้ราคาปกติ {money(hint)}</button>
              )}
            </L>
            <L label="การชำระเงิน">
              <select value={f.pay_method} onChange={(e) => set({ pay_method: e.target.value as Job['pay_method'] })} className={field}>
                {Object.entries(PAY_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </L>
            {isAdmin && (
              <L label="ค่าแรงช่าง (บาท)" className="sm:col-span-2">
                <div className="flex items-center gap-2">
                  <input inputMode="decimal" value={f.fee_manual ? String(f.partner_fee ?? '') : ''} disabled={status === 'done' && !!job?.partner_paid_at}
                    onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); set(v ? { partner_fee: Number(v), fee_manual: true } : { partner_fee: null, fee_manual: false }) }}
                    placeholder={job?.partner_fee != null && !job.fee_manual ? `${money(job.partner_fee)} (จากตารางค่าแรง)` : 'คิดจากตารางค่าแรง'} className={field} />
                  {f.fee_manual && <button onClick={() => set({ partner_fee: null, fee_manual: false })} className="whitespace-nowrap text-xs font-semibold text-navy-700 hover:underline">ใช้ตาราง</button>}
                </div>
                <span className="mt-1 block text-[11px] text-slate-400">เว้นว่าง = คิดจากหน้า “ช่าง & ค่าแรง” ตามประเภทงาน ประเภทแอร์ และ BTU · เห็นเฉพาะแอดมินและช่างคนนั้น</span>
              </L>
            )}
            <L label="หมายเหตุถึงช่าง" className="sm:col-span-2">
              <textarea value={f.note ?? ''} onChange={(e) => set({ note: e.target.value })} rows={2} placeholder="เช่น ลูกค้าให้โทรก่อนเข้า 30 นาที, ที่จอดรถด้านหลัง" className={field} />
            </L>
          </div>

          {job?.status === 'done' && (
            <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 ring-1 ring-emerald-200">
              <div className="font-bold">เสร็จแล้ว {job.done_at && thaiDate(dayKey(job.done_at))}</div>
              {job.done_note && <div className="mt-0.5">{job.done_note}</div>}
              {job.pay_method === 'onsite' && <div className="mt-0.5 text-xs">ช่างเก็บเงินหน้างาน {money(job.collected)} บาท · {job.remitted ? 'ส่งเข้าบริษัทแล้ว' : 'ยังไม่ส่งเข้าบริษัท'}</div>}
              {isAdmin && <div className="mt-0.5 text-xs">ค่าแรงช่าง {job.partner_fee == null ? 'ยังไม่มีในตาราง' : `${money(job.partner_fee)} บาท`} · {job.partner_paid_at ? 'จ่ายแล้ว' : 'ยังไม่จ่าย'}</div>}
            </div>
          )}

          {job && status !== 'cancelled' && (link?.receiptId || link?.quote || (onReceipt && job.price > 0)) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-600 ring-1 ring-slate-200">
              <span className="min-w-[10rem] flex-1">
                {link?.quote && <>จากใบเสนอราคา <b className="text-navy-900">{link.quote.no}</b> · </>}
                {link?.receiptId ? 'ออกใบเสร็จแล้ว' : link?.quote ? 'ยังไม่ได้ออกใบเสร็จ' : `ยังไม่ได้ออกใบเสร็จค่าบริการ ${money(job.price)} บาท`}
              </span>
              {link?.quote && <button onClick={() => onOpenReceipt?.(link.quote!.id)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-white">เปิดใบเสนอราคา</button>}
              {link?.receiptId
                ? <button onClick={() => onOpenReceipt?.(link.receiptId!)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-white">เปิดใบเสร็จ</button>
                : onReceipt && <button onClick={() => onReceipt(job)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700">ออกใบเสร็จ</button>}
            </div>
          )}

          {job && job.log.length > 0 && (
            <section>
              <h3 className="mb-1.5 text-sm font-bold text-navy-900">ประวัติ</h3>
              <ol className="space-y-1 text-xs text-slate-600">
                {[...job.log].reverse().map((l, i) => (
                  <li key={i}><span className="text-slate-400">{new Date(l.at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}</span> · {LOG_TH[l.action] ?? l.action}{l.note ? ` — ${l.note}` : ''}</li>
                ))}
              </ol>
            </section>
          )}
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 px-5 py-3">
          {job && !closed && (
            <button onClick={() => window.confirm('ยกเลิกงานนี้?') && save({ status: 'cancelled' }, 'cancel')} disabled={busy}
              className="rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">ยกเลิกงาน</button>
          )}
          {job && (closed || status === 'new') && (
            <button onClick={remove} disabled={busy} title="ลบ" aria-label="ลบ" className="rounded-xl px-3 py-2.5 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50"><Trash2 size={16} /></button>
          )}
          {!closed && (
            <button onClick={() => window.confirm('บันทึกว่างานนี้ทำเสร็จแล้ว? (ใช้กับงานที่ทำไปแล้ว หรือช่างลืมกดปิดงาน)') && save({ status: 'done' }, 'done')} disabled={busy}
              className="rounded-xl px-3 py-2.5 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-50">เสร็จแล้ว</button>
          )}
          <button onClick={() => save()} disabled={busy}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-40">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            {job ? 'บันทึก' : f.partner_id && f.scheduled_at ? 'สร้างงานและส่งให้ช่าง' : 'สร้างงาน'}
          </button>
        </div>
      </div>
    </div>
  )
}

const LOG_TH: Record<string, string> = {
  create: 'สร้างงาน', edit: 'แก้ไข/นัดวัน', cancel: 'ยกเลิก', done: 'บันทึกว่าเสร็จ',
  accept: 'ช่างรับงาน', reschedule: 'ช่างขอเลื่อน', paid: 'จ่ายค่าแรงช่างแล้ว',
}

const unitItem = (u: Unit): JobItem => ({ unitId: u.id, title: [u.title || 'แอร์', u.location && `(${u.location})`].filter(Boolean).join(' '), category: u.category, btu: u.btu, qty: 1 })

function L({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>
      {children}
    </label>
  )
}

/* ── technician's page ── */

export function MyJobsPage({ me }: { me: string }) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [act, setAct] = useState<{ j: Job; t: 'reschedule' | 'done' } | null>(null)
  const reload = useCallback(() => {
    setLoading(true)
    listJobs()
      .then((js) => { setJobs(js.filter((j) => j.partner_id === me).sort((a, b) => (a.scheduled_at ?? '').localeCompare(b.scheduled_at ?? ''))); setError(null) })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [me])
  useEffect(() => { reload() }, [reload])
  const accept = async (j: Job) => {
    try { await partnerAction(j.id, 'accept'); reload() } catch (e) { window.alert((e as Error).message) }
  }
  const pay = payout(jobs)
  const sections: { th: string; js: Job[] }[] = [
    { th: 'งานใหม่ — รอคุณกดรับ', js: jobs.filter((j) => j.status === 'assigned') },
    { th: 'งานที่รับแล้ว', js: jobs.filter((j) => j.status === 'accepted') },
    { th: 'ขอเลื่อนแล้ว — รอบริษัทยืนยันวันใหม่', js: jobs.filter((j) => j.status === 'reschedule') },
    { th: 'เสร็จแล้ว (30 วันล่าสุด)', js: jobs.filter((j) => j.status === 'done' && j.done_at && Date.now() - +new Date(j.done_at) < 30 * 864e5).reverse() },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-navy-900">งานของฉัน</h1>
          <p className="mt-0.5 text-sm text-slate-500">รับงาน ขอเลื่อนนัด และปิดงาน · เปลี่ยนวันนัดเองไม่ได้ ต้องให้บริษัทยืนยันกับลูกค้า</p>
        </div>
        <button onClick={reload} title="โหลดใหม่" aria-label="โหลดใหม่" className="rounded-xl p-2.5 text-slate-500 ring-1 ring-slate-200 hover:bg-white"><RefreshCw size={16} /></button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <div className="text-sm font-semibold text-slate-500">ค่าแรงที่ยังไม่ได้รับ</div>
          <div className="mt-1 text-2xl font-bold tabular text-navy-900">{money(pay.fees)}</div>
          <div className="text-xs text-slate-500">{pay.unpaid.length} งาน{pay.missingFee ? ` · ${pay.missingFee} งานรอบริษัทกำหนดค่าแรง` : ''}</div>
        </div>
        <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
          <div className="text-sm font-semibold text-slate-500">เงินที่เก็บจากลูกค้า รอส่งบริษัท</div>
          <div className="mt-1 text-2xl font-bold tabular text-navy-900">{money(pay.held)}</div>
        </div>
        <div className={`rounded-2xl p-4 ring-1 ${pay.net < 0 ? 'bg-rose-50 ring-rose-200' : 'bg-emerald-50 ring-emerald-200'}`}>
          <div className={`text-sm font-semibold ${pay.net < 0 ? 'text-rose-800' : 'text-emerald-800'}`}>{pay.net < 0 ? 'ยอดสุทธิที่ต้องส่งบริษัท' : 'ยอดสุทธิที่จะได้รับ'}</div>
          <div className={`mt-1 text-2xl font-bold tabular ${pay.net < 0 ? 'text-rose-900' : 'text-emerald-900'}`}>{money(Math.abs(pay.net))}</div>
          <div className="text-xs text-slate-600">ค่าแรง − เงินที่เก็บจากลูกค้า (หักกลบตอนจ่าย)</div>
        </div>
      </div>

      {loading && !jobs.length ? (
        <div className="flex justify-center py-16 text-slate-400"><Loader2 className="animate-spin" /></div>
      ) : error ? (
        <div className="rounded-2xl bg-white py-12 text-center text-sm text-rose-700 ring-1 ring-slate-200">โหลดไม่สำเร็จ: {error}</div>
      ) : (
        sections.map((s) => (
          <section key={s.th}>
            <h2 className="mb-2 font-bold text-navy-900">{s.th} <span className="text-sm font-normal text-slate-400">({s.js.length})</span></h2>
            {s.js.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-400">ไม่มี</div>
            ) : (
              <ul className="space-y-2">
                {s.js.map((j) => (
                  <li key={j.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <CalendarClock size={16} className="text-navy-700" />
                      <span className="font-bold text-navy-900">{whenText(j.scheduled_at)}</span>
                      <span className="rounded bg-navy-50 px-1.5 py-0.5 text-[11px] font-semibold text-navy-700">{JOB_KINDS[j.kind]}</span>
                      <span className="ml-auto"><Chip s={j.status} partner /></span>
                    </div>
                    <div className="mt-2 font-semibold text-slate-800">{j.customer_name}</div>
                    {j.address && (
                      <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(j.address)}`} target="_blank" rel="noreferrer" className="mt-0.5 flex items-start gap-1 text-sm text-navy-700 underline">
                        <MapPin size={14} className="mt-0.5 shrink-0" /> {j.address}
                      </a>
                    )}
                    {j.phone && <a href={`tel:${j.phone}`} className="mt-0.5 flex items-center gap-1 text-sm text-navy-700 underline"><Phone size={14} /> {[j.contact, j.phone].filter(Boolean).join(' ')}</a>}
                    <div className="mt-2 text-sm text-slate-700">{itemsText(j.items) || '—'}</div>
                    {j.note && <div className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">{j.note}</div>}
                    <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-slate-500">
                      <span>ลูกค้าจ่าย <b className="text-slate-800">{money(j.price)}</b> · {j.pay_method === 'onsite' ? 'เก็บเงินหน้างาน' : 'โอนเข้าบริษัท'}</span>
                      <span>ค่าแรงของคุณ <b className="text-emerald-700">{j.partner_fee == null ? 'รอกำหนด' : money(j.partner_fee)}</b></span>
                      {j.status === 'done' && <span>{j.partner_paid_at ? 'ได้รับค่าแรงแล้ว' : 'ยังไม่ได้รับค่าแรง'}</span>}
                    </div>
                    {j.status === 'reschedule' && j.request && <div className="mt-2 text-xs text-rose-700">คุณขอเลื่อน: {j.request.reason}</div>}
                    {(j.status === 'assigned' || j.status === 'accepted') && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {j.status === 'assigned' && (
                          <button onClick={() => accept(j)} className="flex items-center gap-1.5 rounded-xl bg-navy-800 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-900"><Check size={15} /> รับงาน</button>
                        )}
                        {j.status === 'accepted' && (
                          <button onClick={() => setAct({ j, t: 'done' })} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"><CheckCircle2 size={15} /> ปิดงาน</button>
                        )}
                        <button onClick={() => setAct({ j, t: 'reschedule' })} className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
                          <Undo2 size={15} /> {j.status === 'assigned' ? 'ไม่สะดวก / ขอเลื่อน' : 'ขอเลื่อน / ทำไม่สำเร็จ'}
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))
      )}
      {act && <PartnerActionDialog job={act.j} type={act.t} onClose={() => setAct(null)} onDone={() => { setAct(null); reload() }} />}
    </div>
  )
}

function PartnerActionDialog({ job, type, onClose, onDone }: { job: Job; type: 'reschedule' | 'done'; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [opts, setOpts] = useState(['', '', ''])
  const [amount, setAmount] = useState(String(job.price || ''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    if (type === 'reschedule' && !reason.trim()) return setError('ใส่เหตุผลก่อน')
    setBusy(true)
    setError(null)
    try {
      if (type === 'reschedule') await partnerAction(job.id, 'reschedule', { reason: reason.trim(), options: opts.filter(Boolean).map((o) => fromLocalInput(o)!) })
      else await partnerAction(job.id, 'done', { reason: reason.trim(), amount: job.pay_method === 'onsite' ? Number(amount.replace(/,/g, '')) || 0 : null })
      onDone()
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-900/40 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <h2 className="text-lg font-bold text-navy-900">{type === 'done' ? 'ปิดงาน' : 'ขอเลื่อนนัด'}</h2>
        <p className="text-sm text-slate-500">{job.customer_name} · {whenText(job.scheduled_at)}</p>
        {type === 'reschedule' ? (
          <>
            <L label="เหตุผล *"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="เช่น ติดงานอื่น, ฝนตก, ลูกค้าไม่อยู่บ้าน, อะไหล่ไม่พร้อม" className={field} /></L>
            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-500">วันเวลาที่คุณสะดวก (ไม่บังคับ — บริษัทจะโทรถามลูกค้าแล้วยืนยัน)</span>
              <div className="space-y-1.5">
                {opts.map((o, i) => (
                  <input key={i} type="datetime-local" value={o} onChange={(e) => setOpts(opts.map((x, k) => (k === i ? e.target.value : x)))} className={field} />
                ))}
              </div>
            </div>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">ห้ามนัดวันใหม่กับลูกค้าเอง — รอบริษัทยืนยันแล้วงานจะกลับมาให้กดรับอีกครั้ง</p>
          </>
        ) : (
          <>
            {job.pay_method === 'onsite' && (
              <L label="เงินที่เก็บจากลูกค้า (บาท) — ต้องส่งเข้าบริษัท">
                <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={field} />
              </L>
            )}
            <L label="บันทึกงาน (ไม่บังคับ)"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="เช่น ล้างครบ 3 เครื่อง, เติมน้ำยา, แนะนำเปลี่ยนคาปาซิเตอร์" className={field} /></L>
          </>
        )}
        {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}
        <div className="flex gap-2">
          <button onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
          <button onClick={submit} disabled={busy} className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${type === 'done' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}>
            {busy && <Loader2 size={16} className="animate-spin" />} {type === 'done' ? 'ยืนยันปิดงาน' : 'ส่งคำขอเลื่อน'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** The whole app for a technician who doesn't sell (no catalog, no documents). */
export function PartnerApp() {
  const { session, member, signOut } = useAuth()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <StarLogo />
          <span className="ml-auto min-w-0 truncate text-sm text-slate-500"><Wrench size={14} className="mr-1 inline" />{member?.full_name || session?.user.email}</span>
          <button onClick={() => window.confirm('ออกจากระบบ?') && signOut()} aria-label="ออกจากระบบ" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><LogOut size={17} /></button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-6">
        <MyJobsPage me={session?.user.id ?? ''} />
      </main>
    </div>
  )
}

/* ── admin: rates and payouts ── */

export function PartnersPage({ jd, onEdit }: { jd: JobsData; onEdit: (j: Job) => void }) {
  const [rates, setRates] = useState<Rate[]>([])
  const [rateErr, setRateErr] = useState<string | null>(null)
  const [edit, setEdit] = useState<(Omit<Rate, 'id'> & { id?: string }) | null>(null)
  const loadRates = useCallback(() => { listRates().then((r) => { setRates(r); setRateErr(null) }).catch((e: Error) => setRateErr(e.message)) }, [])
  useEffect(() => { loadRates() }, [loadRates])
  const [busy, setBusy] = useState<string | null>(null)

  const saveR = async () => {
    if (!edit) return
    try {
      const { id, ...r } = edit
      await saveRate(r, id ?? null)
      setEdit(null)
      loadRates()
      jd.reload()
    } catch (e) { window.alert((e as Error).message) }
  }
  const settle = async (pid: string, js: Job[], held: Job[]) => {
    if (!window.confirm(`บันทึกว่าจ่ายค่าแรง ${jd.partnerName(pid)} แล้ว (${js.length} งาน)${held.length ? ` และหักกลบเงินที่ช่างเก็บไว้ ${held.length} งาน` : ''}?`)) return
    setBusy(pid)
    try {
      const at = new Date().toISOString()
      for (const j of js) await saveJob({ partner_paid_at: at, log: [...j.log, { at, by: '', action: 'paid', note: '' }] }, j.id)
      for (const j of held) await saveJob({ remitted: true }, j.id)
      jd.reload()
    } catch (e) { window.alert((e as Error).message) } finally { setBusy(null) }
  }
  const received = async (j: Job) => {
    try { await saveJob({ remitted: true }, j.id); jd.reload() } catch (e) { window.alert((e as Error).message) }
  }

  const byPartner = jd.partners.map((p) => {
    const mine = jd.jobs.filter((j) => j.partner_id === p.user_id)
    const pay = payout(mine)
    const held = mine.filter((j) => j.status === 'done' && j.pay_method === 'onsite' && !j.remitted)
    return { p, pay, held }
  })

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">ช่าง & ค่าแรง</h1>
        <p className="mt-0.5 text-sm text-slate-500">ตารางค่าแรง (หัวคิว) ใช้คำนวณค่าแรงของแต่ละงานให้อัตโนมัติ · ยอดค้างจ่ายแต่ละคน · เห็นเฉพาะแอดมิน</p>
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold text-navy-900">ยอดค้างจ่ายช่าง</h2>
          <button onClick={jd.reload} className="text-sm font-semibold text-navy-700 hover:underline">โหลดใหม่</button>
        </div>
        {jd.error && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{jd.error}</div>}
        {byPartner.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">ยังไม่มีช่าง — ตั้งสมาชิกเป็น “ช่าง” ในหน้าสมาชิก</div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {byPartner.map(({ p, pay, held }) => (
              <div key={p.user_id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                <div className="flex items-center gap-2">
                  <Wrench size={16} className="text-navy-700" />
                  <span className="font-bold text-navy-900">{p.name}</span>
                  {p.phone && <a href={`tel:${p.phone}`} className="text-xs text-navy-700 underline">{p.phone}</a>}
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-slate-50 p-2"><dt className="text-slate-500">ค่าแรงค้าง</dt><dd className="mt-0.5 text-base font-bold tabular">{money(pay.fees)}</dd><dd className="text-slate-400">{pay.unpaid.length} งาน</dd></div>
                  <div className="rounded-xl bg-slate-50 p-2"><dt className="text-slate-500">เงินที่ช่างถือ</dt><dd className="mt-0.5 text-base font-bold tabular">{money(pay.held)}</dd><dd className="text-slate-400">{held.length} งาน</dd></div>
                  <div className={`rounded-xl p-2 ${pay.net < 0 ? 'bg-rose-50' : 'bg-emerald-50'}`}><dt className="text-slate-500">{pay.net < 0 ? 'ช่างต้องส่งบริษัท' : 'บริษัทต้องจ่าย'}</dt><dd className="mt-0.5 text-base font-bold tabular">{money(Math.abs(pay.net))}</dd></div>
                </dl>
                {pay.missingFee > 0 && <p className="mt-2 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={13} /> {pay.missingFee} งานยังไม่มีค่าแรง (ไม่ตรงกับตาราง) — เปิดงานแล้วใส่ค่าแรงเอง</p>}
                {(pay.unpaid.length > 0 || held.length > 0) && (
                  <ul className="mt-3 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl text-xs ring-1 ring-slate-100">
                    {[...new Set([...pay.unpaid, ...held])].map((j) => (
                      <li key={j.id} className="flex items-center gap-2 px-2 py-1.5">
                        <button onClick={() => onEdit(j)} className="min-w-0 flex-1 truncate text-left hover:underline">
                          {j.done_at && thaiDate(dayKey(j.done_at))} · {JOB_KINDS[j.kind]} · {j.customer_name}
                        </button>
                        <span className="tabular">{j.partner_fee == null ? '—' : money(j.partner_fee)}</span>
                        {j.pay_method === 'onsite' && !j.remitted && (
                          <button onClick={() => received(j)} title="ช่างส่งเงินที่เก็บมาให้บริษัทแล้ว" className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200">รับเงิน {money(j.collected)}</button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {(pay.unpaid.length > 0 || held.length > 0) && (
                  <button onClick={() => settle(p.user_id, pay.unpaid, held)} disabled={busy === p.user_id}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900">
                    {busy === p.user_id ? <Loader2 size={15} className="animate-spin" /> : <Wallet size={15} />} บันทึกว่าจ่าย/หักกลบแล้ว
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="mr-auto font-bold text-navy-900">ตารางค่าแรงช่าง (หัวคิว)</h2>
          <button onClick={() => setEdit({ kind: 'clean', category: '', btu_min: 0, btu_max: null, fee: 0, price: null, note: '' })}
            className="flex items-center gap-1.5 rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900"><Plus size={15} /> เพิ่มอัตรา</button>
        </div>
        <p className="mb-2 text-xs text-slate-500">คิดต่อเครื่อง · ระบบเลือกแถวที่ตรงที่สุด (ประเภทแอร์ตรงก่อน “ทุกประเภท” แล้วช่วง BTU ที่แคบที่สุด) · งานที่ไม่ตรงกับแถวไหนจะไม่มีค่าแรง ต้องใส่เอง</p>
        {rateErr && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{rateErr}</div>}
        <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
          {rates.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">ยังไม่มีอัตรา — ถามช่างแล้วกด “เพิ่มอัตรา” เช่น ล้างแอร์ติดผนัง 9,000–12,000 BTU</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-500">
                <tr><th className="px-3 py-2">งาน</th><th className="px-3 py-2">ประเภทแอร์</th><th className="px-3 py-2">BTU</th><th className="px-3 py-2 text-right">ค่าแรงช่าง</th><th className="px-3 py-2 text-right">ราคาลูกค้า</th><th className="hidden px-3 py-2 text-right sm:table-cell">บริษัทได้</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rates.map((r) => (
                  <tr key={r.id} onClick={() => setEdit({ ...r })} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold">{JOB_KINDS[r.kind]}</td>
                    <td className="px-3 py-2">{r.category ? AIR_TYPES[r.category] ?? r.category : 'ทุกประเภท'}</td>
                    <td className="px-3 py-2 tabular">{r.btu_min.toLocaleString()}{r.btu_max == null ? '+' : `–${r.btu_max.toLocaleString()}`}</td>
                    <td className="px-3 py-2 text-right tabular">{money(r.fee)}</td>
                    <td className="px-3 py-2 text-right tabular">{r.price == null ? '—' : money(r.price)}</td>
                    <td className="hidden px-3 py-2 text-right tabular text-emerald-700 sm:table-cell">{r.price == null ? '—' : money(r.price - r.fee)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {edit && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-navy-900/40 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && setEdit(null)}>
          <div className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 sm:rounded-3xl">
            <h2 className="text-lg font-bold text-navy-900">{edit.id ? 'แก้อัตรา' : 'เพิ่มอัตรา'}</h2>
            <div className="grid grid-cols-2 gap-3">
              <L label="งาน">
                <select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as JobKind })} className={field}>
                  {Object.entries(JOB_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </L>
              <L label="ประเภทแอร์">
                <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })} className={field}>
                  <option value="">ทุกประเภท</option>
                  {Object.entries(AIR_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </L>
              <L label="BTU ตั้งแต่"><input inputMode="numeric" value={String(edit.btu_min)} onChange={(e) => setEdit({ ...edit, btu_min: Number(e.target.value.replace(/\D/g, '')) || 0 })} className={field} /></L>
              <L label="BTU ถึง (ว่าง = ไม่จำกัด)"><input inputMode="numeric" value={edit.btu_max == null ? '' : String(edit.btu_max)} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setEdit({ ...edit, btu_max: v ? Number(v) : null }) }} className={field} /></L>
              <L label="ค่าแรงช่าง / เครื่อง"><input inputMode="decimal" value={String(edit.fee || '')} onChange={(e) => setEdit({ ...edit, fee: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} className={field} /></L>
              <L label="ราคาลูกค้า / เครื่อง (ไม่บังคับ)"><input inputMode="decimal" value={edit.price == null ? '' : String(edit.price)} onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); setEdit({ ...edit, price: v ? Number(v) : null }) }} className={field} /></L>
              <L label="หมายเหตุ" className="col-span-2"><input value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} placeholder="เช่น รวมท่อ 4 เมตร" className={field} /></L>
            </div>
            <div className="flex gap-2">
              {edit.id && <button onClick={async () => { if (window.confirm('ลบอัตรานี้?')) { await deleteRate(edit.id!).catch((e) => window.alert(e.message)); setEdit(null); loadRates() } }} className="rounded-xl px-3 py-2.5 text-rose-700 ring-1 ring-rose-200" aria-label="ลบ"><Trash2 size={16} /></button>}
              <button onClick={() => setEdit(null)} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
              <button onClick={saveR} className="flex-1 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900">บันทึก</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/* ── dashboard block ── */

export function JobsSummary({ jd, customers, onGo, onNew }: { jd: JobsData; customers: CustomerRec[]; onGo: () => void; onNew: (p: JobInput) => void }) {
  const today = todayKey()
  const todays = jd.jobs.filter((j) => j.scheduled_at && dayKey(j.scheduled_at) === today && j.status !== 'cancelled')
  const asks = jd.jobs.filter((j) => j.status === 'reschedule')
  const waiting = jd.jobs.filter((j) => j.status === 'new')
  const due = cleaningDue(customers, jd.jobs, jd.units)
  if (jd.error) return null
  return (
    <section className="rounded-2xl bg-white ring-1 ring-slate-200">
      <h2 className="flex items-center justify-between border-b border-slate-100 px-4 py-3 font-bold text-navy-900">
        <span className="flex items-center gap-2"><Wrench size={16} /> งานบริการ</span>
        <button onClick={onGo} className="text-sm font-semibold text-navy-700 hover:underline">ไปหน้างาน</button>
      </h2>
      <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4">
        {[
          ['งานวันนี้', todays.length, ''],
          ['ช่างขอเลื่อน', asks.length, asks.length ? 'text-rose-700' : ''],
          ['รอนัด/รอเลือกช่าง', waiting.length, waiting.length ? 'text-amber-700' : ''],
          ['ถึงรอบล้าง', due.length, due.length ? 'text-sky-700' : ''],
        ].map(([t, n, c]) => (
          <button key={t as string} onClick={onGo} className="bg-white px-4 py-3 text-left hover:bg-slate-50">
            <div className="text-xs font-semibold text-slate-500">{t}</div>
            <div className={`text-2xl font-bold tabular ${c || 'text-navy-900'}`}>{n}</div>
          </button>
        ))}
      </div>
      {due.length > 0 && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {due.slice(0, 5).map(({ c, due: d }) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-2 text-sm">
              <Sparkles size={14} className="text-sky-600" />
              <span className="min-w-0 flex-1 truncate">{c.name} <span className="text-xs text-slate-500">ครบรอบล้าง {thaiDate(d)}</span></span>
              <button onClick={() => onNew({ customer_id: c.id, kind: 'clean' })} className="rounded-lg px-2 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-200 hover:bg-sky-50">เสนอราคาล้าง</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
