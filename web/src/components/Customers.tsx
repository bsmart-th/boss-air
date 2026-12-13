import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, FilePlus2, Loader2, Plus, RefreshCw, Search, Sparkles, Trash2, UserPlus, Users, Wrench, X } from 'lucide-react'
import { deleteCustomer, listCustomers, saveCustomer, type CustomerInput, type SavedQuote } from '../db'
import { DOC_KINDS, STATUS, money, shownStatus, thaiDate } from '../quote'
import type { Customer, CustomerRec } from '../types'
import { AIR_TYPES, JOB_KINDS, JOB_STATUS, cleaningDue, dayKey, deleteUnit, itemsText, saveUnit, setCleanInterval, unitLabel, whenText, type Job, type JobInput, type Unit } from '../jobs'
import type { JobsData } from './Jobs'

/* ── data ── */

export function useCustomers(enabled: boolean) {
  const [list, setList] = useState<CustomerRec[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    if (!enabled) return
    setLoading(true)
    listCustomers()
      .then((cs) => { setList(cs); setError(null) })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [enabled])
  useEffect(() => { reload() }, [reload])
  return { list, loading, error, reload }
}
export type CustomersState = ReturnType<typeof useCustomers>

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '')
/** Search by name, code, phone, tax id or contact person. */
export const matchCustomer = (c: CustomerRec, q: string) => {
  const n = norm(q)
  return !n || norm(`${c.name} ${c.code} ${c.phone} ${c.taxId} ${c.contact} ${c.email}`).includes(n)
}
/** A customer already in the list with this exact name (used to link instead of adding twice). */
export const sameName = (cs: CustomerRec[], name: string) => cs.find((c) => norm(c.name) === norm(name))

const FIELDS: (keyof Customer)[] = ['code', 'name', 'taxId', 'branch', 'address', 'contact', 'phone', 'email']
export const customerOf = (c: CustomerRec): Customer => Object.fromEntries(FIELDS.map((k) => [k, c[k]])) as unknown as Customer
export const differs = (a: Customer, b: Customer) => FIELDS.some((k) => (a[k] ?? '').trim() !== (b[k] ?? '').trim())

/* ── picker in the document editor ── */

export function CustomerPicker({ customers, onPick, onNew }: {
  customers: CustomerRec[]
  onPick: (c: CustomerRec) => void
  /** not found: start a new customer with this name (added to the list when the document is saved) */
  onNew: (name: string) => void
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const hits = useMemo(() => {
    const xs = q.trim() ? customers.filter((c) => matchCustomer(c, q)) : [...customers].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return xs.slice(0, 8)
  }, [customers, q])
  const options = q.trim() ? hits.length + 1 : hits.length
  const choose = (i: number) => {
    if (i < hits.length) onPick(hits[i])
    else if (q.trim()) onNew(q.trim())
    setQ('')
    setOpen(false)
  }

  return (
    <div className="relative">
      <Search size={15} className="absolute left-3 top-3 text-slate-400" />
      <input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, options - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)) }
          else if (e.key === 'Enter' && options) { e.preventDefault(); choose(hi) }
          else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) }
        }}
        placeholder="ค้นหาลูกค้า — ชื่อ เบอร์โทร หรือเลขผู้เสียภาษี" aria-label="ค้นหาลูกค้าในรายชื่อ"
        className="w-full rounded-xl border border-navy-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
      {open && options > 0 && (
        <ul role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl bg-white py-1 shadow-xl ring-1 ring-slate-200">
          {!q.trim() && <li className="px-3 pb-1 pt-1.5 text-[11px] font-semibold text-slate-400">ลูกค้าล่าสุด</li>}
          {hits.map((c, i) => (
            <li key={c.id} role="option" aria-selected={hi === i} onMouseDown={(e) => { e.preventDefault(); choose(i) }} onMouseEnter={() => setHi(i)}
              className={`cursor-pointer px-3 py-2 ${hi === i ? 'bg-navy-50' : ''}`}>
              <div className="text-sm font-semibold text-slate-800">{c.name}{c.code && <span className="ml-1.5 text-xs font-normal text-slate-400">{c.code}</span>}</div>
              <div className="truncate text-xs text-slate-500">{[c.phone, c.taxId && `เลขผู้เสียภาษี ${c.taxId}`, c.address].filter(Boolean).join(' · ') || '—'}</div>
            </li>
          ))}
          {q.trim() && (
            <li role="option" aria-selected={hi === hits.length} onMouseDown={(e) => { e.preventDefault(); choose(hits.length) }} onMouseEnter={() => setHi(hits.length)}
              className={`flex cursor-pointer items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-sm font-semibold text-navy-700 ${hi === hits.length ? 'bg-navy-50' : ''}`}>
              <UserPlus size={15} /> เพิ่มลูกค้าใหม่ “{q.trim()}”
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

/* ── customers page ── */

const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100'
const blank: CustomerInput = { code: '', name: '', taxId: '', branch: '', address: '', contact: '', phone: '', email: '', note: '' }

export function CustomersPage({ cs, saved, isAdmin, owners, onOpenDoc, onNewQuote, jd, onNewJob, onOpenJob }: {
  cs: CustomersState
  saved: SavedQuote[]
  isAdmin: boolean
  /** user id → name, for admins (who looks after each customer) */
  owners: Record<string, string>
  onOpenDoc: (q: SavedQuote) => void
  onNewQuote: (c: CustomerRec) => void
  /** service jobs and air-cons (history, cleaning reminder) */
  jd: JobsData
  onNewJob: (p: JobInput) => void
  onOpenJob: (j: Job) => void
}) {
  const [q, setQ] = useState('')
  const [owner, setOwner] = useState('')
  const [edit, setEdit] = useState<CustomerRec | 'new' | null>(null)
  const docsOf = useMemo(() => {
    const m = new Map<string, SavedQuote[]>()
    for (const s of saved) if (s.doc.customerId) m.set(s.doc.customerId, [...(m.get(s.doc.customerId) ?? []), s])
    return m
  }, [saved])
  const rows = cs.list.filter((c) => matchCustomer(c, q) && (!owner || (c.ownerId ?? '') === owner))
  const stats = (id: string) => {
    const ds = docsOf.get(id) ?? []
    const receipts = ds.filter((d) => d.doc.kind === 'receipt')
    return {
      quotes: ds.filter((d) => d.doc.kind === 'quotation').length,
      bought: receipts.reduce((a, d) => a + d.total, 0),
      last: ds.reduce((a, d) => (d.doc.date > a ? d.doc.date : a), ''),
    }
  }
  const ownerIds = [...new Set(cs.list.map((c) => c.ownerId ?? ''))]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-navy-900">ลูกค้า</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {isAdmin ? 'ลูกค้าของทุกคนในบริษัท' : 'ลูกค้าที่คุณดูแล'} · ลูกค้าใหม่จากใบเสนอราคาจะเข้ารายชื่อให้เองเมื่อกดสร้าง
          </p>
        </div>
        <button onClick={cs.reload} title="โหลดใหม่" aria-label="โหลดใหม่" className="rounded-xl p-2.5 text-slate-500 ring-1 ring-slate-200 hover:bg-white"><RefreshCw size={16} /></button>
        <button onClick={() => setEdit('new')} className="flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900">
          <UserPlus size={16} /> เพิ่มลูกค้า
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">{rows.length} ราย</span>
        {isAdmin && ownerIds.length > 1 && (
          <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="เซลส์ที่ดูแล" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="">ทุกเซลส์</option>
            {ownerIds.map((id) => <option key={id} value={id}>{owners[id] ?? (id ? 'ไม่ทราบชื่อ' : 'ไม่มีผู้ดูแล')}</option>)}
          </select>
        )}
        <div className="relative ml-auto w-full sm:w-80">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ เบอร์โทร เลขผู้เสียภาษี"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
        {cs.loading && !cs.list.length ? (
          <div className="flex justify-center py-16 text-slate-400"><Loader2 className="animate-spin" /></div>
        ) : cs.error ? (
          <div className="py-12 text-center text-sm text-rose-700">โหลดไม่สำเร็จ: {cs.error} <button onClick={cs.reload} className="ml-2 font-semibold underline">ลองใหม่</button></div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            <Users className="mx-auto mb-2 text-slate-300" />
            {cs.list.length ? 'ไม่พบลูกค้าที่ค้นหา' : 'ยังไม่มีลูกค้า — กด “เพิ่มลูกค้า” หรือสร้างใบเสนอราคาแล้วลูกค้าจะเข้ามาเอง'}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="hidden border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-500 md:table-header-group">
              <tr>
                <th className="px-4 py-2.5">ลูกค้า</th>
                <th className="px-4 py-2.5">ติดต่อ</th>
                <th className="px-4 py-2.5 text-right">ใบเสนอราคา</th>
                <th className="px-4 py-2.5 text-right">ยอดซื้อ (บาท)</th>
                <th className="px-4 py-2.5">ล่าสุด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((c) => {
                const st = stats(c.id)
                return (
                  <tr key={c.id} onClick={() => setEdit(c)} className="flex cursor-pointer flex-wrap items-center gap-x-3 px-4 py-3 hover:bg-slate-50/70 md:table-row md:px-0 md:py-0">
                    <td className="w-full min-w-0 md:w-auto md:px-4 md:py-3">
                      <div className="font-semibold text-navy-800">{c.name}{c.code && <span className="ml-1.5 text-xs font-normal text-slate-400">{c.code}</span>}</div>
                      <div className="truncate text-xs text-slate-500 md:max-w-[320px]">
                        {[c.taxId && `เลขผู้เสียภาษี ${c.taxId}`, isAdmin && (owners[c.ownerId ?? ''] ? `ดูแลโดย ${owners[c.ownerId ?? '']}` : 'ไม่มีผู้ดูแล')].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className="text-xs text-slate-600 md:px-4 md:py-3 md:text-sm">{[c.contact, c.phone].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="text-xs tabular text-slate-500 md:px-4 md:py-3 md:text-right md:text-sm">{st.quotes} ใบ</td>
                    <td className="font-semibold tabular md:px-4 md:py-3 md:text-right">{st.bought ? money(st.bought) : <span className="font-normal text-slate-300">—</span>}</td>
                    <td className="text-xs text-slate-500 md:px-4 md:py-3 md:text-sm">{st.last ? thaiDate(st.last) : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {edit && (
        <CustomerDrawer key={edit === 'new' ? 'new' : edit.id} c={edit === 'new' ? null : edit} docs={edit === 'new' ? [] : docsOf.get(edit.id) ?? []}
          isAdmin={isAdmin} owners={owners} onClose={() => setEdit(null)} onOpenDoc={onOpenDoc}
          jd={jd} onNewJob={(p) => onNewJob(p)} onOpenJob={onOpenJob} onIntervalSaved={cs.reload}
          onNewQuote={(c) => { setEdit(null); onNewQuote(c) }}
          onSaved={(c) => { cs.reload(); setEdit(c) }}
          onDeleted={() => { cs.reload(); setEdit(null) }} />
      )}
    </div>
  )
}

function CustomerDrawer({ c, docs, isAdmin, owners, onClose, onSaved, onDeleted, onOpenDoc, onNewQuote, jd, onNewJob, onOpenJob, onIntervalSaved }: {
  c: CustomerRec | null
  docs: SavedQuote[]
  isAdmin: boolean
  owners: Record<string, string>
  onClose: () => void
  onSaved: (c: CustomerRec) => void
  onDeleted: () => void
  onOpenDoc: (q: SavedQuote) => void
  onNewQuote: (c: CustomerRec) => void
  jd: JobsData
  onNewJob: (p: JobInput) => void
  onOpenJob: (j: Job) => void
  onIntervalSaved: () => void
}) {
  const [f, setF] = useState<CustomerInput>(c ? { ...c } : { ...blank })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const first = useRef<HTMLInputElement>(null)
  const set = (p: Partial<CustomerInput>) => { setF((x) => ({ ...x, ...p })); setDone(false) }
  const changed = !c || differs(customerOf(c), f as Customer) || (c.note ?? '') !== f.note || (isAdmin && (c.ownerId ?? null) !== (f.ownerId ?? null))

  useEffect(() => {
    if (!c) first.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [c, onClose])

  const save = async () => {
    if (!f.name.trim()) return setError('ใส่ชื่อลูกค้าก่อน')
    setBusy(true)
    setError(null)
    try {
      const rec = await saveCustomer(isAdmin || !c ? f : { ...f, ownerId: undefined }, c?.id ?? null)
      setDone(true)
      onSaved(rec)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!c || !window.confirm(`ลบลูกค้า “${c.name}” ออกจากรายชื่อ?\nเอกสารที่ออกไปแล้วยังอยู่ครบ (ชื่อและที่อยู่ในใบไม่เปลี่ยน)`)) return
    setBusy(true)
    try { await deleteCustomer(c.id); onDeleted() } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  const sorted = [...docs].sort((a, b) => (b.doc.date + b.created_at).localeCompare(a.doc.date + a.created_at))

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-navy-900/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-400">{c ? 'ลูกค้า' : 'เพิ่มลูกค้าใหม่'}</div>
            <h2 className="truncate text-xl font-bold text-navy-900">{f.name || 'ลูกค้าใหม่'}</h2>
          </div>
          {c && (
            <button onClick={() => onNewQuote(c)} className="flex items-center gap-1.5 rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900">
              <FilePlus2 size={15} /> ใบเสนอราคาใหม่
            </button>
          )}
          <button onClick={onClose} aria-label="ปิด" className="rounded-full p-2 text-slate-500 ring-1 ring-slate-200 hover:text-slate-900"><X size={18} /></button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <L label="ชื่อลูกค้า / บริษัท *" className="sm:col-span-2"><input ref={first} value={f.name} onChange={(e) => set({ name: e.target.value })} className={field} /></L>
            <L label="ที่อยู่" className="sm:col-span-2"><textarea value={f.address} onChange={(e) => set({ address: e.target.value })} rows={2} className={field} /></L>
            <L label="เลขประจำตัวผู้เสียภาษี"><input value={f.taxId} onChange={(e) => set({ taxId: e.target.value })} inputMode="numeric" className={field} /></L>
            <L label="สาขา"><input value={f.branch} onChange={(e) => set({ branch: e.target.value })} placeholder="สำนักงานใหญ่" className={field} /></L>
            <L label="ผู้ติดต่อ"><input value={f.contact} onChange={(e) => set({ contact: e.target.value })} className={field} /></L>
            <L label="โทรศัพท์"><input value={f.phone} onChange={(e) => set({ phone: e.target.value })} inputMode="tel" className={field} /></L>
            <L label="อีเมล / LINE"><input value={f.email} onChange={(e) => set({ email: e.target.value })} className={field} /></L>
            <L label="รหัสลูกค้า"><input value={f.code} onChange={(e) => set({ code: e.target.value })} placeholder="ไม่บังคับ" className={field} /></L>
            <L label="บันทึกภายใน (ไม่พิมพ์ลงเอกสาร)" className="sm:col-span-2">
              <textarea value={f.note} onChange={(e) => set({ note: e.target.value })} rows={2} placeholder="เช่น ชอบให้โทรก่อนเข้า, จอดรถด้านหลัง" className={field} />
            </L>
            {isAdmin && c && (
              <L label="เซลส์ที่ดูแล" className="sm:col-span-2">
                <select value={f.ownerId ?? ''} onChange={(e) => set({ ownerId: e.target.value || null })} className={field}>
                  <option value="">— ไม่มีผู้ดูแล —</option>
                  {Object.entries(owners).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                </select>
              </L>
            )}
          </div>
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}

          {c && <Service c={c} jd={jd} onNewJob={onNewJob} onOpenJob={onOpenJob} onIntervalSaved={onIntervalSaved} />}

          {c && (
            <section>
              <h3 className="mb-2 font-bold text-navy-900">เอกสาร <span className="text-sm font-normal text-slate-400">({docs.length})</span></h3>
              {sorted.length === 0 ? (
                <div className="rounded-xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">ยังไม่มีเอกสารของลูกค้ารายนี้</div>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                  {sorted.map((d) => {
                    const st = d.doc.kind === 'quotation' ? shownStatus(d.doc) : null
                    return (
                      <li key={d.id}>
                        <button onClick={() => onOpenDoc(d)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50">
                          <span className="w-24 shrink-0 text-xs text-slate-500">{thaiDate(d.doc.date)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="font-semibold text-navy-800">{d.quote_no}</span>
                            <span className="ml-1.5 text-xs text-slate-500">{DOC_KINDS[d.doc.kind].th}</span>
                            <span className="block truncate text-xs text-slate-400">{d.doc.lines.map((l) => l.model || l.title).filter(Boolean).join(', ')}</span>
                          </span>
                          {st && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS[st].cls}`}>{STATUS[st].th}</span>}
                          <span className="w-24 shrink-0 text-right font-semibold tabular">{money(d.total)}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          )}
        </div>

        <div className="flex gap-2 border-t border-slate-100 px-5 py-3">
          {c && (
            <button onClick={remove} disabled={busy} className="flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
              <Trash2 size={15} /> ลบ
            </button>
          )}
          <button onClick={save} disabled={busy || !changed}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-40">
            {busy ? <Loader2 size={16} className="animate-spin" /> : done && !changed ? <Check size={16} /> : <Plus size={16} />}
            {c ? (done && !changed ? 'บันทึกแล้ว' : 'บันทึกข้อมูลลูกค้า') : 'เพิ่มลูกค้า'}
          </button>
        </div>
      </div>
    </div>
  )
}

function L({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>
      {children}
    </label>
  )
}

/* ── the customer's air-cons, cleaning reminder and service history ── */

const INTERVALS = [0, 3, 4, 6, 12]

function Service({ c, jd, onNewJob, onOpenJob, onIntervalSaved }: {
  c: CustomerRec
  jd: JobsData
  onNewJob: (p: JobInput) => void
  onOpenJob: (j: Job) => void
  onIntervalSaved: () => void
}) {
  const units = jd.units.filter((u) => u.customer_id === c.id)
  const jobs = jd.jobs.filter((j) => j.customer_id === c.id).sort((a, b) => (b.done_at ?? b.scheduled_at ?? b.created_at).localeCompare(a.done_at ?? a.scheduled_at ?? a.created_at))
  const [months, setMonths] = useState<number>(c.cleanEveryMonths ?? 0)
  const [add, setAdd] = useState<{ title: string; category: string; btu: string; location: string; installed_on: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const due = cleaningDue([{ ...c, cleanEveryMonths: months || null }], jd.jobs, jd.units, 3650)[0]

  const saveMonths = async (m: number) => {
    setMonths(m)
    try { await setCleanInterval(c.id, m || null); onIntervalSaved() } catch (e) { setError((e as Error).message) }
  }
  const addUnit = async () => {
    if (!add) return
    try {
      await saveUnit({ customer_id: c.id, title: add.title || 'แอร์', category: add.category, btu: Number(add.btu.replace(/,/g, '')) || null, location: add.location, installed_on: add.installed_on || null }, null)
      setAdd(null)
      jd.reload()
    } catch (e) { setError((e as Error).message) }
  }
  const removeUnit = async (u: Unit) => {
    if (!window.confirm(`ลบ “${unitLabel(u)}” ออกจากเครื่องของลูกค้า?`)) return
    try { await deleteUnit(u.id); jd.reload() } catch (e) { setError((e as Error).message) }
  }

  if (jd.error) return <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">{jd.error}</div>
  return (
    <>
      <section>
        <div className="mb-2 flex items-center gap-2">
          <h3 className="mr-auto font-bold text-navy-900">เครื่องแอร์ของลูกค้า <span className="text-sm font-normal text-slate-400">({units.length})</span></h3>
          <button onClick={() => onNewJob({ customer_id: c.id, kind: 'clean' })} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-50">
            <Wrench size={13} /> เสนอราคาล้างแอร์
          </button>
        </div>
        {units.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {units.map((u) => {
              const last = jd.jobs.filter((j) => j.status === 'done' && j.done_at && j.items.some((i) => i.unitId === u.id)).map((j) => ({ k: j.kind, d: dayKey(j.done_at!) })).sort((a, b) => b.d.localeCompare(a.d))[0]
              return (
                <li key={u.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    {unitLabel(u)}
                    <span className="block text-xs text-slate-500">
                      {[u.installed_on && `ติดตั้ง ${thaiDate(u.installed_on)}`, !u.installed_on && u.purchased_on && `ซื้อ ${thaiDate(u.purchased_on)}`, last && `${JOB_KINDS[last.k]}ล่าสุด ${thaiDate(last.d)}`].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </span>
                  <button onClick={() => removeUnit(u)} aria-label="ลบเครื่อง" className="rounded p-1 text-slate-300 hover:text-rose-600"><Trash2 size={14} /></button>
                </li>
              )
            })}
          </ul>
        )}
        {add ? (
          <div className="mt-2 grid gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-2">
            <input value={add.title} onChange={(e) => setAdd({ ...add, title: e.target.value })} placeholder="ชื่อ/รุ่น เช่น CM-125 FIV" className={field} />
            <input value={add.location} onChange={(e) => setAdd({ ...add, location: e.target.value })} placeholder="ห้อง เช่น ห้องประชุมชั้น 2" className={field} />
            <select value={add.category} onChange={(e) => setAdd({ ...add, category: e.target.value })} className={field}>
              <option value="">ประเภทแอร์</option>
              {Object.entries(AIR_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input value={add.btu} onChange={(e) => setAdd({ ...add, btu: e.target.value })} inputMode="numeric" placeholder="BTU เช่น 12000" className={field} />
            <label className="text-xs text-slate-500 sm:col-span-2">วันที่ติดตั้ง (ถ้ารู้)<input type="date" value={add.installed_on} onChange={(e) => setAdd({ ...add, installed_on: e.target.value })} className={`${field} mt-1`} /></label>
            <div className="flex gap-2 sm:col-span-2">
              <button onClick={addUnit} className="rounded-lg bg-navy-800 px-3 py-1.5 text-sm font-semibold text-white">เพิ่มเครื่อง</button>
              <button onClick={() => setAdd(null)} className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200">ยกเลิก</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setAdd({ title: '', category: 'wall', btu: '', location: '', installed_on: '' })} className="mt-1.5 flex items-center gap-1 text-sm font-semibold text-navy-700 hover:underline">
            <Plus size={14} /> เพิ่มเครื่อง {units.length === 0 && <span className="font-normal text-slate-400">(แอร์ที่ซื้อผ่านใบเสร็จจะเข้ามาเอง)</span>}
          </button>
        )}
      </section>

      <section className="flex flex-wrap items-center gap-2 rounded-xl bg-sky-50 px-3 py-2.5 text-sm text-sky-900 ring-1 ring-sky-200">
        <Sparkles size={15} />
        <span>เตือนล้างแอร์ทุก</span>
        <select value={months} onChange={(e) => saveMonths(Number(e.target.value))} aria-label="รอบล้างแอร์" className="rounded-lg border border-sky-300 bg-white px-2 py-1 text-sm">
          {INTERVALS.map((m) => <option key={m} value={m}>{m ? `${m} เดือน` : 'ไม่เตือน'}</option>)}
        </select>
        {months > 0 && <span className="text-xs">{due ? `ครบรอบถัดไป ${thaiDate(due.due)}` : 'เริ่มนับเมื่อมีวันติดตั้งหรือล้างครั้งแรก'}</span>}
      </section>
      {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}

      <section>
        <h3 className="mb-2 font-bold text-navy-900">ประวัติบริการ <span className="text-sm font-normal text-slate-400">({jobs.length})</span></h3>
        {jobs.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-slate-200 p-5 text-center text-sm text-slate-500">ยังไม่มีงานติดตั้ง/ล้าง/ซ่อม</div>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
            {jobs.map((j) => (
              <li key={j.id}>
                <button onClick={() => onOpenJob(j)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50">
                  <span className="w-28 shrink-0 text-xs text-slate-500">{j.done_at ? thaiDate(dayKey(j.done_at)) : whenText(j.scheduled_at)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-navy-800">{JOB_KINDS[j.kind]}</span>
                    <span className="block truncate text-xs text-slate-400">{[itemsText(j.items), j.partner_id && jd.partnerName(j.partner_id)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${JOB_STATUS[j.status].cls}`}>{JOB_STATUS[j.status].th}</span>
                  <span className="w-20 shrink-0 text-right font-semibold tabular">{money(j.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
