import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Loader2, Save, Search, Undo2 } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { PricingSection } from './QuotePanel'
import { loadCompanyDealerPrices, loadDealerPrices, saveDealerPrices } from '../db'
import { btuText, catalog, categoryById, items, useLocalState } from '../lib'
import { defaultPricing, exVat, money, pricingFor, sellPrice, unitCost, type Pricing } from '../quote'

/* eslint-disable @typescript-eslint/no-explicit-any */
const accessories = (): { group: string; item: string; pricePerSet: number }[] => (catalog.accessories as any)?.options ?? []

/** Dealer prices (incl. VAT, by catalog item key). Admins record their own; sales read the company's and cannot change them. */
export function useDealerPrices(enabled: boolean, canEdit: boolean) {
  const { session } = useAuth()
  const userId = session?.user.id ?? ''
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!userId || !enabled) return
    ;(canEdit ? loadDealerPrices(userId) : loadCompanyDealerPrices())
      .then((p) => { setPrices(p); setLoaded(true) })
      .catch((e) => setError((e as Error).message))
  }, [userId, enabled, canEdit])
  const save = useCallback(async (next: Record<string, number>) => {
    if (!canEdit) throw new Error('แก้ไขราคาทุนได้เฉพาะแอดมิน')
    await saveDealerPrices(userId, next)
    setPrices(next)
  }, [userId, canEdit])
  return { prices, loaded, error, save }
}
export type DealerPricesState = ReturnType<typeof useDealerPrices>

/** “26,932.5” → 26932.5 (commas allowed while typing) */
const parse = (v: string) => Number(String(v).replace(/,/g, '')) || 0
/** 26932.5 → “26,932.5”, 10000 → “10,000” */
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

interface Entry { key: string; group: string; groupSub: string; label: string; sub: string; list: number }

/** Page: record what STAR-AIRE charges you per model (incl. VAT). Used as the cost in profit figures. */
export function DealerPricesPage({ dp, readOnly = false }: { dp: DealerPricesState; readOnly?: boolean }) {
  const [stored, setStored] = useLocalState<Pricing>('pref.pricing', defaultPricing)
  const pricing: Pricing = { ...defaultPricing, ...stored }
  const pct = pricing.dealer
  const [focused, setFocused] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  const [onlyEmpty, setOnlyEmpty] = useState(false)
  const [saving, setSaving] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  const entries = useMemo<Entry[]>(() => [
    ...items
      .filter((it) => it.price)
      .map((it) => ({
        key: it.key,
        group: it.series.name,
        groupSub: `${categoryById[it.series.category]?.th ?? ''}${it.series.inverter ? ' · Inverter' : ''}`,
        label: it.btu ? `${btuText(it)} BTU` : (it.model ?? it.series.name),
        sub: [it.btu ? it.model : '', it.voltage && it.voltage !== '220V' ? it.voltage : ''].filter(Boolean).join(' · '),
        list: it.price ?? 0,
        cat: it.series.category,
      })),
    ...accessories().map((a, i) => ({ key: `acc-${i}`, group: 'อุปกรณ์เสริม', groupSub: '', label: a.group, sub: a.item, list: a.pricePerSet, cat: 'acc' })),
  ], [])

  // the value shown in each box: what is being typed, else what is saved
  const value = (k: string) => (k in draft ? draft[k] : dp.prices[k] != null ? String(dp.prices[k]) : '')
  const dirty = Object.keys(draft).filter((k) => parse(draft[k]) !== (dp.prices[k] ?? 0))
  const filled = entries.filter((e) => parse(value(e.key)) > 0).length

  const shown = entries.filter((e) => {
    if (cat && (e as any).cat !== cat) return false
    if (onlyEmpty && parse(value(e.key)) > 0) return false
    const s = q.trim().toLowerCase()
    return !s || `${e.group} ${e.label} ${e.sub}`.toLowerCase().includes(s)
  })
  const groups = useMemo(() => {
    const m = new Map<string, Entry[]>()
    for (const e of shown) m.set(e.group, [...(m.get(e.group) ?? []), e])
    return [...m.entries()]
  }, [shown])

  /** Suggested price (catalog − dealer %) into the given empty boxes; saved with “บันทึกราคาทุน”. */
  const fillSuggested = (es: Entry[]) =>
    setDraft((d) => {
      const next = { ...d }
      for (const e of es) next[e.key] = String(Math.round(e.list * (1 - pct / 100) * 100) / 100)
      return next
    })

  const save = async () => {
    setSaving('saving')
    setError(null)
    const next = { ...dp.prices }
    for (const k of Object.keys(draft)) {
      const n = Math.round(parse(draft[k]) * 100) / 100
      if (n > 0) next[k] = n
      else delete next[k]
    }
    try {
      await dp.save(next)
      setDraft({})
      setSaving('saved')
      setTimeout(() => setSaving('idle'), 2000)
    } catch (e) {
      setError((e as Error).message)
      setSaving('idle')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold text-navy-900">ราคาทุน (Dealer)</h1>
          <p className="mt-0.5 max-w-2xl text-sm text-slate-500">
            {readOnly
              ? <>ราคาที่ STAR-AIRE ขายให้บริษัท <b>รวม VAT</b> · ดูได้อย่างเดียว แก้ไขได้เฉพาะแอดมิน · ไม่พิมพ์ลงเอกสาร · รุ่นที่ยังไม่มีราคาทุนแสดงค่าประมาณจากราคาแคตตาล็อก − {pct}%</>
              : <>ราคาที่ STAR-AIRE ขายให้คุณจริง <b>รวม VAT</b> ใช้คิดทุนและกำไรในใบเสนอราคา · แอดมินแก้ไขได้ เซลส์ดูได้อย่างเดียว · ไม่พิมพ์ลงเอกสาร ·
            รุ่นที่เว้นว่างจะคิดจากราคาแคตตาล็อก − {pct}%</>}
          </p>
        </div>
        <div className="text-sm text-slate-500">{readOnly ? 'มีราคาทุนแล้ว' : 'กรอกแล้ว'} <b className="text-navy-900">{filled}</b> / {entries.length} รุ่น</div>
      </div>

      {/* how selling prices and estimated costs are worked out (was in the quotation editor) */}
      {!readOnly && (
        <div className="bg-white">
          <PricingSection pricing={{ ...pricing, prices: dp.prices }} setP={(p) => setStored((x) => ({ ...defaultPricing, ...x, ...p }))} />
        </div>
      )}

      {(dp.error || error) && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">{error ?? dp.error}</div>}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหารุ่น หรือ BTU"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
        </div>
        <select value={cat ?? ''} onChange={(e) => setCat(e.target.value || null)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none focus:border-navy-500">
          <option value="">ทุกประเภท</option>
          {catalog.categories.map((c) => <option key={c.id} value={c.id}>{c.th}</option>)}
          <option value="acc">อุปกรณ์เสริม</option>
        </select>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-600">
          <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} className="h-4 w-4 accent-navy-800" />
          {readOnly ? 'เฉพาะที่ยังไม่มีราคาทุน' : 'เฉพาะที่ยังไม่กรอก'}
        </label>
      </div>

      {!dp.loaded && !dp.error ? (
        <div className="flex justify-center py-16 text-slate-400"><Loader2 className="animate-spin" /></div>
      ) : (
        <div className="space-y-3">
          {groups.length === 0 && <div className="py-12 text-center text-sm text-slate-500">ไม่พบรุ่นที่ค้นหา</div>}
          {groups.map(([g, es]) => (
            <section key={g} className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
              <div className="flex items-baseline gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2">
                <span className="font-bold text-navy-900">{g}</span>
                <span className="text-xs text-slate-400">{es[0].groupSub}</span>
                {!readOnly && (() => {
                  const empty = es.filter((e) => !(parse(value(e.key)) > 0))
                  return (
                    <button onClick={() => fillSuggested(empty)} disabled={!empty.length}
                      title="ใส่ราคาแคตตาล็อก − ส่วนลด dealer % ให้ช่องที่ยังว่างในกลุ่มนี้ (ช่องที่กรอกแล้วไม่เปลี่ยน)"
                      className="ml-auto rounded-lg px-2.5 py-1 text-xs font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-50 disabled:text-slate-300 disabled:ring-slate-100 disabled:hover:bg-transparent">
                      {empty.length ? `เติมราคาแนะนำ −${pct}% (${empty.length})` : 'กรอกครบแล้ว'}
                    </button>
                  )
                })()}
              </div>
              <div className="hidden grid-cols-[1fr_7rem_9rem_5rem_8rem] gap-3 px-4 pt-2 text-[11px] font-semibold text-slate-400 sm:grid">
                <span>รุ่น</span><span className="text-right">ราคาแคตตาล็อก</span><span className="text-right">ราคาทุน (รวม VAT)</span><span className="text-right">ส่วนลดที่ได้</span>
                <span className="text-right" title="ขายตามราคาที่ตั้งไว้ (ราคาแคตตาล็อก + กำไรเพิ่ม/ค่าส่ง) − ทุน · ไม่รวม VAT">กำไร/เครื่อง (ก่อน VAT)</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {es.map((e) => {
                  const v = parse(value(e.key))
                  const off = v > 0 && e.list ? Math.round((1 - v / e.list) * 10000) / 100 : null
                  // profit when sold at the price the quotation would use; blank cost = dealer % estimate
                  const p = pricingFor({ seriesId: e.key.startsWith('acc-') ? 'acc' : e.key.split('-')[0] }, { ...pricing, prices: v > 0 ? { [e.key]: v } : {} })
                  const sell = sellPrice(e.list, p)
                  const profit = Math.round((exVat(sell) - unitCost(e.list, p, e.key)) * 100) / 100
                  const margin = sell ? Math.round((profit / exVat(sell)) * 1000) / 10 : 0
                  const changed = dirty.includes(e.key)
                  return (
                    <li key={e.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-2 sm:grid-cols-[1fr_7rem_9rem_5rem_8rem]">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-800">{e.label}</div>
                        {e.sub && <div className="truncate text-xs text-slate-500">{e.sub}</div>}
                      </div>
                      <div className="text-right text-sm text-slate-500 tabular">{money(e.list)}</div>
                      {readOnly ? (
                        <div className={`col-span-2 text-right text-sm tabular sm:col-span-1 ${v > 0 ? 'font-semibold text-navy-900' : 'text-slate-300'}`} title={v > 0 ? undefined : 'ยังไม่มีราคาทุน — ค่าประมาณ'}>
                          {fmt(v > 0 ? v : Math.round(e.list * (1 - pct / 100) * 100) / 100)}
                        </div>
                      ) : (
                      <input type="text" inputMode="decimal" aria-label={`ราคาทุน ${e.group} ${e.label}`}
                        value={focused === e.key ? value(e.key) : value(e.key) ? fmt(v) : ''}
                        placeholder={fmt(Math.round(e.list * (1 - pct / 100) * 100) / 100)}
                        onFocus={(ev) => { setFocused(e.key); ev.target.select() }}
                        onBlur={() => setFocused(null)}
                        onChange={(ev) => setDraft((d) => ({ ...d, [e.key]: ev.target.value.replace(/[^\d.,]/g, '') }))}
                        className={`col-span-2 w-full rounded-lg border px-2.5 py-1.5 text-right text-sm tabular outline-none placeholder:text-slate-300 focus:border-navy-500 focus:ring-2 focus:ring-navy-100 sm:col-span-1 ${changed ? 'border-amber-400 bg-amber-50' : 'border-slate-300 bg-white'}`} />
                      )}
                      <div className="col-span-2 text-right text-xs tabular sm:col-span-1 sm:text-sm">
                        {off != null ? <span className={off < 0 ? 'text-rose-600' : 'text-emerald-700'}>{off}%</span> : <span className="text-slate-300">{pct}%</span>}
                      </div>
                      <div className={`col-span-2 text-right tabular sm:col-span-1 ${v > 0 ? '' : 'opacity-40'}`} title={v > 0 ? undefined : 'ประมาณจากส่วนลด dealer % (ยังไม่ได้กรอกทุน)'}>
                        <span className={`text-sm font-semibold ${profit < 0 ? 'text-rose-600' : 'text-navy-900'}`}>{money(profit)}</span>
                        <span className="ml-1 text-[11px] text-slate-400">{margin}%</span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* save bar */}
      <div className={readOnly ? 'hidden' : undefined}>
      <div className="sticky bottom-16 z-20 flex items-center gap-3 rounded-2xl bg-navy-900 px-4 py-3 text-white shadow-2xl shadow-navy-900/30 lg:bottom-4">
        <span className="flex-1 text-sm">{dirty.length ? `แก้ไข ${dirty.length} รุ่น ยังไม่ได้บันทึก` : saving === 'saved' ? 'บันทึกแล้ว' : 'ช่องว่าง = ใช้ส่วนลด % จากหน้าตั้งราคา'}</span>
        {dirty.length > 0 && (
          <button onClick={() => setDraft({})} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-navy-100 ring-1 ring-white/20 hover:bg-white/10">
            <Undo2 size={15} /> ยกเลิก
          </button>
        )}
        <button onClick={save} disabled={!dirty.length || saving === 'saving'}
          className="flex items-center gap-2 rounded-xl bg-star px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {saving === 'saving' ? <Loader2 size={15} className="animate-spin" /> : saving === 'saved' && !dirty.length ? <Check size={15} /> : <Save size={15} />}
          บันทึกราคาทุน
        </button>
      </div>
      </div>
    </div>
  )
}
