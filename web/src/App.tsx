import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, Info, LayoutGrid, List, LogOut, ReceiptText, Search, ShieldCheck, ShoppingBag, Store, X, type LucideIcon } from 'lucide-react'
import { useAuth, useIsAdmin } from './auth/AuthProvider'
import type { Item, QuoteDoc, Row, Series } from './types'
import { BTU_RANGES, baht, catalog, categoryById, items, matchItem, num, useLocalState, type Filters } from './lib'
import { Chip, Segmented, StarLogo } from './components/ui'
import { SeriesDrawer } from './components/SeriesDrawer'
import { QuotePanel } from './components/QuotePanel'
import { AdminPanel, usePendingCount } from './components/AdminPanel'
import { copyOf, defaultPricing, emptyCompany, newDoc, nextQuoteNo, normalizeDoc, rebaseOldLines, receiptFrom, sellPrice, shownStatus, totals, uid, withProductNotes, type Pricing } from './quote'
import { deleteQuote, listQuotes, setQuoteStatus, type SavedQuote } from './db'
import { QuotesPage, ReceiptsPage } from './components/DocsPages'
import type { DocKind } from './types'
import { InfoDrawer } from './components/InfoDrawer'
import { SeriesCard, SeriesList } from './components/ProductViews'

type View = 'grid' | 'table'
type Page = 'catalog' | 'quotes' | 'receipts'

export default function App() {
  const [f, setF] = useState<Filters>({ q: '', category: null, btu: null, inverter: 'all', voltage: 'all' })
  const [view, setView] = useLocalState<View>('view', 'grid')
  const [open, setOpen] = useState<{ s: Series; key?: string } | null>(null)
  const [rawDoc, setRawDoc] = useLocalState<QuoteDoc>('quote.doc', newDoc('', emptyCompany.defaultNotes))
  // every update works on the normalized draft (older drafts are converted on the way)
  const setDoc = useCallback((f: (d: QuoteDoc) => QuoteDoc) => setRawDoc((d) => f(normalizeDoc(d))), [setRawDoc])
  // drafts saved by older versions lack newer fields (document type, copies…)
  const doc = useMemo(() => normalizeDoc(rawDoc), [rawDoc])
  useEffect(() => {
    // only the working draft — saved documents keep the prices they were issued with
    const lines = rebaseOldLines(normalizeDoc(rawDoc).lines)
    if (lines) setDoc((d) => ({ ...d, lines }))
    else if (!rawDoc.vatIncluded) setDoc((d) => d)
  }, [rawDoc, setDoc])
  useEffect(() => {
    // conditions from the price book go straight into the editable notes
    if (withProductNotes(normalizeDoc(rawDoc))) setDoc((d) => withProductNotes(d) ?? d)
  }, [rawDoc, setDoc])
  const [quoteId, setQuoteId] = useLocalState<string | null>('quote.id', null)
  const [pricing] = useLocalState<Pricing>('pref.pricing', defaultPricing)
  const quote = doc.lines
  const [quoteOpen, setQuoteOpen] = useState(false)
  const isAdmin = useIsAdmin()
  const [adminOpen, setAdminOpen] = useState(false)
  const [pending, refreshPending] = usePendingCount(isAdmin)
  const [infoOpen, setInfoOpen] = useState(false)
  const [page, setPage] = useLocalState<Page>('page', 'catalog')

  /* ── saved documents (list pages) ── */
  const [saved, setSaved] = useState<SavedQuote[]>([])
  const [listLoading, setListLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const reload = useCallback(() => {
    setListLoading(true)
    listQuotes()
      .then((qs) => { setSaved(qs); setListError(null) })
      .catch((e) => setListError((e as Error).message))
      .finally(() => setListLoading(false))
  }, [])
  useEffect(() => { reload() }, [reload])
  const closeQuote = useCallback(() => { setQuoteOpen(false); reload() }, [reload])
  const numberFor = (kind: DocKind) => nextQuoteNo(saved.map((q) => q.quote_no), kind)
  const draftOk = () => !doc.lines.length || !!quoteId || window.confirm('ใบที่กำลังทำอยู่ยังไม่ได้บันทึก จะเปิดใบอื่นแทนเลยไหม?')
  const startDoc = (next: QuoteDoc, id: string | null) => {
    setDoc(() => next)
    setQuoteId(id)
    setQuoteOpen(true)
  }
  const docActions = {
    onOpen: (q: SavedQuote) => draftOk() && startDoc(normalizeDoc(q.doc), q.id),
    onCopy: (q: SavedQuote) => { const d = normalizeDoc(q.doc); if (draftOk()) startDoc(copyOf(d, numberFor(d.kind)), null) },
    onDelete: async (q: SavedQuote) => {
      if (!window.confirm(`ลบ ${q.quote_no}${q.customer ? ` (${q.customer})` : ''} ? ลบแล้วกู้คืนไม่ได้`)) return
      try {
        await deleteQuote(q.id)
        if (q.id === quoteId) setQuoteId(null)
        // the quotation of a deleted receipt goes back to draft (unless another receipt still refers to it)
        const src = q.doc.sourceId
        if (q.doc.kind === 'receipt' && src && !saved.some((x) => x.id !== q.id && x.doc.sourceId === src)) await setQuoteStatus(src, 'draft')
      } catch (e) { window.alert((e as Error).message) }
      reload()
    },
  }
  const newOf = (kind: DocKind) => draftOk() && startDoc(newDoc(numberFor(kind), '', kind), null)
  const issueReceipt = (q: SavedQuote) => draftOk() && startDoc(receiptFrom(normalizeDoc(q.doc), numberFor('receipt'), q.id), null)
  const cancelQuote = async (q: SavedQuote) => {
    if (!window.confirm(`ยกเลิกใบเสนอราคา ${q.quote_no}?`)) return
    try { await setQuoteStatus(q.id, 'cancelled') } catch (e) { window.alert((e as Error).message) }
    reload()
  }
  const openDrafts = saved.filter((q) => q.doc.kind === 'quotation' && shownStatus(q.doc) === 'draft').length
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
  const inQuote = useMemo(() => new Set(quote.map((l) => l.ref ?? '')), [quote])

  const catCount = useMemo(() => {
    const m: Record<string, number> = {}
    for (const it of items.filter((it) => matchItem(it, { ...f, category: null }))) m[it.series.category] = (m[it.series.category] ?? 0) + 1
    return m
  }, [f])

  /** Adding the same catalog row again bumps its quantity; use “ทำซ้ำ” in the editor for a separate line. */
  const addToQuote = (s: Series, r: Row, key: string) =>
    setDoc((d) => {
      if (d.lines.some((l) => l.ref === key))
        return { ...d, lines: d.lines.map((l) => (l.ref === key ? { ...l, qty: l.qty + 1 } : l)) }
      const cat = categoryById[s.category]
      const title = `${s.category === 'others' ? s.descTh || s.name : `แอร์${cat.th}`} STAR-AIRE${s.inverter ? ' Inverter' : ''}${r.btu ? ` ${num(r.btu)} BTU` : ''}`
      const spec = [s.refrigerant && `น้ำยา ${s.refrigerant}`, s.descTh.includes('เบอร์') && 'ฉลากเบอร์ 5', r.voltage, r.compressor].filter(Boolean).join(' · ')
      const desc = [`รุ่น ${r.model ?? s.name}`, spec].filter(Boolean).join('\n')
      return {
        ...d,
        lines: [...d.lines, { key: uid(), ref: key, seriesId: s.id, model: r.model ?? s.name, btu: r.btu, title, desc, qty: 1, unit: 'ชุด', list: r.price ?? 0, price: sellPrice(r.price ?? 0, { ...defaultPricing, ...pricing }), discount: 0, discountType: 'percent' }],
      }
    })
  const quoteQty = quote.reduce((a, l) => a + l.qty, 0)
  const quoteTotal = totals(doc).grand
  const anyFilter = f.q || f.btu || f.inverter !== 'all' || f.voltage !== 'all'

  const nav: { id: Page; label: string; icon: LucideIcon; badge?: number }[] = [
    { id: 'catalog', label: 'แคตตาล็อก & ราคา', icon: Store },
    { id: 'quotes', label: 'ใบเสนอราคา', icon: FileText, badge: openDrafts },
    { id: 'receipts', label: 'ใบเสร็จรับเงิน', icon: ReceiptText },
  ]

  return (
    <div className="lg:pl-60">
      {/* ── Sidebar (desktop) ── */}
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="px-5 py-4"><StarLogo /></div>
        <nav className="flex-1 space-y-1 px-3">
          {nav.map((n) => (
            <button key={n.id} onClick={() => setPage(n.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${page === n.id ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
              <n.icon size={18} /> <span className="flex-1 text-left">{n.label}</span>
              {!!n.badge && <span className={`rounded-full px-1.5 text-[11px] tabular ${page === n.id ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{n.badge}</span>}
            </button>
          ))}
          <button onClick={() => setQuoteOpen(true)} className="mt-3 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-50">
            <ShoppingBag size={18} /> <span className="flex-1 text-left">ใบที่กำลังทำ</span>
            {quoteQty > 0 && <span className="rounded-full bg-star px-1.5 text-[11px] font-bold text-white tabular">{quoteQty}</span>}
          </button>
        </nav>
        <div className="space-y-1 border-t border-slate-100 px-3 py-3">
          {isAdmin && (
            <button onClick={() => setAdminOpen(true)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
              <ShieldCheck size={17} /> <span className="flex-1 text-left">สมาชิก</span>
              {pending > 0 && <span className="rounded-full bg-star px-1.5 text-[11px] font-bold text-white">{pending}</span>}
            </button>
          )}
          <button onClick={() => setInfoOpen(true)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            <Info size={17} /> ข้อมูลตัวแทน
          </button>
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            <LogOut size={17} /> <span className="min-w-0 flex-1 truncate text-left">ออกจากระบบ<span className="block truncate text-[11px] font-normal text-slate-400">{session?.user.email}</span></span>
          </button>
        </div>
      </aside>

      {/* ── Bottom tabs (mobile) ── */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        {nav.map((n) => (
          <button key={n.id} onClick={() => setPage(n.id)} className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${page === n.id ? 'text-navy-800' : 'text-slate-400'}`}>
            <n.icon size={20} /> {n.label.replace(' & ราคา', '')}
            {!!n.badge && <span className="absolute right-[30%] top-1 rounded-full bg-star px-1 text-[10px] text-white">{n.badge}</span>}
          </button>
        ))}
      </nav>

      {page === 'quotes' && (
        <main className="no-print mx-auto max-w-6xl px-4 pb-24 pt-6 lg:px-8">
          <QuotesPage saved={saved} loading={listLoading} error={listError} reload={reload} onNew={() => newOf('quotation')}
            {...docActions} onReceipt={issueReceipt} onCancel={cancelQuote} />
        </main>
      )}
      {page === 'receipts' && (
        <main className="no-print mx-auto max-w-6xl px-4 pb-24 pt-6 lg:px-8">
          <ReceiptsPage saved={saved} loading={listLoading} error={listError} reload={reload} onNew={() => newOf('receipt')} {...docActions} />
        </main>
      )}

      <div className={`${quoteOpen ? 'no-print' : ''} ${page === 'catalog' ? '' : 'hidden'}`}>
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-3">
            <StarLogo className="lg:hidden" />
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
            {isAdmin && (
              <button onClick={() => setAdminOpen(true)} className="relative ml-auto flex lg:hidden items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:px-3">
                <ShieldCheck size={16} /> <span className="hidden sm:inline">สมาชิก</span>
                {pending > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-star px-1 text-[11px] font-bold text-white">{pending}</span>}
              </button>
            )}
            <button onClick={() => setInfoOpen(true)} className={`${isAdmin ? '' : 'ml-auto '} flex items-center gap-1.5 rounded-xl px-2 py-2 lg:hidden text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:px-3`}>
              <Info size={16} /> <span className="hidden sm:inline">ข้อมูลตัวแทน</span>
            </button>
            <button onClick={() => setQuoteOpen(true)} className="relative flex items-center gap-1.5 rounded-xl bg-navy-800 lg:ml-auto px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900">
              <ShoppingBag size={16} /> <span className="hidden sm:inline">ใบเสนอราคา</span>
              {quoteQty > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-star px-1 text-[11px] font-bold">{quoteQty}</span>
              )}
            </button>
            <button onClick={logout} title={`ออกจากระบบ (${session?.user.email ?? ''})`} aria-label="ออกจากระบบ" className="rounded-xl p-2 lg:hidden text-slate-500 hover:bg-slate-100 hover:text-slate-800">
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
              <span className="mr-1 whitespace-nowrap text-xs font-semibold text-slate-500">ขนาด BTU</span>
              {BTU_RANGES.map((r) => (
                <Chip key={r.id} active={f.btu === r.id} onClick={() => set({ btu: f.btu === r.id ? null : r.id })}>{r.label}</Chip>
              ))}
            </div>
            <div className="hidden h-5 w-px bg-slate-200 sm:block" />
            <Segmented value={f.inverter} onChange={(v) => set({ inverter: v })} options={[{ value: 'all', label: 'ทุกระบบ' }, { value: 'inv', label: 'Inverter' }, { value: 'fixed', label: 'ธรรมดา' }]} />
            <Segmented value={f.voltage} onChange={(v) => set({ voltage: v })} options={[{ value: 'all', label: 'ทุกไฟ' }, { value: '220', label: '220V' }, { value: '380', label: '380V' }]} />
            <div className="ml-auto flex items-center gap-2">
              <span className="text-xs text-slate-500 tabular">พบ {hits.length} รุ่น · <span className="font-semibold">ราคาส่งรวม VAT</span></span>
              {anyFilter && (
                <button onClick={() => setF({ q: '', category: f.category, btu: null, inverter: 'all', voltage: 'all' })} className="text-xs font-semibold text-star hover:underline">ล้างตัวกรอง</button>
              )}
              <div className="flex rounded-lg bg-slate-100 p-0.5" role="group" aria-label="รูปแบบการแสดงผล">
                {([['grid', LayoutGrid, 'แบบการ์ด'], ['table', List, 'แบบรายการ']] as const).map(([v, Icon, label]) => (
                  <button key={v} onClick={() => setView(v)} title={label} aria-label={label} aria-pressed={view === v}
                    className={`rounded-md p-1.5 transition ${view === v ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-400 hover:text-slate-700'}`}>
                    <Icon size={18} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {hits.length === 0 && (
            <div className="mt-16 text-center text-slate-500">
              <div className="text-lg font-semibold text-slate-700">ไม่พบรุ่นที่ตรงกับเงื่อนไข</div>
              <div className="mt-1 text-sm">ลองลดตัวกรอง หรือค้นหาด้วยคำอื่น</div>
            </div>
          )}

          {(f.category ? [f.category] : catalog.categories.map((c) => c.id)).map((cid) => {
            const group = hitSeries.filter((x) => x.s.category === cid)
            if (!group.length) return null
            const c = categoryById[cid]
            return (
              <section key={cid} className="mt-8">
                <div className="mb-3 flex items-baseline gap-3">
                  <h2 className="text-lg font-bold text-navy-900">{c.th}</h2>
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{c.en}</span>
                </div>
                {view === 'grid' ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {group.map(({ s, rows }) => (
                      <SeriesCard key={s.id} s={s} rows={rows} inQuote={inQuote} onOpen={() => setOpen({ s })} onAdd={addToQuote} />
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {group.map(({ s, rows }) => (
                      <SeriesList key={s.id} s={s} rows={rows} inQuote={inQuote} onOpen={(key) => setOpen({ s, key })} onAdd={addToQuote} />
                    ))}
                  </div>
                )}
              </section>
            )
          })}

          <footer className="mt-16 border-t border-slate-200 pt-6 text-xs text-slate-500">
            ข้อมูลจาก “{catalog.meta.source}” · ราคารวม VAT 7% เป็นราคาขายส่งสุทธิถึงตัวแทนจำหน่าย · ราคาอาจเปลี่ยนแปลงได้โดยไม่ต้องแจ้งให้ทราบล่วงหน้า
          </footer>
        </main>
      </div>

      {quote.length > 0 && !open && !quoteOpen && page === 'catalog' && (
        <div className="fixed inset-x-3 bottom-20 z-30 flex items-center gap-3 rounded-2xl bg-navy-900 px-4 py-3 text-white shadow-2xl shadow-navy-900/40 sm:hidden">
          <div className="flex-1">
            <div className="text-[11px] text-navy-200">ใบเสนอราคา · {quote.length} รายการ</div>
            <div className="text-lg font-bold tabular">{baht(quoteTotal)}</div>
          </div>
          <button onClick={() => setQuoteOpen(true)} className="rounded-xl bg-star px-4 py-3 text-sm font-semibold">ดูใบเสนอราคา</button>
        </div>
      )}
      <SeriesDrawer key={open?.s.id} series={open?.s ?? null} highlight={open?.key} onClose={() => setOpen(null)} quote={quote} onAdd={addToQuote}
        onOpenQuote={() => { setOpen(null); setQuoteOpen(true) }} />
      <QuotePanel open={quoteOpen} onClose={closeQuote} doc={doc} setDoc={setDoc} quoteId={quoteId} setQuoteId={setQuoteId} />
      <AdminPanel open={adminOpen} onClose={() => { setAdminOpen(false); refreshPending() }} />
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
