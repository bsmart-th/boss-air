import { useMemo, useState, type ReactNode } from 'react'
import { Ban, CheckCircle2, Copy, FilePlus2, Loader2, Pencil, ReceiptText, RefreshCw, Search, Trash2 } from 'lucide-react'
import type { SavedQuote } from '../db'
import { BILL_STATE, STATUS, addDays, billState, issuedFrom, money, shownStatus, thaiDate, type ShownStatus } from '../quote'

export type Filter = 'all' | ShownStatus

function PageHead({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="mr-auto">
        <h1 className="text-2xl font-bold text-navy-900">{title}</h1>
        <p className="mt-0.5 text-sm text-slate-500">{sub}</p>
      </div>
      {children}
    </div>
  )
}

function SearchBox({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเลขที่ หรือชื่อลูกค้า"
        className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
    </div>
  )
}

/** admins: name of the sale who made a document (null = the admin's own) */
type OwnerName = (s: SavedQuote) => string | null
const match = (s: SavedQuote, q: string, owner?: OwnerName) => `${s.quote_no} ${s.customer} ${s.doc.refNo} ${owner?.(s) ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())

function CustomerCell({ s, owner }: { s: SavedQuote; owner?: OwnerName }) {
  const by = owner?.(s)
  return (
    <>
      {s.customer || <span className="text-slate-400">ไม่ระบุลูกค้า</span>}
      {by && <span className="block truncate text-[11px] text-slate-400">โดย {by}</span>}
    </>
  )
}

/** A confirmed quotation billed or paid in part: how far it has got. */
function PartTag({ saved, id }: { saved: SavedQuote[]; id: string }) {
  const sum = (k: 'invoice' | 'receipt') => issuedFrom(saved, id, k).reduce((a, x) => a + x.total, 0)
  const paid = sum('receipt'), billed = sum('invoice')
  if (!paid && !billed) return null
  return <span className="ml-1 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{paid ? `รับแล้ว ${money(paid)}` : `วางบิลแล้ว ${money(billed)}`}</span>
}

function Badge({ s }: { s: ShownStatus }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[s].cls}`}>{STATUS[s].th}</span>
}

function IconBtn({ title, onClick, children, tone = 'hover:text-navy-700 hover:bg-navy-50' }: { title: string; onClick: () => void; children: ReactNode; tone?: string }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className={`rounded-lg p-1.5 text-slate-400 transition ${tone}`}>
      {children}
    </button>
  )
}

function Empty({ loading, error, text, onRetry }: { loading: boolean; error: string | null; text: string; onRetry: () => void }) {
  if (loading) return <div className="flex justify-center py-16 text-slate-400"><Loader2 className="animate-spin" /></div>
  if (error)
    return (
      <div className="py-12 text-center text-sm text-rose-700">
        โหลดไม่สำเร็จ: {error}
        <button onClick={onRetry} className="ml-2 font-semibold underline">ลองใหม่</button>
      </div>
    )
  return <div className="py-16 text-center text-sm text-slate-500">{text}</div>
}

/* ── Quotations ── */

export function QuotesPage({ saved, loading, error, reload, onNew, onOpen, onEdit, onCopy, onReceipt, onConfirm, onCancel, onDelete, initialFilter = 'all', cartCount = 0, onOpenCart, ownerName }: {
  saved: SavedQuote[]
  ownerName?: OwnerName
  loading: boolean
  error: string | null
  reload: () => void
  onNew: () => void
  onOpen: (q: SavedQuote) => void
  onEdit: (q: SavedQuote) => void
  onCopy: (q: SavedQuote) => void
  initialFilter?: Filter
  cartCount?: number
  onOpenCart?: () => void
  onReceipt: (q: SavedQuote) => void
  /** draft → confirmed: only a confirmed quotation can be billed */
  onConfirm: (q: SavedQuote) => void
  onCancel: (q: SavedQuote) => void
  onDelete: (q: SavedQuote) => void
}) {
  const [filter, setFilter] = useState<Filter>(initialFilter)
  const [q, setQ] = useState('')
  const rows = useMemo(
    () => saved.filter((s) => s.doc.kind === 'quotation').map((s) => ({ s, st: shownStatus(s.doc) })),
    [saved],
  )
  const count = (f: Filter) => (f === 'all' ? rows.length : rows.filter((r) => r.st === f).length)
  const shown = rows.filter((r) => (filter === 'all' || r.st === filter) && match(r.s, q, ownerName))
  const tabs: Filter[] = ['all', 'draft', 'confirmed', 'approved', 'cancelled', 'expired']

  return (
    <div className="space-y-4">
      <PageHead title="ใบเสนอราคา" sub="ใบที่บันทึกไว้ทั้งหมด · ใบร่างจะหมดอายุเองเมื่อพ้นวันยืนราคา">
        <button onClick={reload} title="โหลดใหม่" aria-label="โหลดใหม่" className="rounded-xl p-2.5 text-slate-500 ring-1 ring-slate-200 hover:bg-white"><RefreshCw size={16} /></button>
        <button onClick={onNew} className="flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900">
          <FilePlus2 size={16} /> สร้างใบเสนอราคา
        </button>
      </PageHead>

      {cartCount > 0 && onOpenCart && (
        <div className="flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <span className="flex-1">มีใบที่ยังไม่ได้สร้าง · {cartCount} รายการ</span>
          <button onClick={onOpenCart} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700">ทำต่อ</button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-slate-200">
          {tabs.map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${filter === f ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {f === 'all' ? 'ทั้งหมด' : STATUS[f].th}
              <span className={`rounded px-1 text-[11px] tabular ${filter === f ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{count(f)}</span>
            </button>
          ))}
        </div>
        <div className="ml-auto w-full sm:w-auto"><SearchBox q={q} setQ={setQ} /></div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
        {shown.length === 0 ? (
          <Empty loading={loading && !saved.length} error={error} onRetry={reload}
            text={rows.length ? 'ไม่มีใบที่ตรงกับตัวกรอง' : 'ยังไม่มีใบเสนอราคาที่บันทึกไว้ — กด “สร้างใบเสนอราคา”'} />
        ) : (
          <table className="w-full text-sm">
            <thead className="hidden border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-500 md:table-header-group">
              <tr>
                <th className="px-4 py-2.5">วันที่</th>
                <th className="px-4 py-2.5">เลขที่</th>
                <th className="px-4 py-2.5">ลูกค้า</th>
                <th className="px-4 py-2.5 text-right">ยอดรวม (บาท)</th>
                <th className="px-4 py-2.5">สถานะ</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map(({ s, st }) => (
                <tr key={s.id} className="flex flex-wrap items-center gap-x-3 px-4 py-3 hover:bg-slate-50/70 md:table-row md:px-0 md:py-0">
                  <td className="order-2 w-full text-xs text-slate-500 md:order-none md:w-auto md:whitespace-nowrap md:px-4 md:py-3 md:text-sm md:text-slate-700">
                    {thaiDate(s.doc.date)}
                    <div className="text-[11px] text-slate-400">ยืนราคาถึง {thaiDate(addDays(s.doc.date, s.doc.validDays || 30))}</div>
                  </td>
                  <td className="order-1 whitespace-nowrap md:order-none md:px-4 md:py-3">
                    <button onClick={() => onOpen(s)} className="font-semibold text-navy-800 hover:underline">{s.quote_no}</button>
                  </td>
                  <td className="order-1 min-w-0 flex-1 truncate md:order-none md:max-w-[260px] md:px-4 md:py-3"><CustomerCell s={s} owner={ownerName} /></td>
                  <td className="order-3 whitespace-nowrap font-semibold tabular md:order-none md:px-4 md:py-3 md:text-right">{money(s.total)}</td>
                  <td className="order-3 md:order-none md:px-4 md:py-3 md:whitespace-nowrap"><Badge s={st} />{st === 'confirmed' && <PartTag saved={saved} id={s.id} />}</td>
                  <td className="order-3 ml-auto md:order-none md:px-3 md:py-3">
                    <div className="flex items-center justify-end gap-0.5">
                      {st === 'draft' && (
                        <button onClick={() => onConfirm(s)} className="mr-1 flex items-center gap-1 whitespace-nowrap rounded-lg bg-sky-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-800">
                          <CheckCircle2 size={14} /> ยืนยัน
                        </button>
                      )}
                      {st === 'confirmed' && (
                        <button onClick={() => onReceipt(s)} className="mr-1 flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
                          <ReceiptText size={14} /> ออกใบเสร็จ
                        </button>
                      )}
                      {st !== 'confirmed' && st !== 'approved' && <IconBtn title="แก้ไข" onClick={() => onEdit(s)}><Pencil size={15} /></IconBtn>}
                      <IconBtn title="คัดลอกเป็นใบใหม่" onClick={() => onCopy(s)}><Copy size={15} /></IconBtn>
                      {(st === 'draft' || st === 'confirmed') && <IconBtn title="ยกเลิกใบนี้" onClick={() => onCancel(s)} tone="hover:text-rose-600 hover:bg-rose-50"><Ban size={15} /></IconBtn>}
                      {st !== 'approved' && <IconBtn title="ลบ" onClick={() => onDelete(s)} tone="hover:text-rose-600 hover:bg-rose-50"><Trash2 size={15} /></IconBtn>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

/* ── Receipts ── */

const BILLS = {
  receipt: { title: 'ใบเสร็จรับเงิน', sub: 'ใบเสร็จที่บันทึกไว้ทั้งหมด · ออกจากใบเสนอราคาที่ยืนยันแล้ว', add: 'สร้างใบเสร็จ', col: 'ชำระโดย', sum: 'ยอดรับ (บาท)', none: 'ยังไม่มีใบเสร็จ — ยืนยันใบเสนอราคา แล้วกด “ออกใบเสร็จ”', miss: 'ไม่พบใบเสร็จที่ค้นหา' },
  invoice: { title: 'ใบวางบิล / ใบแจ้งหนี้', sub: 'ใบวางบิลที่บันทึกไว้ทั้งหมด · ออกจากใบเสนอราคาที่ยืนยันแล้ว', add: 'สร้างใบวางบิล', col: 'ครบกำหนด · สถานะ', sum: 'ยอดเรียกเก็บ (บาท)', none: 'ยังไม่มีใบวางบิล — ยืนยันใบเสนอราคา แล้วกด “ออกใบวางบิล”', miss: 'ไม่พบใบวางบิลที่ค้นหา' },
} as const

export const ReceiptsPage = (p: BillsProps) => <BillsPage kind="receipt" {...p} />
export const InvoicesPage = (p: BillsProps) => <BillsPage kind="invoice" {...p} />

type BillsProps = {
  saved: SavedQuote[]
  ownerName?: OwnerName
  loading: boolean
  error: string | null
  reload: () => void
  onNew: () => void
  onOpen: (q: SavedQuote) => void
  onEdit: (q: SavedQuote) => void
  onCopy: (q: SavedQuote) => void
  onDelete: (q: SavedQuote) => void
}

function BillsPage({ kind, saved, loading, error, reload, onNew, onOpen, onEdit, onCopy, onDelete, ownerName }: BillsProps & { kind: 'receipt' | 'invoice' }) {
  const [q, setQ] = useState('')
  const tx = BILLS[kind]
  const rows = useMemo(() => saved.filter((s) => s.doc.kind === kind), [saved, kind])
  const shown = rows.filter((s) => match(s, q, ownerName))
  const sum = shown.reduce((a, s) => a + s.total, 0)

  return (
    <div className="space-y-4">
      <PageHead title={tx.title} sub={tx.sub}>
        <button onClick={reload} title="โหลดใหม่" aria-label="โหลดใหม่" className="rounded-xl p-2.5 text-slate-500 ring-1 ring-slate-200 hover:bg-white"><RefreshCw size={16} /></button>
        <button onClick={onNew} className="flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900">
          <FilePlus2 size={16} /> {tx.add}
        </button>
      </PageHead>

      <div className="flex flex-wrap items-center gap-3">
        <div className="text-sm text-slate-600">{shown.length} ใบ · รวม <span className="font-bold text-navy-900 tabular">{money(sum)}</span> บาท</div>
        <div className="ml-auto w-full sm:w-auto"><SearchBox q={q} setQ={setQ} /></div>
      </div>

      <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
        {shown.length === 0 ? (
          <Empty loading={loading && !saved.length} error={error} onRetry={reload}
            text={rows.length ? tx.miss : tx.none} />
        ) : (
          <table className="w-full text-sm">
            <thead className="hidden border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-500 md:table-header-group">
              <tr>
                <th className="px-4 py-2.5">วันที่</th>
                <th className="px-4 py-2.5">เลขที่</th>
                <th className="px-4 py-2.5">ลูกค้า</th>
                <th className="px-4 py-2.5">อ้างอิง</th>
                <th className="px-4 py-2.5">{tx.col}</th>
                <th className="px-4 py-2.5 text-right">{tx.sum}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((s) => (
                <tr key={s.id} className="flex flex-wrap items-center gap-x-3 px-4 py-3 hover:bg-slate-50/70 md:table-row md:px-0 md:py-0">
                  <td className="order-2 w-full text-xs text-slate-500 md:order-none md:w-auto md:whitespace-nowrap md:px-4 md:py-3 md:text-sm md:text-slate-700">{thaiDate(s.doc.date)}</td>
                  <td className="order-1 whitespace-nowrap md:order-none md:px-4 md:py-3">
                    <button onClick={() => onOpen(s)} className="font-semibold text-navy-800 hover:underline">{s.quote_no}</button>
                  </td>
                  <td className="order-1 min-w-0 flex-1 truncate md:order-none md:max-w-[240px] md:px-4 md:py-3"><CustomerCell s={s} owner={ownerName} /></td>
                  <td className="order-3 text-xs text-slate-500 md:order-none md:px-4 md:py-3 md:text-sm">{s.doc.refNo || '—'}</td>
                  <td className="order-3 text-xs text-slate-500 md:order-none md:px-4 md:py-3 md:text-sm">{kind === 'receipt' ? s.doc.paidBy || '—' : (() => { const b = BILL_STATE[billState(saved, s.doc)]; return <>{thaiDate(addDays(s.doc.date, s.doc.validDays || 0))} <span className={`ml-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${b.cls}`}>{b.th}</span></> })()}</td>
                  <td className="order-3 whitespace-nowrap font-semibold tabular md:order-none md:px-4 md:py-3 md:text-right">{money(s.total)}</td>
                  <td className="order-3 ml-auto md:order-none md:px-3 md:py-3">
                    <div className="flex items-center justify-end gap-0.5">
                      <IconBtn title="แก้ไข" onClick={() => onEdit(s)}><Pencil size={15} /></IconBtn>
                      <IconBtn title="คัดลอกเป็นใบใหม่" onClick={() => onCopy(s)}><Copy size={15} /></IconBtn>
                      <IconBtn title="ลบ" onClick={() => onDelete(s)} tone="hover:text-rose-600 hover:bg-rose-50"><Trash2 size={15} /></IconBtn>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
