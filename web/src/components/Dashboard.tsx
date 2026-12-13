import { useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, FilePlus2, FileText, Loader2, ReceiptText, ShoppingBag, TrendingUp } from 'lucide-react'
import type { SavedQuote } from '../db'
import { DOC_KINDS, STATUS, addDays, money, shownStatus, thaiDate, type ShownStatus } from '../quote'

type Range = 'month' | 'last' | 'year' | 'all'
const RANGES: { id: Range; label: string }[] = [
  { id: 'month', label: 'เดือนนี้' },
  { id: 'last', label: 'เดือนที่แล้ว' },
  { id: 'year', label: 'ปีนี้' },
  { id: 'all', label: 'ทั้งหมด' },
]

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** [from, to) as yyyy-mm-dd for the chosen range, by document date. */
function bounds(r: Range): [string, string] {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth()
  if (r === 'month') return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 1))]
  if (r === 'last') return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 1))]
  if (r === 'year') return [iso(new Date(y, 0, 1)), iso(new Date(y + 1, 0, 1))]
  return ['0000-01-01', '9999-12-31']
}

function Card({ icon, label, value, sub, tone = 'bg-white' }: { icon: ReactNode; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className={`rounded-2xl p-4 ring-1 ring-slate-200 ${tone}`}>
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">{icon}{label}</div>
      <div className="mt-2 text-2xl font-bold text-navy-900 tabular">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  )
}

export function Dashboard({ saved, loading, cartCount, onOpenCart, onNewQuote, onOpen, onStatus, onGoReceipts }: {
  saved: SavedQuote[]
  loading: boolean
  /** items in the unsaved document */
  cartCount: number
  onOpenCart: () => void
  onNewQuote: () => void
  onOpen: (q: SavedQuote) => void
  /** go to the quotations page filtered by a status */
  onStatus: (s: ShownStatus | 'all') => void
  onGoReceipts: () => void
}) {
  const [range, setRange] = useState<Range>('month')
  const s = useMemo(() => {
    const [from, to] = bounds(range)
    const inRange = saved.filter((q) => q.doc.date >= from && q.doc.date < to)
    const quotes = inRange.filter((q) => q.doc.kind === 'quotation').map((q) => ({ q, st: shownStatus(q.doc) }))
    const receipts = inRange.filter((q) => q.doc.kind === 'receipt')
    const by = (st: ShownStatus) => quotes.filter((x) => x.st === st)
    const sum = (xs: { total: number }[]) => xs.reduce((a, x) => a + x.total, 0)
    const status = (['draft', 'confirmed', 'approved', 'cancelled', 'expired'] as ShownStatus[]).map((st) => ({ st, n: by(st).length, total: sum(by(st).map((x) => x.q)) }))
    const decided = quotes.filter((x) => x.st !== 'draft' && x.st !== 'confirmed').length
    const today = iso(new Date())
    const soon = saved
      .filter((q) => q.doc.kind === 'quotation' && shownStatus(q.doc) === 'draft')
      .map((q) => ({ q, until: addDays(q.doc.date, q.doc.validDays || 30) }))
      .filter((x) => x.until <= addDays(today, 7))
      .sort((a, b) => a.until.localeCompare(b.until))
    return {
      quoteN: quotes.length, quoteTotal: sum(quotes.map((x) => x.q)),
      receiptN: receipts.length, receiptTotal: sum(receipts),
      status,
      winRate: decided ? Math.round((by('approved').length / decided) * 100) : null,
      soon,
      recent: [...saved].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6),
    }
  }, [saved, range])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-navy-900">ภาพรวม</h1>
          <p className="mt-0.5 text-sm text-slate-500">ยอดใบเสนอราคาและใบเสร็จ นับตามวันที่ของเอกสาร</p>
        </div>
        <div className="flex rounded-xl bg-white p-1 ring-1 ring-slate-200">
          {RANGES.map((r) => (
            <button key={r.id} onClick={() => setRange(r.id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${range === r.id ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {cartCount > 0 && (
        <div className="flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <ShoppingBag size={18} className="shrink-0" />
          <span className="flex-1">มีใบที่ยังไม่ได้สร้าง · {cartCount} รายการ</span>
          <button onClick={onOpenCart} className="flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700">ทำต่อ <ArrowRight size={13} /></button>
        </div>
      )}

      {loading && !saved.length ? (
        <div className="flex justify-center py-16 text-slate-400"><Loader2 className="animate-spin" /></div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card icon={<FileText size={16} />} label="ใบเสนอราคา" value={`${s.quoteN} ใบ`} sub={`มูลค่ารวม ${money(s.quoteTotal)} บาท`} />
            <Card icon={<ReceiptText size={16} />} label="ยอดรับเงิน (ใบเสร็จ)" value={`${money(s.receiptTotal)}`} sub={`${s.receiptN} ใบ · บาท รวม VAT`} tone="bg-emerald-50/60" />
            <Card icon={<TrendingUp size={16} />} label="อัตราปิดการขาย" value={s.winRate == null ? '—' : `${s.winRate}%`} sub="อนุมัติ ÷ ใบที่จบแล้ว (ไม่นับร่าง)" />
            <Card icon={<FileText size={16} />} label="รอปิด (ร่าง)" value={money(s.status[0].total)} sub={`${s.status[0].n} ใบ · บาท`} tone="bg-sky-50/60" />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-bold text-navy-900">สถานะใบเสนอราคา</h2>
              <button onClick={() => onStatus('all')} className="text-sm font-semibold text-navy-700 hover:underline">ดูทั้งหมด</button>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {s.status.map((x) => (
                <button key={x.st} onClick={() => onStatus(x.st)} className="rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200 transition hover:ring-navy-300">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[x.st].cls}`}>{STATUS[x.st].th}</span>
                  <div className="mt-2 text-2xl font-bold text-navy-900 tabular">{x.n} <span className="text-sm font-semibold text-slate-400">ใบ</span></div>
                  <div className="text-xs text-slate-500 tabular">{money(x.total)} บาท</div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl bg-white ring-1 ring-slate-200">
              <h2 className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 font-bold text-navy-900">
                <AlertTriangle size={16} className="text-amber-600" /> ใบร่างที่หมดอายุภายใน 7 วัน
              </h2>
              {s.soon.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-slate-500">ไม่มีใบที่ใกล้หมดอายุ</div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {s.soon.map(({ q, until }) => (
                    <li key={q.id}>
                      <button onClick={() => onOpen(q)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50">
                        <span className="font-semibold text-navy-800">{q.quote_no}</span>
                        <span className="min-w-0 flex-1 truncate text-slate-600">{q.customer || 'ไม่ระบุลูกค้า'}</span>
                        <span className="whitespace-nowrap text-xs text-amber-700">ถึง {thaiDate(until)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl bg-white ring-1 ring-slate-200">
              <h2 className="flex items-center justify-between border-b border-slate-100 px-4 py-3 font-bold text-navy-900">
                เอกสารล่าสุด
                <button onClick={onGoReceipts} className="text-sm font-semibold text-navy-700 hover:underline">ใบเสร็จทั้งหมด</button>
              </h2>
              {s.recent.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-slate-500">
                  ยังไม่มีเอกสาร
                  <button onClick={onNewQuote} className="mx-auto mt-3 flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2 text-sm font-semibold text-white"><FilePlus2 size={15} /> สร้างใบเสนอราคา</button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {s.recent.map((q) => {
                    const st = shownStatus(q.doc)
                    return (
                      <li key={q.id}>
                        <button onClick={() => onOpen(q)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50">
                          <span className="rounded bg-navy-50 px-1.5 py-0.5 text-[11px] font-semibold text-navy-700">{DOC_KINDS[q.doc.kind].short}</span>
                          <span className="font-semibold text-navy-800">{q.quote_no}</span>
                          <span className="min-w-0 flex-1 truncate text-slate-600">{q.customer || 'ไม่ระบุลูกค้า'}</span>
                          {q.doc.kind === 'quotation' && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS[st].cls}`}>{STATUS[st].th}</span>}
                          <span className="whitespace-nowrap font-semibold tabular">{money(q.total)}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
