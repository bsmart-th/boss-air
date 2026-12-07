import { useEffect, useState } from 'react'
import { Check, FilePlus2, FolderOpen, Loader2, Minus, Plus, Printer, Save, Share2, Trash2, Wrench, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { deleteQuote, listQuotes, loadShop, saveQuote, saveShop, type SavedQuote, type Shop } from '../db'
import type { QuoteLine } from '../types'
import { baht, catalog, num, useLocalState } from '../lib'

/* eslint-disable @typescript-eslint/no-explicit-any */
const accessories: { group: string; item: string; pricePerSet: number }[] = (catalog.accessories as any)?.options ?? []

const money = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const today = () => new Date().toLocaleDateString('th-TH', { dateStyle: 'long' })
const defaultNo = () => {
  const d = new Date()
  const p2 = (n: number) => String(n).padStart(2, '0')
  return `QT-${d.getFullYear() + 543}-${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`
}

export function quoteTotals(lines: QuoteLine[], discount: number) {
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0)
  const disc = Math.round((subtotal * discount) / 100)
  const total = subtotal - disc
  return { subtotal, disc, total, vat: Math.round((total * 7) / 107) }
}

export function QuotePanel({
  open,
  onClose,
  lines,
  setLines,
}: {
  open: boolean
  onClose: () => void
  lines: QuoteLine[]
  setLines: (f: (l: QuoteLine[]) => QuoteLine[]) => void
}) {
  const [customer, setCustomer] = useLocalState('quote.customer', '')
  const [discount, setDiscount] = useLocalState('quote.discount', 0)
  const { session } = useAuth()
  const userId = session?.user.id ?? ''
  const [shop, setShop] = useState<Shop>({ name: '', info: '' })
  const [quoteNo, setQuoteNo] = useLocalState('quote.no', defaultNo())
  const [quoteId, setQuoteId] = useLocalState<string | null>('quote.id', null)
  const [saved, setSaved] = useState<SavedQuote[]>([])
  const [showSaved, setShowSaved] = useState(false)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [validDays, setValidDays] = useLocalState('quote.validDays', 30)
  const [showAcc, setShowAcc] = useState(false)
  const t = quoteTotals(lines, discount)

  useEffect(() => {
    if (!open || !userId) return
    loadShop(userId).then(setShop).catch((e) => setError(e.message))
    listQuotes().then(setSaved).catch((e) => setError(e.message))
  }, [open, userId])

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
  if (!open) return null

  const qty = (key: string, d: number) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, qty: Math.max(1, l.qty + d) } : l)))
  const addAcc = (i: number) => {
    const a = accessories[i]
    const key = `acc-${i}`
    setLines((ls) =>
      ls.some((l) => l.key === key)
        ? ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
        : [...ls, { key, seriesId: 'acc', model: a.group, btu: null, price: a.pricePerSet, qty: 1, label: `อุปกรณ์เสริม · ${a.item}`, desc: a.group }],
    )
  }
  const persistShop = () => saveShop(userId, shop).catch((e) => setError(e.message))
  const save = async () => {
    setStatus('saving')
    setError(null)
    try {
      const id = await saveQuote({ quote_no: quoteNo, customer, discount, valid_days: validDays, lines, total: t.total }, quoteId)
      setQuoteId(id)
      setSaved(await listQuotes())
      setStatus('saved')
      setTimeout(() => setStatus('idle'), 2000)
    } catch (e) {
      setError((e as Error).message)
      setStatus('idle')
    }
  }
  const newQuote = () => {
    setLines(() => [])
    setCustomer('')
    setDiscount(0)
    setQuoteId(null)
    setQuoteNo(defaultNo())
  }
  const openSaved = (q: SavedQuote) => {
    setLines(() => q.lines)
    setCustomer(q.customer)
    setDiscount(Number(q.discount))
    setValidDays(q.valid_days)
    setQuoteNo(q.quote_no)
    setQuoteId(q.id)
    setShowSaved(false)
  }
  const removeSaved = async (q: SavedQuote) => {
    if (!window.confirm(`ลบใบเสนอราคา ${q.quote_no}${q.customer ? ` (${q.customer})` : ''} ? ลบแล้วกู้คืนไม่ได้`)) return
    try {
      await deleteQuote(q.id)
      if (q.id === quoteId) setQuoteId(null)
      setSaved((xs) => xs.filter((x) => x.id !== q.id))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const shareLine = () => {
    const text = [
      `ใบเสนอราคา ${quoteNo}${customer ? ` — ${customer}` : ''}`,
      ...lines.map((l, i) => `${i + 1}. ${l.desc ?? l.model}${l.btu ? ` (${l.model})` : ''} × ${l.qty} = ${num(l.price * l.qty)} บาท`),
      discount ? `ส่วนลด ${discount}% −${num(t.disc)} บาท` : '',
      `ยอดสุทธิ ${num(t.total)} บาท (รวม VAT 7%)`,
    ]
      .filter(Boolean)
      .join('\n')
    window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }

  const field = 'mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100'

  return (
    <div className="fixed inset-0 z-50 flex bg-[#e9eef5]">
      {/* Editor */}
      <section className="no-print flex w-full flex-col bg-white shadow-2xl shadow-navy-900/10 lg:m-8 lg:mr-0 lg:max-w-[560px] lg:rounded-3xl">
        <div className="flex items-start justify-between px-6 pb-0 pt-6 sm:px-7">
          <div>
            <h2 className="text-2xl font-bold text-navy-900">ใบเสนอราคา</h2>
            <p className="mt-1 text-sm text-slate-500">เลือกรุ่นจากตารางราคา แล้วปรับจำนวนและส่วนลดได้ที่นี่</p>
          </div>
          <button onClick={onClose} aria-label="ปิด" className="rounded-full p-2 text-slate-500 ring-1 ring-slate-200 hover:text-slate-900">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5 sm:px-7">
          <div className="flex items-center gap-2 text-sm">
            <span className="rounded-md bg-navy-50 px-2 py-1 font-semibold text-navy-800">{quoteNo}</span>
            <span className="text-xs text-slate-500">{quoteId ? 'บันทึกในระบบแล้ว' : 'ยังไม่ได้บันทึก'}</span>
            <button onClick={() => setShowSaved((v) => !v)} className="ml-auto flex items-center gap-1.5 font-semibold text-navy-700 hover:text-navy-900">
              <FolderOpen size={15} /> ที่บันทึกไว้ ({saved.length})
            </button>
          </div>
          {showSaved && (
            <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl bg-slate-50 ring-1 ring-slate-200">
              {saved.length === 0 && <div className="p-4 text-center text-sm text-slate-500">ยังไม่มีใบเสนอราคาที่บันทึกไว้</div>}
              {saved.map((q) => (
                <div key={q.id} className={`flex items-center gap-3 px-3 py-2.5 ${q.id === quoteId ? 'bg-amber-50' : ''}`}>
                  <button onClick={() => openSaved(q)} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-sm font-semibold text-slate-800">{q.quote_no} · {q.customer || 'ไม่ระบุลูกค้า'}</div>
                    <div className="text-xs text-slate-500">
                      {new Date(q.updated_at).toLocaleDateString('th-TH', { dateStyle: 'medium' })} · {q.lines.length} รายการ · {baht(Number(q.total))}
                    </div>
                  </button>
                  <button onClick={() => removeSaved(q)} aria-label={`ลบ ${q.quote_no}`} className="p-1 text-slate-300 hover:text-rose-600"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
          )}
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">บันทึก/โหลดไม่สำเร็จ: {error}</div>}
          <label className="block text-xs font-semibold text-slate-500">
            ลูกค้า / โครงการ
            <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="เช่น บริษัท ตัวอย่าง จำกัด — อาคารสำนักงาน ชั้น 3" className={field} />
          </label>

          {lines.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
              ยังไม่มีรายการ — กดปุ่ม <Plus size={14} className="inline" /> ในตารางราคาเพื่อเพิ่ม
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-200">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 px-3.5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-800">{l.model}</div>
                    <div className="truncate text-xs text-slate-500">
                      {l.btu ? `${num(l.btu)} BTU · ` : ''}
                      {l.label} · {baht(l.price)} / ชุด
                    </div>
                  </div>
                  <div className="flex items-center rounded-lg ring-1 ring-slate-200">
                    <button onClick={() => qty(l.key, -1)} aria-label="ลดจำนวน" className="p-2 text-slate-500 hover:text-navy-800"><Minus size={14} /></button>
                    <span className="w-6 text-center text-sm font-bold tabular">{l.qty}</span>
                    <button onClick={() => qty(l.key, 1)} aria-label="เพิ่มจำนวน" className="p-2 text-slate-500 hover:text-navy-800"><Plus size={14} /></button>
                  </div>
                  <div className="w-24 text-right text-sm font-bold text-navy-800 tabular">{baht(l.price * l.qty)}</div>
                  <button onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="ลบรายการ" className="p-1 text-slate-300 hover:text-rose-600">
                    <Trash2 size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div>
            <button onClick={() => setShowAcc((v) => !v)} className="flex items-center gap-1.5 text-sm font-semibold text-navy-700 hover:text-navy-900">
              <Wrench size={15} /> {showAcc ? 'ซ่อนอุปกรณ์เสริม' : '+ เพิ่มอุปกรณ์เสริม'}
            </button>
            {showAcc && (
              <div className="mt-2 divide-y divide-slate-100 rounded-xl bg-slate-50 ring-1 ring-slate-200">
                {accessories.map((a, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-800">{a.group}</div>
                      <div className="truncate text-xs text-slate-500">{a.item}</div>
                    </div>
                    <span className="text-sm font-semibold text-navy-800 tabular">{baht(a.pricePerSet)}</span>
                    <button onClick={() => addAcc(i)} aria-label={`เพิ่ม ${a.group}`} className="rounded-lg bg-white p-1.5 text-navy-700 ring-1 ring-slate-200 hover:bg-navy-800 hover:text-white">
                      <Plus size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm tabular">
            <div className="flex justify-between"><span className="text-slate-500">รวม</span><span>{baht(t.subtotal)}</span></div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">ส่วนลด</span>
              <span className="flex items-center gap-2">
                <input
                  type="number" min={0} max={100} value={discount} aria-label="ส่วนลดเปอร์เซ็นต์"
                  onChange={(e) => setDiscount(Math.min(100, Math.max(0, Number(e.target.value))))}
                  className="w-16 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-right"
                />
                <span className="text-slate-500">%</span>
                <span className="w-24 text-right text-rose-700">−{baht(t.disc)}</span>
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5 text-lg font-bold text-navy-900"><span>ยอดสุทธิ</span><span>{baht(t.total)}</span></div>
            <div className="flex justify-between text-xs text-slate-500"><span>รวมภาษีมูลค่าเพิ่ม 7% แล้ว</span><span>{baht(t.vat)}</span></div>
          </div>

          <details className="rounded-2xl ring-1 ring-slate-200">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-700">ข้อมูลร้านบนใบเสนอราคา <span className="font-normal text-slate-400">(บันทึกในบัญชีของคุณ)</span></summary>
            <div className="space-y-3 px-4 pb-4">
              <label className="block text-xs font-semibold text-slate-500">ชื่อร้าน / บริษัท
                <input value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} onBlur={persistShop} placeholder="ชื่อร้านของคุณ" className={field} />
              </label>
              <label className="block text-xs font-semibold text-slate-500">ที่อยู่ · โทร · เลขผู้เสียภาษี
                <textarea value={shop.info} onChange={(e) => setShop({ ...shop, info: e.target.value })} onBlur={persistShop} rows={2} className={field} />
              </label>
              <div className="flex gap-3">
                <label className="block flex-1 text-xs font-semibold text-slate-500">เลขที่
                  <input value={quoteNo} onChange={(e) => setQuoteNo(e.target.value)} className={field} />
                </label>
                <label className="block w-32 text-xs font-semibold text-slate-500">อายุใบเสนอ (วัน)
                  <input type="number" min={1} value={validDays} onChange={(e) => setValidDays(Math.max(1, Number(e.target.value)))} className={field} />
                </label>
              </div>
            </div>
          </details>
        </div>

        <div className="flex gap-2 border-t border-slate-200 px-6 py-4 sm:px-7">
          <button onClick={newQuote} title="ใบเสนอราคาใหม่" className="flex items-center gap-1.5 rounded-xl px-3 py-3 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
            <FilePlus2 size={15} /> <span className="hidden sm:inline">ใบใหม่</span>
          </button>
          <button onClick={save} disabled={!lines.length || status === 'saving'} className="flex items-center gap-1.5 rounded-xl px-3 py-3 text-sm font-semibold text-navy-800 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40">
            {status === 'saving' ? <Loader2 size={15} className="animate-spin" /> : status === 'saved' ? <Check size={15} className="text-emerald-600" /> : <Save size={15} />}
            {status === 'saved' ? 'บันทึกแล้ว' : 'บันทึก'}
          </button>
          <button onClick={shareLine} disabled={!lines.length} className="flex items-center gap-1.5 rounded-xl px-4 py-3 text-sm font-semibold text-navy-800 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-40">
            <Share2 size={15} /> <span className="hidden sm:inline">แชร์</span> LINE
          </button>
          <button onClick={() => window.print()} disabled={!lines.length} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-navy-800 px-4 py-3 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-40">
            <Printer size={16} /> พิมพ์ / บันทึก PDF
          </button>
        </div>
      </section>

      {/* A4 preview (also what gets printed) */}
      <section className="hidden flex-1 flex-col gap-2.5 overflow-y-auto p-8 lg:flex print:flex print:p-0">
        <div className="no-print text-xs font-semibold tracking-[0.15em] text-slate-500">ตัวอย่างเมื่อพิมพ์ (A4)</div>
        <QuotePaper lines={lines} customer={customer} discount={discount} shop={shop} quoteNo={quoteNo} validDays={validDays} />
      </section>
    </div>
  )
}

function QuotePaper({ lines, customer, discount, shop, quoteNo, validDays }: {
  lines: QuoteLine[]; customer: string; discount: number; shop: { name: string; info: string }; quoteNo: string; validDays: number
}) {
  const t = quoteTotals(lines, discount)
  return (
    <div className="print-area mx-auto flex min-h-[1000px] w-full max-w-[820px] flex-col gap-5 bg-white p-12 text-[13px] text-slate-800 shadow-xl shadow-navy-900/10 print:min-h-0 print:max-w-none print:p-0 print:shadow-none">
      <div className="flex items-start justify-between gap-6">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 32 32" className="h-10 w-10 shrink-0" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#0c2244" /><path d="M16 5l3.1 6.9 7.4.7-5.6 5 1.7 7.4L16 21.2 9.4 25l1.7-7.4-5.6-5 7.4-.7z" fill="#e5283a" /></svg>
          <div>
            <div className="text-base font-bold text-navy-900">{shop.name || '[ชื่อร้าน / บริษัทของคุณ]'}</div>
            <div className="whitespace-pre-line text-slate-500">{shop.info || '[ที่อยู่ · โทร · เลขผู้เสียภาษี]'}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold text-navy-900">ใบเสนอราคา</div>
          <div className="text-slate-500">เลขที่ {quoteNo} · {today()}</div>
        </div>
      </div>
      <div className="rounded-lg bg-slate-50 px-4 py-3"><span className="text-slate-500">เรียน </span><b>{customer || '—'}</b></div>
      <table className="w-full border-collapse tabular">
        <thead>
          <tr className="border-b-2 border-navy-900 text-left text-navy-900">
            <th className="w-8 px-1 py-2">#</th><th className="px-1 py-2">รายการ</th>
            <th className="px-1 py-2 text-right">จำนวน</th><th className="px-1 py-2 text-right">ราคา/ชุด</th><th className="px-1 py-2 text-right">รวม</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.key} className="border-b border-slate-200 align-top">
              <td className="px-1 py-2.5">{i + 1}</td>
              <td className="px-1 py-2.5">{l.desc ?? l.model}{l.desc && l.btu ? <div className="text-slate-500">{l.model}</div> : null}</td>
              <td className="px-1 py-2.5 text-right">{l.qty}</td>
              <td className="px-1 py-2.5 text-right">{num(l.price)}</td>
              <td className="px-1 py-2.5 text-right">{num(l.price * l.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-auto flex w-72 flex-col gap-1.5 tabular">
        <div className="flex justify-between"><span>รวม</span><span>{money(t.subtotal)}</span></div>
        {discount > 0 && <div className="flex justify-between"><span>ส่วนลด {discount}%</span><span>−{money(t.disc)}</span></div>}
        <div className="flex justify-between border-t-2 border-navy-900 pt-1.5 text-[15px] font-bold text-navy-900"><span>ยอดสุทธิ (รวม VAT)</span><span>{money(t.total)}</span></div>
        <div className="flex justify-between text-slate-500"><span>ภาษีมูลค่าเพิ่ม 7%</span><span>{money(t.vat)}</span></div>
      </div>
      <div className="mt-auto flex items-end justify-between gap-6 pt-10 text-slate-500">
        <div>รับประกันตามเงื่อนไขของบริษัท สตาร์ (ประเทศไทย) จำกัด<br />ใบเสนอราคามีอายุ {validDays} วัน</div>
        <div className="w-52 border-t border-slate-400 pt-1.5 text-center">ผู้เสนอราคา</div>
      </div>
    </div>
  )
}
