import { useState } from 'react'
import { X } from 'lucide-react'
import { money } from '../quote'
import type { SavedQuote } from '../db'

/**
 * Billing a quotation in parts: how much of it goes on the next billing note / receipt.
 * Several documents may be issued from one quotation as long as they add up to its total.
 */
export function SplitDialog({ kind, quoteNo, total, issued, onOpen, onIssue, onClose }: {
  kind: 'invoice' | 'receipt'
  quoteNo: string
  total: number
  /** documents of this kind already issued from the quotation */
  issued: SavedQuote[]
  onOpen: (q: SavedQuote) => void
  /** amount incl. VAT; `whole` = the quotation in one document, with its own lines */
  onIssue: (amount: number, whole: boolean) => void
  onClose: () => void
}) {
  const name = kind === 'receipt' ? 'ใบเสร็จ' : 'ใบวางบิล'
  const done = Math.round(issued.reduce((a, x) => a + x.total, 0) * 100) / 100
  const left = Math.max(0, Math.round((total - done) * 100) / 100)
  const [mode, setMode] = useState<'all' | 'part'>('all')
  const [text, setText] = useState('')
  const amount = mode === 'all' ? left : Math.round((Number(text.replace(/,/g, '')) || 0) * 100) / 100
  const over = amount > left + 0.005
  const pct = (p: number) => { setMode('part'); setText(String(Math.round(total * p) / 100)) }
  const opt = (on: boolean) => `flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm ring-1 ${on ? 'bg-navy-50 font-semibold text-navy-900 ring-navy-300' : 'text-slate-700 ring-slate-200 hover:bg-slate-50'}`

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-950/40 sm:items-center sm:p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`ออก${name}`}>
        <div className="mb-3 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-navy-900">ออก{name}</h2>
            <p className="text-xs text-slate-500">จากใบเสนอราคา {quoteNo} · ออกได้หลายใบ รวมกันไม่เกินยอดของใบเสนอราคา</p>
          </div>
          <button onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>

        <dl className="mb-3 space-y-1 rounded-xl bg-slate-50 px-3 py-2.5 text-sm ring-1 ring-slate-200">
          <div className="flex justify-between"><dt className="text-slate-500">ยอดใบเสนอราคา</dt><dd className="font-semibold tabular">{money(total)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">ออก{name}แล้ว {issued.length} ใบ</dt><dd className="tabular">{money(done)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-1"><dt className="font-semibold text-navy-900">คงเหลือ</dt><dd className="font-bold text-navy-900 tabular">{money(left)}</dd></div>
        </dl>
        {issued.length > 0 && (
          <ul className="mb-3 space-y-1 text-sm">
            {issued.map((x) => (
              <li key={x.id} className="flex items-center gap-2">
                <button onClick={() => onOpen(x)} className="font-semibold text-navy-800 hover:underline">{x.quote_no}</button>
                <span className="ml-auto tabular text-slate-600">{money(x.total)}</span>
              </li>
            ))}
          </ul>
        )}

        {left <= 0 ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">ออก{name}ครบยอดของใบเสนอราคาแล้ว</p>
        ) : (
          <>
            <div className="space-y-2">
              <button onClick={() => setMode('all')} className={opt(mode === 'all')}>
                <span className="flex-1">{done ? 'ส่วนที่เหลือทั้งหมด' : 'เต็มจำนวน (ใบเดียว)'}</span><span className="tabular">{money(left)}</span>
              </button>
              <div className={opt(mode === 'part')} onClick={() => setMode('part')}>
                <span className="flex-1">บางส่วน (แบ่งงวด / มัดจำ)</span>
                <input value={mode === 'part' ? text : ''} onFocus={() => setMode('part')} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder="จำนวนเงิน" aria-label="จำนวนเงินของงวดนี้ (รวม VAT)"
                  className="w-32 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-right text-sm font-normal tabular outline-none focus:border-navy-500" />
              </div>
              <div className="flex gap-1.5 pl-1 text-xs">
                {[30, 50, 70].map((p) => <button key={p} onClick={() => pct(p)} className="rounded-lg px-2.5 py-1 font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-50">{p}% ของยอด</button>)}
              </div>
            </div>
            {over && <p className="mt-2 text-sm text-rose-600">เกินยอดคงเหลือ {money(left)} บาท</p>}
            <button onClick={() => onIssue(amount, mode === 'all' && !done)} disabled={amount <= 0 || over}
              className="mt-4 w-full rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-40">
              ออก{name} {amount > 0 ? `${money(amount)} บาท` : ''}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
