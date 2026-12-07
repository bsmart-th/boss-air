import { useMemo, useState } from 'react'
import { ArrowRight, Check, Info, LayoutGrid, List, LogOut, Plus, Search, ShoppingBag, X } from 'lucide-react'
import { useAuth } from './auth/AuthProvider'
import type { Item, QuoteLine, Row, Series } from './types'
import { BTU_RANGES, baht, catalog, categoryById, items, kbtu, matchItem, num, useLocalState, type Filters } from './lib'
import { Chip, Segmented, SeriesBadges, StarLogo } from './components/ui'
import { SeriesDrawer } from './components/SeriesDrawer'
import { QuotePanel, quoteTotals } from './components/QuotePanel'
import { InfoDrawer } from './components/InfoDrawer'

type View = 'grid' | 'table'
type Sort = 'btu' | 'price-asc' | 'price-desc'

export default function App() {
  const [f, setF] = useState<Filters>({ q: '', category: null, btu: null, inverter: 'all', voltage: 'all' })
  const [view, setView] = useLocalState<View>('view', 'grid')
  const [sort, setSort] = useState<Sort>('btu')
  const [open, setOpen] = useState<{ s: Series; key?: string } | null>(null)
  const [quote, setQuote] = useLocalState<QuoteLine[]>('quote.lines', [])
  const [quoteOpen, setQuoteOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }))
  const { session, signOut } = useAuth()
  const logout = async () => {
    if (!window.confirm('ออกจากระบบ?')) return
    for (const k of Object.keys(localStorage)) if (k.startsWith('quote.')) localStorage.removeItem(k)
    await signOut()
  }

  const hits = useMemo(() => items.filter((it) => matchItem(it, f)), [f])
  const hitSeries = useMemo(() => {
    const m = new Map<string, Item[]>()
    for (const it of hits) m.set(it.series.id, [...(m.get(it.series.id) ?? []), it])
    return catalog.series.filter((s) => m.has(s.id)).map((s) => ({ s, rows: m.get(s.id)! }))
  }, [hits])
  const sortedHits = useMemo(() => {
    const a = [...hits]
    if (sort === 'btu') a.sort((x, y) => (x.btu ?? 0) - (y.btu ?? 0) || (x.price ?? 0) - (y.price ?? 0))
    if (sort === 'price-asc') a.sort((x, y) => (x.price ?? 0) - (y.price ?? 0))
    if (sort === 'price-desc') a.sort((x, y) => (y.price ?? 0) - (x.price ?? 0))
    return a
  }, [hits, sort])

  const catCount = useMemo(() => {
    const m: Record<string, number> = {}
    for (const it of items.filter((it) => matchItem(it, { ...f, category: null }))) m[it.series.category] = (m[it.series.category] ?? 0) + 1
    return m
  }, [f])

  const addToQuote = (s: Series, r: Row, key: string) =>
    setQuote((ls) =>
      ls.some((l) => l.key === key)
        ? ls.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
        : [...ls, {
            key, seriesId: s.id, model: r.model ?? s.name, btu: r.btu, price: r.price ?? 0, qty: 1,
            label: `${categoryById[s.category].th}${s.inverter ? ' Inverter' : ''}`,
            desc: `แอร์${s.category === 'others' ? '' : categoryById[s.category].th} STAR-AIRE${s.inverter ? ' Inverter' : ''}${r.btu ? ` ${num(r.btu)} BTU` : ''}`,
          }],
    )
  const quoteQty = quote.reduce((a, l) => a + l.qty, 0)
  const [discount] = useLocalState('quote.discount', 0)
  const quoteTotal = quoteTotals(quote, discount).total
  const anyFilter = f.q || f.btu || f.inverter !== 'all' || f.voltage !== 'all'

  return (
    <div>
      <div className={quoteOpen ? 'no-print' : ''}>
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
            <StarLogo />
            <div className="relative order-last w-full sm:order-none sm:ml-6 sm:w-auto sm:max-w-xl sm:flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={f.q}
                onChange={(e) => set({ q: e.target.value })}
                placeholder="ค้นหารุ่น เช่น CR-365, DHD, inverter หรือ BTU 18000"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-sm outline-none transition focus:border-navy-500 focus:bg-white focus:ring-2 focus:ring-navy-100"
              />
              {f.q && (
                <button onClick={() => set({ q: '' })} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700">
                  <X size={14} />
                </button>
              )}
            </div>
            <button onClick={() => setInfoOpen(true)} className="ml-auto flex items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:px-3">
              <Info size={16} /> <span className="hidden sm:inline">ข้อมูลตัวแทน</span>
            </button>
            <button onClick={() => setQuoteOpen(true)} className="relative flex items-center gap-1.5 rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900">
              <ShoppingBag size={16} /> <span className="hidden sm:inline">ใบเสนอราคา</span>
              {quoteQty > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-star px-1 text-[11px] font-bold">{quoteQty}</span>
              )}
            </button>
            <button onClick={logout} title={`ออกจากระบบ (${session?.user.email ?? ''})`} aria-label="ออกจากระบบ" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <LogOut size={17} />
            </button>
          </div>
          {/* Categories */}
          <nav className="no-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
            <CatTab active={!f.category} onClick={() => set({ category: null })} label="ทั้งหมด" count={Object.values(catCount).reduce((a, b) => a + b, 0)} />
            {catalog.categories.map((c) => (
              <CatTab key={c.id} active={f.category === c.id} onClick={() => set({ category: c.id })} label={c.th} count={catCount[c.id] ?? 0} />
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-7xl px-4 pb-24">
          {/* Hero (only when nothing filtered) */}
          {!f.category && !anyFilter && (
            <section className="relative mt-5 overflow-hidden rounded-3xl bg-navy-900 text-white">
              <img src="/pages/p088.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-top opacity-15 mix-blend-luminosity" />
              <div className="absolute inset-0 bg-gradient-to-r from-navy-900 via-navy-900/90 to-navy-900/40" />
              <div className="relative grid gap-6 p-6 sm:p-10 md:grid-cols-[1.3fr_1fr]">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-[0.2em] text-navy-200">Price List 2026 · มีผล {catalog.meta.effective}</div>
                  <h1 className="mt-3 text-3xl font-bold leading-tight sm:text-4xl">เยี่ยมในความเย็นและคุณภาพ</h1>
                  <p className="mt-3 max-w-lg text-sm text-navy-100">
                    แคตตาล็อกแอร์ STAR-AIRE ครบ {catalog.series.length} ซีรีส์ {items.length} รุ่น ค้นหาตาม BTU เทียบราคา ดูสเปค
                    และออกใบเสนอราคาได้ในที่เดียว
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2 self-end text-center">
                  <Stat n="สูงสุด 10 ปี" t="ประกันคอมเพรสเซอร์" />
                  <Stat n="R-32" t="น้ำยารักษ์โลก" />
                  <Stat n="3% ×3" t="ส่วนลดตัวแทนปี 2569" />
                </div>
              </div>
            </section>
          )}

          {/* Filter bar */}
          <div className="z-20 -mx-4 sm:sticky sm:top-[105px] mt-4 flex flex-wrap items-center gap-2 border-b border-slate-200/70 bg-slate-50/95 px-4 py-2.5 backdrop-blur">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              <span className="mr-1 text-xs font-semibold text-slate-500">BTU</span>
              {BTU_RANGES.map((r) => (
                <Chip key={r.id} active={f.btu === r.id} onClick={() => set({ btu: f.btu === r.id ? null : r.id })}>{r.label}</Chip>
              ))}
            </div>
            <div className="hidden h-5 w-px bg-slate-200 sm:block" />
            <Segmented value={f.inverter} onChange={(v) => set({ inverter: v })} options={[{ value: 'all', label: 'ทุกระบบ' }, { value: 'inv', label: 'Inverter' }, { value: 'fixed', label: 'ธรรมดา' }]} />
            <Segmented value={f.voltage} onChange={(v) => set({ voltage: v })} options={[{ value: 'all', label: 'ทุกไฟ' }, { value: '220', label: '220V' }, { value: '380', label: '380V' }]} />
            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs text-slate-500 tabular">พบ {hits.length} รุ่น</span>
              {anyFilter && (
                <button onClick={() => setF({ q: '', category: f.category, btu: null, inverter: 'all', voltage: 'all' })} className="text-xs font-semibold text-star hover:underline">ล้างตัวกรอง</button>
              )}
              <Segmented value={view} onChange={setView} options={[{ value: 'grid', label: <span className="flex items-center gap-1"><LayoutGrid size={13} />การ์ด</span> }, { value: 'table', label: <span className="flex items-center gap-1"><List size={13} />ตาราง</span> }]} />
            </div>
          </div>

          {hits.length === 0 && (
            <div className="mt-16 text-center text-slate-500">
              <div className="text-lg font-semibold text-slate-700">ไม่พบรุ่นที่ตรงกับเงื่อนไข</div>
              <div className="mt-1 text-sm">ลองลดตัวกรอง หรือค้นหาด้วยคำอื่น</div>
            </div>
          )}

          {view === 'grid' &&
            (f.category ? [f.category] : catalog.categories.map((c) => c.id)).map((cid) => {
              const group = hitSeries.filter((x) => x.s.category === cid)
              if (!group.length) return null
              const c = categoryById[cid]
              return (
                <section key={cid} className="mt-8">
                  <div className="mb-3 flex items-baseline gap-3">
                    <h2 className="text-lg font-bold text-navy-900">{c.th}</h2>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{c.en}</span>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {group.map(({ s, rows }) => (
                      <SeriesCard key={s.id} s={s} rows={rows} onOpen={() => setOpen({ s })} />
                    ))}
                  </div>
                </section>
              )
            })}

          {view === 'table' && hits.length > 0 && (
            <ul className="mt-4 space-y-2 sm:hidden">
              {sortedHits.map((it) => {
                const added = quote.some((q) => q.key === it.key)
                return (
                  <li key={it.key} className="flex items-center gap-3 rounded-2xl bg-white px-3.5 py-3 ring-1 ring-slate-200">
                    <button className="min-w-0 flex-1 text-left" onClick={() => setOpen({ s: it.series, key: it.key })}>
                      <div className="text-xs text-slate-500">{num(it.btu)} BTU · {categoryById[it.series.category].th}</div>
                      <div className="truncate text-sm font-semibold text-slate-800">{it.model}</div>
                      <div className={`text-[11px] font-semibold ${it.series.inverter ? 'text-violet-700' : 'text-slate-500'}`}>
                        {it.series.inverter ? 'INVERTER' : 'ธรรมดา'} <span className="text-emerald-700">· {it.series.refrigerant ?? '—'}</span>
                      </div>
                    </button>
                    <div className="text-base font-bold text-navy-800 tabular">{baht(it.price)}</div>
                    <button
                      onClick={() => addToQuote(it.series, it, it.key)}
                      aria-label="เพิ่มลงใบเสนอราคา"
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${added ? 'bg-emerald-600 text-white' : 'bg-navy-50 text-navy-700'}`}
                    >
                      {added ? <Check size={18} /> : <Plus size={18} />}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {view === 'table' && hits.length > 0 && (
            <div className="mt-5 hidden overflow-x-auto rounded-2xl bg-white ring-1 ring-slate-200 sm:block">
              <table className="w-full text-sm tabular">
                <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <SortTh label="BTU/hr" active={sort === 'btu'} onClick={() => setSort('btu')} right />
                    <th className="px-3 py-2.5 text-left font-semibold">รุ่น</th>
                    <th className="px-3 py-2.5 text-left font-semibold">ประเภท</th>
                    <th className="px-3 py-2.5 text-left font-semibold">ระบบ</th>
                    <SortTh label="ราคา" active={sort.startsWith('price')} onClick={() => setSort(sort === 'price-asc' ? 'price-desc' : 'price-asc')} right />
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedHits.map((it) => {
                    const added = quote.some((q) => q.key === it.key)
                    return (
                      <tr key={it.key} className="cursor-pointer hover:bg-navy-50/50" onClick={() => setOpen({ s: it.series, key: it.key })}>
                        <td className="px-3 py-2.5 text-right font-semibold text-navy-900">{num(it.btu)}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800">{it.model}</div>
                          <div className="text-xs text-slate-500">{[it.voltage, it.compressor, it.extra].filter(Boolean).join(' · ')}</div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">
                          <div>{categoryById[it.series.category].th}</div>
                          <div className="text-xs text-slate-400">{it.series.name}</div>
                        </td>
                        <td className="px-3 py-2.5 text-xs">
                          <span className={it.series.inverter ? 'font-semibold text-violet-700' : 'text-slate-500'}>{it.series.inverter ? 'Inverter' : 'ธรรมดา'}</span>
                          <span className="text-slate-400"> · {it.series.refrigerant ?? '—'}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right text-base font-bold text-navy-800">{baht(it.price)}</td>
                        <td className="pr-2">
                          <button
                            onClick={(e) => { e.stopPropagation(); addToQuote(it.series, it, it.key) }}
                            className={`rounded-lg p-1.5 ${added ? 'bg-emerald-500 text-white' : 'bg-navy-50 text-navy-700 hover:bg-navy-800 hover:text-white'}`}
                            title="เพิ่มลงใบเสนอราคา"
                          >
                            <Plus size={16} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          <footer className="mt-16 border-t border-slate-200 pt-6 text-xs text-slate-500">
            ข้อมูลจาก “{catalog.meta.source}” · ราคารวม VAT 7% เป็นราคาขายส่งสุทธิถึงตัวแทนจำหน่าย · ราคาอาจเปลี่ยนแปลงได้โดยไม่ต้องแจ้งให้ทราบล่วงหน้า
          </footer>
        </main>
      </div>

      {quote.length > 0 && !open && !quoteOpen && (
        <div className="fixed inset-x-3 bottom-4 z-30 flex items-center gap-3 rounded-2xl bg-navy-900 px-4 py-3 text-white shadow-2xl shadow-navy-900/40 sm:hidden">
          <div className="flex-1">
            <div className="text-[11px] text-navy-200">ใบเสนอราคา · {quote.length} รายการ</div>
            <div className="text-lg font-bold tabular">{baht(quoteTotal)}</div>
          </div>
          <button onClick={() => setQuoteOpen(true)} className="rounded-xl bg-star px-4 py-3 text-sm font-semibold">ดูใบเสนอราคา</button>
        </div>
      )}
      <SeriesDrawer key={open?.s.id} series={open?.s ?? null} highlight={open?.key} onClose={() => setOpen(null)} quote={quote} onAdd={addToQuote}
        onOpenQuote={() => { setOpen(null); setQuoteOpen(true) }} />
      <QuotePanel open={quoteOpen} onClose={() => setQuoteOpen(false)} lines={quote} setLines={setQuote} />
      <InfoDrawer open={infoOpen} onClose={() => setInfoOpen(false)} />
    </div>
  )
}

function CatTab({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      onClick={onClick}
      disabled={!count && !active}
      className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:opacity-35 ${
        active ? 'bg-navy-50 text-navy-800' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
      }`}
    >
      {label}
      <span className={`rounded px-1 text-[10px] tabular ${active ? 'bg-navy-800 text-white' : 'bg-slate-100 text-slate-500'}`}>{count}</span>
    </button>
  )
}

function Stat({ n, t }: { n: string; t: string }) {
  return (
    <div className="rounded-2xl bg-white/10 px-2 py-3 ring-1 ring-white/15">
      <div className="text-xl font-bold">{n}</div>
      <div className="mt-0.5 text-[10px] leading-tight text-navy-100">{t}</div>
    </div>
  )
}

function SortTh({ label, active, onClick, right }: { label: string; active: boolean; onClick: () => void; right?: boolean }) {
  return (
    <th className={`px-3 py-2.5 font-semibold ${right ? 'text-right' : 'text-left'}`}>
      <button onClick={onClick} className={active ? 'text-navy-800' : 'hover:text-slate-800'}>
        {label} {active ? '↕' : ''}
      </button>
    </th>
  )
}

function SeriesCard({ s, rows, onOpen }: { s: Series; rows: Item[]; onOpen: () => void }) {
  const prices = rows.map((r) => r.price).filter((p): p is number => p != null)
  const btus = rows.map((r) => r.btu).filter((p): p is number => p != null)
  const filtered = rows.length !== s.rowCount
  return (
    <button onClick={onOpen} className="group flex flex-col overflow-hidden rounded-2xl bg-white text-left ring-1 ring-slate-200 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-navy-900/5 hover:ring-navy-200">
      <div className="relative aspect-[16/8] overflow-hidden bg-gradient-to-b from-navy-50 to-white">
        <img src={`/${s.image}`} alt={s.name} loading="lazy" className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.03]" />
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="text-base font-bold leading-snug text-navy-900">{s.name}</div>
        <div className="mt-0.5 line-clamp-1 text-xs text-slate-500">{s.descTh}</div>
        <div className="mt-2.5"><SeriesBadges s={s} /></div>
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div>
            <div className="text-[11px] font-medium text-slate-400">{btus.length ? `${kbtu(Math.min(...btus))} – ${kbtu(Math.max(...btus))} BTU` : `${rows.length} รุ่น`}</div>
            <div className="text-lg font-bold text-navy-800 tabular">
              <span className="text-xs font-medium text-slate-400">เริ่ม </span>{baht(Math.min(...prices))}
            </div>
          </div>
          <span className="flex items-center gap-1 rounded-lg bg-navy-50 px-2.5 py-1.5 text-xs font-semibold text-navy-700 transition group-hover:bg-navy-800 group-hover:text-white">
            {filtered ? `${rows.length}/${s.rowCount}` : s.rowCount} รุ่น <ArrowRight size={13} />
          </span>
        </div>
      </div>
    </button>
  )
}
