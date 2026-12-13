import { useCallback, useEffect, useMemo, useState } from 'react'
import { ClipboardList, FileSpreadsheet, FileText, HandCoins, HardHat, Info, LayoutDashboard, Wallet, LayoutGrid, List, LogOut, ReceiptText, UserRoundPen, Search, ShieldCheck, ShoppingBag, Store, Users, X, type LucideIcon } from 'lucide-react'
import { useAuth, useRoles } from './auth/AuthProvider'
import type { Item, QuoteDoc, Row, Series } from './types'
import { BTU_RANGES, baht, btuText, catalog, categoryById, isKit, items, matchItem, num, useLocalState, type Filters } from './lib'
import { Chip, Segmented, StarLogo } from './components/ui'
import { SeriesDrawer } from './components/SeriesDrawer'
import { DocView, QuotePanel, svcLine, useCompany } from './components/QuotePanel'
import { AccountDialog } from './components/Account'
import { SplitDialog } from './components/SplitDialog'
import { Dashboard } from './components/Dashboard'
import { DealerPricesPage, useDealerPrices } from './components/DealerPrices'
import { AdminPanel, usePendingCount } from './components/AdminPanel'
import { copyOf, defaultPricing, BILL_STATE, billState, invoiceFrom, issuedFrom, lineNet, money, newDoc, partFrom, receiptOf, settled, normalizeDoc, pricingFor, rebaseOldLines, receiptFrom, sellPrice, shownStatus, totals, uid, type Pricing } from './quote'
import { deleteQuote, listMembers, listQuotes, setQuoteStatus, type SavedQuote } from './db'
import { CustomersPage, customerOf, useCustomers } from './components/Customers'
import { JobEditor, JobsPage, JobsSummary, MyJobsPage, PartnersPage, useJobsData } from './components/Jobs'
import { customerSnapshot, itemsText, saveJob, svcTitle, type Job, type JobInput, type JobKind } from './jobs'
import { InvoicesPage, QuotesPage, ReceiptsPage, type Filter } from './components/DocsPages'
import type { DocKind } from './types'
import { InfoDrawer } from './components/InfoDrawer'
import { SeriesCard, SeriesList } from './components/ProductViews'

type View = 'grid' | 'table'
type Page = 'dashboard' | 'catalog' | 'quotes' | 'invoices' | 'receipts' | 'customers' | 'jobs' | 'myjobs' | 'dealer' | 'partners'
const PAGES: Page[] = ['dashboard', 'catalog', 'quotes', 'invoices', 'receipts', 'customers', 'jobs', 'myjobs', 'dealer', 'partners']
const pageFromHash = () => { const h = window.location.hash.slice(1) as Page; return PAGES.includes(h) ? h : null }
/** Screens shown over the page: the unsaved document, or a saved one (view / edit) or a new receipt. */
type Screen = { t: 'draft' } | { t: 'doc'; id: string | null; doc: QuoteDoc; editing: boolean; owner?: string; jobId?: string }

export default function App() {
  const [f, setF] = useState<Filters>({ q: '', category: null, btu: null, inverter: 'all', voltage: 'all' })
  const [view, setView] = useLocalState<View>('view', 'grid')
  const [open, setOpen] = useState<{ s: Series; key?: string } | null>(null)
  const [rawDoc, setRawDoc] = useLocalState<QuoteDoc>('quote.doc', newDoc(''))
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
  const [pricing] = useLocalState<Pricing>('pref.pricing', defaultPricing)
  const quote = doc.lines
  const { isAdmin, isPartner } = useRoles()
  const [adminOpen, setAdminOpen] = useState(false)
  const [pending, refreshPending] = usePendingCount(isAdmin)
  const [infoOpen, setInfoOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const co = useCompany()
  const dp = useDealerPrices(true, isAdmin)
  const cs = useCustomers(true)
  const jd = useJobsData(true)
  // the job editor (create / edit), over any page
  const [jobEdit, setJobEdit] = useState<{ job: Job | null; preset?: JobInput } | null>(null)
  // admins: names of the people who make documents / look after customers
  const [owners, setOwners] = useState<Record<string, string>>({})
  // real names only (never an e-mail): printed under the issuer's signature
  const [names, setNames] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!isAdmin) return
    listMembers()
      .then((ms) => { setNames(Object.fromEntries(ms.filter((m) => m.full_name).map((m) => [m.user_id, m.full_name]))); return ms })
      .then((ms) => setOwners(Object.fromEntries(ms.filter((m) => m.status === 'approved' && (m.role === 'admin' || m.is_sale !== false)).map((m) => [m.user_id, m.full_name || m.email]))))
      .catch(() => {})
  }, [isAdmin])

  useEffect(() => {
    // older versions kept an opened saved document in the draft slot: that draft is already saved
    if (localStorage.getItem('quote.id') && localStorage.getItem('quote.id') !== 'null') setDoc(() => newDoc('', '', 'quotation'))
    localStorage.removeItem('quote.id')
  }, [setDoc])

  /* ── pages + screens on top of them, both in the browser history (the back button works) ── */
  const [page, setPageState] = useState<Page>(() => pageFromHash() ?? 'dashboard')
  const [stack, setStack] = useState<Screen[]>([])
  const [quotesFilter, setQuotesFilter] = useState<Filter>('all')
  const top = stack[stack.length - 1]
  useEffect(() => {
    history.replaceState({ page, depth: 0 }, '', `#${page}`)
    const onPop = (e: PopStateEvent) => {
      const st = e.state as { page?: Page; depth?: number } | null
      setPageState(st?.page ?? pageFromHash() ?? 'dashboard')
      setStack((s) => s.slice(0, Math.min(s.length, st?.depth ?? 0)))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const go = (p: Page, filter: Filter = 'all') => {
    setQuotesFilter(filter)
    setStack([])
    setPageState(p)
    history.pushState({ page: p, depth: 0 }, '', `#${p}`)
    window.scrollTo(0, 0)
  }
  const push = (x: Screen) => {
    const next = [...stack, x]
    setStack(next)
    history.pushState({ page, depth: next.length }, '', `#${page}`)
  }
  const replaceTop = (x: Screen) => setStack((s) => [...s.slice(0, -1), x])
  const back = useCallback(() => history.back(), [])

  /* ── saved documents ── */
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
  const existingNos = useMemo(() => saved.map((q) => q.quote_no), [saved])

  const viewOf = (id: string, d: QuoteDoc): Screen => ({ t: 'doc', id, doc: d, editing: false })
  /** The unsaved document (filled from the catalog) is replaced only after asking. */
  const replaceDraftOk = () => !doc.lines.length || window.confirm('มีใบที่ยังไม่ได้สร้างค้างอยู่ จะแทนที่ด้วยใบนี้เลยไหม?')
  const openDraft = () => push({ t: 'draft' })
  const newOf = (kind: DocKind) => {
    if (doc.kind !== kind || !doc.lines.length) {
      if (!replaceDraftOk()) return
      setDoc(() => newDoc('', '', kind))
    }
    openDraft()
  }
  /** A confirmed (or already billed) quotation is fixed: its jobs and bills were made from it. */
  const lockedQuote = (d: QuoteDoc) => d.kind === 'quotation' && (d.status === 'confirmed' || d.status === 'approved')
  const docActions = {
    onOpen: (q: SavedQuote) => push(viewOf(q.id, normalizeDoc(q.doc))),
    onEdit: (q: SavedQuote) => {
      if (lockedQuote(q.doc)) return window.alert('ใบเสนอราคานี้ยืนยันแล้ว — กด “กลับเป็นร่าง” ก่อนจึงจะแก้ไขได้')
      push({ t: 'doc', id: q.id, doc: normalizeDoc(q.doc), editing: true })
    },
    onCopy: (q: SavedQuote) => {
      if (!replaceDraftOk()) return
      setDoc(() => copyOf(normalizeDoc(q.doc), ''))
      openDraft()
    },
    onDelete: async (q: SavedQuote) => {
      if (!window.confirm(`ลบ ${q.quote_no}${q.customer ? ` (${q.customer})` : ''} ? ลบแล้วกู้คืนไม่ได้`)) return
      try {
        await deleteQuote(q.id)
        // the jobs opened by a deleted quotation go with it
        if (q.doc.kind === 'quotation') { await cancelJobs(openJobsOf(q.id), 'ลบใบเสนอราคา'); jd.reload() }
        // the quotation of a deleted receipt is approved only while its other receipts still cover it
        const src = q.doc.sourceId
        const sq = src ? saved.find((x) => x.id === src) : undefined
        if (q.doc.kind === 'receipt' && sq) await setQuoteStatus(sq.id, settled(sq.total, issuedFrom(saved, sq.id, 'receipt').filter((x) => x.id !== q.id).reduce((a, x) => a + x.total, 0)) ? 'approved' : 'confirmed')
      } catch (e) { window.alert((e as Error).message) }
      reload()
    },
  }
  const { session, member, signOut } = useAuth()
  const me = session?.user.id ?? ''
  /** the receipt belongs to whoever made the quotation (an admin may issue it for a sale) */
  const issueReceipt = (id: string, d: QuoteDoc) => {
    if (d.kind !== 'invoice') return setSplit({ id, d, kind: 'receipt' })
    // a billing note has one receipt, for its amount (it counts towards the quotation behind it)
    const done = receiptOf(saved, d)
    if (done) return push(viewOf(done.id, normalizeDoc(done.doc)))
    const owner = saved.find((x) => x.id === id)?.user_id
    push({ t: 'doc', id: null, doc: receiptFrom(d, '', d.sourceId), editing: true, owner: owner && owner !== me ? owner : undefined })
  }
  // a quotation may be billed and paid in parts: ask how much goes on this document
  const [split, setSplit] = useState<{ id: string; d: QuoteDoc; kind: 'invoice' | 'receipt' } | null>(null)
  const totalOfQuote = (id: string, d: QuoteDoc) => saved.find((x) => x.id === id)?.total ?? totals(d).grand
  const issuePart = (amount: number, whole: boolean) => {
    if (!split) return
    const { id, d, kind } = split
    const n = issuedFrom(saved, id, kind).length
    const owner = saved.find((x) => x.id === id)?.user_id
    const left = totalOfQuote(id, d) - issuedFrom(saved, id, kind).reduce((a, x) => a + x.total, 0)
    const next = whole ? (kind === 'receipt' ? receiptFrom(d, '', id) : invoiceFrom(d, '', id)) : partFrom(d, kind, id, amount, n + 1, n > 0 && amount >= left - 0.01)
    setSplit(null)
    push({ t: 'doc', id: null, doc: next, editing: true, owner: owner && owner !== me ? owner : undefined })
  }
  /** From the customer page: put this customer on the unsaved quotation (keeping its lines). */
  const quoteFor = (c: Parameters<typeof customerOf>[0]) => {
    if (doc.customer.name && doc.customerId !== c.id && doc.lines.length && !window.confirm(`ใบที่ยังไม่ได้สร้างมีลูกค้า “${doc.customer.name}” อยู่ — เปลี่ยนเป็น “${c.name}”?`)) return
    setDoc((d) => ({ ...(d.kind === 'quotation' ? d : newDoc('', '', 'quotation')), customer: customerOf(c), customerId: c.id }))
    openDraft()
  }
  /** A confirmed quotation billed or paid in part: how far it has got. */
  const partTag = (id: string) => {
    const sum = (k: 'invoice' | 'receipt') => issuedFrom(saved, id, k).reduce((a, x) => a + x.total, 0)
    const paid = sum('receipt'), billed = sum('invoice')
    return paid || billed ? { th: paid ? `รับแล้ว ${money(paid)}` : `วางบิลแล้ว ${money(billed)}`, cls: 'bg-slate-100 text-slate-600' } : undefined
  }
  /** For the receipt being edited: what its quotation still owes without it, and (first receipt only) the lines to register as the customer's units. */
  const sourceOf = (x: Screen) => {
    if (x.t !== 'doc' || x.doc.kind === 'quotation' || !x.doc.sourceId) return {}
    const kind = x.doc.kind
    const q = saved.find((s) => s.id === x.doc.sourceId)
    if (!q || q.doc.kind !== 'quotation') return {}
    const others = issuedFrom(saved, q.id, kind).filter((r) => r.id !== x.id)
    return {
      sourceLeft: Math.round((q.total - others.reduce((a, r) => a + r.total, 0)) * 100) / 100,
      unitLines: kind === 'receipt' && !x.id && !others.length && !x.doc.lines.some((l) => l.ref) ? normalizeDoc(q.doc).lines : undefined,
    }
  }
  const issuerName = (owner?: string) => (!owner || owner === me ? member?.full_name : names[owner]) || undefined
  const issuerOf = (id: string | null) => (id ? saved.find((x) => x.id === id)?.user_id : undefined)
  /**
   * From a quotation or receipt: a service job. Its service lines say what kind (one job per kind, the next kind on the
   * next click); without service lines it is the installation of the air-cons the receipt sold.
   */
  const installJob = (id: string, d: QuoteDoc) => {
    const units = jd.units.filter((u) => u.receipt_id === id)
    // a receipt has the customer's registered units; a quotation only its air-con lines
    const unitItems = units.length
      ? units.map((u) => ({ unitId: u.id, title: u.title, category: u.category, btu: u.btu, qty: 1 }))
      : d.lines.filter((l) => !l.svc && l.btu != null && !isKit(l.seriesId)).map((l) => ({
          title: l.model || l.title, category: catalog.series.find((x) => x.id === l.seriesId)?.category ?? '', btu: l.btu ?? null, qty: Math.max(1, Math.round(l.qty)),
        }))
    const svc = d.lines.filter((l) => l.svc)
    const made = new Set(jd.jobs.filter((j) => j.receipt_id === id && j.status !== 'cancelled').map((j) => j.kind))
    const kind = (svc.find((l) => !made.has(l.svc!.kind as JobKind)) ?? svc[0])?.svc?.kind as JobKind | undefined
    if (!kind) return setJobEdit({ job: null, preset: { kind: 'install', customer_id: d.customerId || null, receipt_id: id, items: unitItems } })
    const lines = svc.filter((l) => l.svc!.kind === kind)
    setJobEdit({ job: null, preset: {
      kind, customer_id: d.customerId || null, receipt_id: id,
      price: Math.round(lines.reduce((a, l) => a + lineNet(l), 0) * 100) / 100,
      items: kind === 'install' && unitItems.length ? unitItems
        : lines.map((l) => ({ title: 'แอร์', category: l.svc!.category, btu: l.svc!.btu, qty: Math.max(1, Math.round(l.qty)) })),
    } })
  }
  /** The documents behind a job: `receipt_id` holds the quotation or receipt the job was made from. */
  const jobLink = (j: Job | null) => {
    const src = j?.receipt_id ? saved.find((x) => x.id === j.receipt_id) : undefined
    if (!j?.receipt_id) return {}
    if (src?.doc.kind !== 'quotation') return { receiptId: j.receipt_id }
    return { quote: { id: src.id, no: src.doc.no }, receiptId: saved.find((x) => x.doc.kind === 'receipt' && x.doc.sourceId === src.id)?.id }
  }
  /** Due for cleaning: an unsaved quotation for this customer with the cleaning of their air-cons. */
  const quoteForJob = async (p: JobInput) => {
    const c = cs.list.find((x) => x.id === p.customer_id)
    if (!c) return
    if (doc.lines.length && !window.confirm(`ใบที่ยังไม่ได้สร้างมีรายการอยู่ — เริ่มใบเสนอราคาใหม่สำหรับ “${c.name}”?`)) return
    const groups = new Map<string, { category: string; btu: number | null; qty: number }>()
    for (const u of jd.units.filter((x) => x.customer_id === c.id)) {
      const k = `${u.category}|${u.btu ?? ''}`
      groups.set(k, { category: u.category, btu: u.btu, qty: (groups.get(k)?.qty ?? 0) + 1 })
    }
    const list = groups.size ? [...groups.values()] : [{ category: '', btu: null, qty: 1 }]
    const lines = await Promise.all(list.map((g) => svcLine(p.kind ?? 'clean', g.category, g.btu, g.qty, true)))
    setDoc(() => ({ ...newDoc('', '', 'quotation'), customer: customerOf(c), customerId: c.id, lines }))
    openDraft()
  }
  /** From a job: the receipt for its service charge (linked back to the job once it is created). */
  const receiptForJob = (j: Job) => {
    // a job made from a quotation is billed with that quotation
    const q = jobLink(j).quote && saved.find((x) => x.id === j.receipt_id)
    if (q) { setJobEdit(null); return issueReceipt(q.id, q.doc) }
    const c = cs.list.find((x) => x.id === j.customer_id)
    const first = j.items[0]
    const d: QuoteDoc = {
      ...newDoc('', '', 'receipt'),
      customer: c ? customerOf(c) : { code: '', name: j.customer_name, taxId: '', branch: '', address: j.address, contact: j.contact, phone: j.phone, email: '' },
      customerId: c?.id ?? '',
      paidBy: j.pay_method === 'onsite' ? 'เงินสด' : 'โอนเงิน',
      lines: [{
        key: uid(), seriesId: 'svc', svc: { kind: j.kind, category: first?.category ?? '', btu: first?.btu ?? null }, btu: null,
        title: svcTitle(j.kind), desc: itemsText(j.items),
        qty: 1, unit: 'งาน', price: j.price, discount: 0, discountType: 'percent',
      }],
    }
    setJobEdit(null)
    push({ t: 'doc', id: null, doc: d, editing: true, owner: j.sale_id && j.sale_id !== me ? j.sale_id : undefined, jobId: j.id })
  }
  const ownerName = isAdmin ? (q: SavedQuote) => (q.user_id && q.user_id !== me ? owners[q.user_id] ?? 'เซลส์' : null) : undefined
  /** draft ⇄ confirmed. Only a confirmed quotation can be billed (billing note, receipt) or turned into a job. */
  const setConfirmed = async (id: string, on: boolean) => {
    const q = saved.find((x) => x.id === id)
    const open = openJobsOf(id)
    if (!on && (issuedFrom(saved, id, 'invoice').length || issuedFrom(saved, id, 'receipt').length)) { window.alert('ใบนี้ออกใบวางบิลหรือใบเสร็จไปแล้ว — ลบใบเหล่านั้นก่อนจึงจะกลับเป็นร่างได้'); return false }
    if (!on && open.length && !window.confirm(`กลับเป็นร่าง? งานบริการ ${open.length} งานที่สร้างจากใบนี้จะถูกยกเลิกด้วย`)) return false
    try {
      await setQuoteStatus(id, on ? 'confirmed' : 'draft')
      if (on && q) await makeJobs(id, normalizeDoc(q.doc), q.user_id)
      else await cancelJobs(open, 'ใบเสนอราคากลับเป็นร่าง')
    } catch (e) { window.alert((e as Error).message); reload(); jd.reload(); return false }
    reload()
    jd.reload()
    return true
  }
  /** Jobs made from a quotation that are still to be done. */
  const openJobsOf = (id: string) => jd.jobs.filter((j) => j.receipt_id === id && j.status !== 'done' && j.status !== 'cancelled')
  const jobLog = (action: string, note: string) => ({ at: new Date().toISOString(), by: me, action, note })
  const cancelJobs = async (jobs: Job[], note: string) => {
    for (const j of jobs) await saveJob({ status: 'cancelled', log: [...j.log, jobLog('cancel', note)] }, j.id)
  }
  /** Confirming a quotation opens its service jobs: one per kind of service line, waiting for a date and a technician. */
  const makeJobs = async (id: string, d: QuoteDoc, owner?: string | null) => {
    const svc = d.lines.filter((l) => l.svc)
    const made = new Set(jd.jobs.filter((j) => j.receipt_id === id && j.status !== 'cancelled').map((j) => j.kind))
    const c = cs.list.find((x) => x.id === d.customerId)
    const airs = d.lines.filter((l) => !l.svc && l.btu != null && !isKit(l.seriesId)).map((l) => ({
      title: l.model || l.title, category: catalog.series.find((x) => x.id === l.seriesId)?.category ?? '', btu: l.btu ?? null, qty: Math.max(1, Math.round(l.qty)),
    }))
    for (const kind of [...new Set(svc.map((l) => l.svc!.kind as JobKind))]) {
      if (made.has(kind)) continue
      const lines = svc.filter((l) => l.svc!.kind === kind)
      await saveJob({
        kind, status: 'new', customer_id: d.customerId || null, receipt_id: id, sale_id: c?.ownerId ?? owner ?? me,
        ...(c ? customerSnapshot(c) : { customer_name: d.customer.name, address: d.customer.address, contact: d.customer.contact, phone: d.customer.phone }),
        price: Math.round(lines.reduce((a, l) => a + lineNet(l), 0) * 100) / 100,
        items: kind === 'install' && airs.length ? airs
          : lines.map((l) => ({ title: 'แอร์', category: l.svc!.category, btu: l.svc!.btu, qty: Math.max(1, Math.round(l.qty)) })),
        log: [jobLog('create', `จากใบเสนอราคา ${d.no}`)],
      }, null)
    }
  }
  const issueInvoice = (id: string, d: QuoteDoc) => setSplit({ id, d, kind: 'invoice' })
  const cancelQuote = async (id: string, no: string) => {
    const open = openJobsOf(id)
    if (!window.confirm(`ยกเลิกใบเสนอราคา ${no}?${open.length ? ` งานบริการ ${open.length} งานที่สร้างจากใบนี้จะถูกยกเลิกด้วย` : ''}`)) return false
    try { await setQuoteStatus(id, 'cancelled'); await cancelJobs(open, 'ยกเลิกใบเสนอราคา') } catch (e) { window.alert((e as Error).message); return false }
    reload()
    jd.reload()
    return true
  }

  /** After “สร้าง…” or “บันทึกการแก้ไข”: show the document. */
  const afterSave = (from: Screen, id: string, d: QuoteDoc) => {
    reload()
    // a receipt issued from a job is linked to it
    if (from.t === 'doc' && from.jobId && !from.id) saveJob({ receipt_id: id }, from.jobId).then(() => jd.reload(), () => {})
    if (from.t === 'draft') {
      setDoc(() => newDoc('', '', 'quotation'))
      return replaceTop(viewOf(id, d))
    }
    const below = stack[stack.length - 2]
    if (from.t === 'doc' && from.id && below?.t === 'doc' && below.id === id) {
      // edited from the document view: update it and go back to it
      setStack((s) => [...s.slice(0, -2), viewOf(id, d)])
      return history.back()
    }
    // a receipt may complete its quotation: refresh that view if it is underneath
    setStack((s) => [
      ...s.slice(0, -1).map((x) => (x.t === 'doc' && x.id && x.id === d.sourceId && d.kind === 'receipt' ? { ...x, doc: { ...x.doc, status: settled(totalOfQuote(x.id, x.doc), issuedFrom(saved, x.id, 'receipt').filter((r) => r.id !== id).reduce((a, r) => a + r.total, 0) + totals(d).grand) ? 'approved' as const : 'confirmed' as const } } : x)),
      viewOf(id, d),
    ])
  }
  const openDrafts = saved.filter((q) => q.doc.kind === 'quotation' && shownStatus(q.doc) === 'draft').length
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }))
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
      if (s.kit) {
        const size = `${btuText(r)} BTU`
        const parts = (r.parts ?? []).map((p) => `${p.name} ${num(p.qty)} ${p.unit}`).join(', ')
        const title = `ชุดแผงโซลาร์เซลล์ ${r.panelWatt ?? 650}W × ${r.panels ?? ''} แผง พร้อมอุปกรณ์ติดตั้ง`
        const desc = [`สำหรับแอร์ SOLAR HYBRID ขนาด ${size}`, parts && `อุปกรณ์ในชุด: ${parts}`].filter(Boolean).join('\n')
        return {
          ...d,
          lines: [...d.lines, { key: uid(), ref: key, seriesId: s.id, model: `ชุดแผงโซลาร์ ${size}`, btu: null, title, desc, qty: 1, unit: 'ชุด', list: r.price ?? 0, price: sellPrice(r.price ?? 0, pricingFor({ seriesId: s.id }, { ...defaultPricing, ...pricing })), discount: 0, discountType: 'percent' }],
        }
      }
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
    { id: 'dashboard', label: 'ภาพรวม', icon: LayoutDashboard },
    { id: 'catalog', label: 'แคตตาล็อก', icon: Store },
    { id: 'quotes', label: 'ใบเสนอราคา', icon: FileText, badge: openDrafts },
    { id: 'invoices', label: 'ใบวางบิล', icon: FileSpreadsheet },
    { id: 'receipts', label: 'ใบเสร็จรับเงิน', icon: ReceiptText },
    { id: 'customers', label: 'ลูกค้า', icon: Users },
    { id: 'jobs', label: 'งานบริการ', icon: ClipboardList, badge: jd.jobs.filter((j) => j.status === 'new' || j.status === 'reschedule').length },
    ...(isPartner ? [{ id: 'myjobs' as const, label: 'งานของฉัน', icon: HardHat }] : []),
    { id: 'dealer' as const, label: 'ราคาทุน', icon: Wallet },
    ...(isAdmin ? [{ id: 'partners' as const, label: 'ช่าง & ค่าแรง', icon: HandCoins }] : []),
  ]

  return (
    <div className="lg:pl-60">
      {/* ── Sidebar (desktop) ── */}
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="px-5 py-4"><StarLogo /></div>
        <nav className="flex-1 space-y-1 px-3">
          {nav.map((n) => (
            <button key={n.id} onClick={() => go(n.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${page === n.id ? 'bg-navy-800 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
              <n.icon size={18} /> <span className="flex-1 text-left">{n.label}</span>
              {!!n.badge && <span className={`rounded-full px-1.5 text-[11px] tabular ${page === n.id ? 'bg-white/20' : 'bg-slate-100 text-slate-500'}`}>{n.badge}</span>}
            </button>
          ))}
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
          <button onClick={() => setAccountOpen(true)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            <UserRoundPen size={17} /> <span className="min-w-0 flex-1 truncate text-left">บัญชีของฉัน<span className="block truncate text-[11px] font-normal text-slate-400">{member?.full_name || 'ตั้งชื่อและลายเซ็น'}</span></span>
          </button>
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            <LogOut size={17} /> <span className="min-w-0 flex-1 truncate text-left">ออกจากระบบ<span className="block truncate text-[11px] font-normal text-slate-400">{session?.user.email}</span></span>
          </button>
        </div>
      </aside>

      {/* ── Bottom tabs (mobile) ── */}
      <nav className="no-print no-scrollbar fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        {nav.map((n) => (
          <button key={n.id} onClick={() => go(n.id)} className={`relative flex min-w-[4.25rem] flex-1 flex-col items-center gap-0.5 whitespace-nowrap px-1 py-2 text-[11px] font-semibold ${page === n.id ? 'text-navy-800' : 'text-slate-400'}`}>
            <n.icon size={20} /> {n.label}
            {!!n.badge && <span className="absolute right-[30%] top-1 rounded-full bg-star px-1 text-[10px] text-white">{n.badge}</span>}
          </button>
        ))}
      </nav>

      {page !== 'catalog' && (
        <div className="no-print flex items-center gap-1 border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
          <StarLogo className="mr-auto" />
          {isAdmin && (
            <button onClick={() => setAdminOpen(true)} title="สมาชิก" aria-label="สมาชิก" className="relative rounded-xl p-2 text-slate-500 hover:bg-slate-100">
              <ShieldCheck size={18} />
              {pending > 0 && <span className="absolute right-0.5 top-0.5 rounded-full bg-star px-1 text-[10px] font-bold text-white">{pending}</span>}
            </button>
          )}
          <button onClick={() => setAccountOpen(true)} title="บัญชีของฉัน (ชื่อและลายเซ็น)" aria-label="บัญชีของฉัน" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><UserRoundPen size={18} /></button>
          <button onClick={logout} title="ออกจากระบบ" aria-label="ออกจากระบบ" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><LogOut size={18} /></button>
        </div>
      )}
      {(page === 'dashboard' || (page === 'partners' && !isAdmin) || (page === 'myjobs' && !isPartner)) && (
        <main className="no-print mx-auto max-w-6xl space-y-5 px-4 pb-24 pt-6 lg:px-8">
          <Dashboard saved={saved} loading={listLoading} cartCount={doc.lines.length} onOpenCart={openDraft} onNewQuote={() => newOf('quotation')}
            onOpen={docActions.onOpen} onStatus={(st) => go('quotes', st)} onGoReceipts={() => go('receipts')} />
          <JobsSummary jd={jd} customers={cs.list} onGo={() => go('jobs')} onNew={quoteForJob} />
        </main>
      )}
      {page === 'jobs' && (
        <main className="no-print mx-auto max-w-5xl px-4 pb-24 pt-6 lg:px-8">
          <JobsPage jd={jd} customers={cs.list} onEdit={(j) => setJobEdit({ job: j })} onNew={(p) => { if (p) quoteForJob(p) }}
            saleName={isAdmin ? (id) => (id && id !== me ? owners[id] ?? null : null) : undefined} />
        </main>
      )}
      {page === 'myjobs' && isPartner && (
        <main className="no-print mx-auto max-w-3xl px-4 pb-24 pt-6 lg:px-8">
          <MyJobsPage me={me} />
        </main>
      )}
      {page === 'partners' && isAdmin && (
        <main className="no-print mx-auto max-w-5xl px-4 pb-24 pt-6 lg:px-8">
          <PartnersPage jd={jd} onEdit={(j) => setJobEdit({ job: j })} />
        </main>
      )}
      {page === 'quotes' && (
        <main className="no-print mx-auto max-w-6xl px-4 pb-24 pt-6 lg:px-8">
          <QuotesPage key={quotesFilter} initialFilter={quotesFilter} ownerName={ownerName} saved={saved} loading={listLoading} error={listError} reload={reload} onNew={() => newOf('quotation')}
            cartCount={doc.kind === 'quotation' ? doc.lines.length : 0} onOpenCart={openDraft}
            {...docActions} onReceipt={(q) => issueReceipt(q.id, normalizeDoc(q.doc))} onConfirm={(q) => setConfirmed(q.id, true)} onCancel={(q) => cancelQuote(q.id, q.quote_no)} />
        </main>
      )}
      {page === 'customers' && (
        <main className="no-print mx-auto max-w-6xl px-4 pb-24 pt-6 lg:px-8">
          <CustomersPage cs={cs} saved={saved} isAdmin={isAdmin} owners={owners} onOpenDoc={docActions.onOpen} onNewQuote={quoteFor}
            jd={jd} onNewJob={quoteForJob} onOpenJob={(j) => setJobEdit({ job: j })} />
        </main>
      )}
      {page === 'dealer' && (
        <main className="no-print mx-auto max-w-5xl px-4 pb-24 pt-6 lg:px-8">
          <DealerPricesPage dp={dp} readOnly={!isAdmin} />
        </main>
      )}
      {page === 'invoices' && (
        <main className="no-print mx-auto max-w-6xl px-4 pb-24 pt-6 lg:px-8">
          <InvoicesPage ownerName={ownerName} saved={saved} loading={listLoading} error={listError} reload={reload} onNew={() => newOf('invoice')} {...docActions} />
        </main>
      )}
      {page === 'receipts' && (
        <main className="no-print mx-auto max-w-6xl px-4 pb-24 pt-6 lg:px-8">
          <ReceiptsPage ownerName={ownerName} saved={saved} loading={listLoading} error={listError} reload={reload} onNew={() => newOf('receipt')} {...docActions} />
        </main>
      )}

      <div className={`no-print ${page === 'catalog' ? '' : 'hidden'}`}>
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
            <button onClick={openDraft} title="ใบที่ยังไม่ได้สร้าง — สินค้าที่กด + จะเข้ามาในใบนี้" className="relative flex items-center gap-1.5 rounded-xl bg-navy-800 lg:ml-auto px-3 py-2 text-sm font-semibold text-white hover:bg-navy-900">
              <ShoppingBag size={16} /> <span className="hidden sm:inline">ใบที่ยังไม่ได้สร้าง</span>
              {quoteQty > 0 && (
                <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-star px-1 text-[11px] font-bold">{quoteQty}</span>
              )}
            </button>
            <button onClick={() => setAccountOpen(true)} title="บัญชีของฉัน (ชื่อและลายเซ็น)" aria-label="บัญชีของฉัน" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 lg:hidden"><UserRoundPen size={18} /></button>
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

      {quote.length > 0 && !open && !stack.length && page === 'catalog' && (
        <div className="fixed inset-x-3 bottom-20 z-30 flex items-center gap-3 rounded-2xl bg-navy-900 px-4 py-3 text-white shadow-2xl shadow-navy-900/40 sm:hidden">
          <div className="flex-1">
            <div className="text-[11px] text-navy-200">ใบที่ยังไม่ได้สร้าง · {quote.length} รายการ</div>
            <div className="text-lg font-bold tabular">{baht(quoteTotal)}</div>
          </div>
          <button onClick={openDraft} className="rounded-xl bg-star px-4 py-3 text-sm font-semibold">ทำต่อ</button>
        </div>
      )}
      <SeriesDrawer key={open?.s.id} series={open?.s ?? null} highlight={open?.key} onClose={() => setOpen(null)} quote={quote} onAdd={addToQuote}
        onOpenQuote={() => { setOpen(null); openDraft() }} />
      {top?.t === 'draft' && (
        <QuotePanel open onClose={back} doc={doc} setDoc={setDoc} savedId={null} existingNos={existingNos} co={co} dealerPrices={dp.prices} showCost issuerName={issuerName()}
          customers={cs.list} onCustomersChanged={cs.reload} onUnitsChanged={jd.reload}
          onSaved={(id, d) => afterSave(top, id, d)} onPickCatalog={() => go('catalog')} />
      )}
      {top?.t === 'doc' && top.editing && (
        <QuotePanel open onClose={back} doc={top.doc} setDoc={(fn) => setStack((s) => s.map((x, i) => (i === s.length - 1 && x.t === 'doc' ? { ...x, doc: fn(x.doc) } : x)))}
          savedId={top.id} existingNos={existingNos} co={co} dealerPrices={dp.prices} showCost
          customers={cs.list} onCustomersChanged={cs.reload} onUnitsChanged={jd.reload} ownerId={top.owner} {...sourceOf(top)} issuerId={top.owner ?? issuerOf(top.id)} issuerName={issuerName(top.owner ?? issuerOf(top.id))} onSaved={(id, d) => afterSave(top, id, d)} />
      )}
      {top?.t === 'doc' && !top.editing && top.id && (() => {
        const { id, doc: d } = top
        const st = d.kind === 'quotation' ? shownStatus(d) : null
        const billable = st === 'confirmed'
        return (
          <DocView doc={d} co={co} issuerId={issuerOf(id)} issuerName={issuerName(issuerOf(id))} onClose={back} onJob={d.kind === 'receipt' ? () => installJob(id, d) : undefined}
            onEdit={lockedQuote(d) ? undefined : () => push({ t: 'doc', id, doc: d, editing: true })}
            onReceipt={billable || d.kind === 'invoice' ? () => issueReceipt(id, d) : undefined}
            onInvoice={billable ? () => issueInvoice(id, d) : undefined}
            tag={d.kind === 'invoice' ? BILL_STATE[billState(saved, d)] : billable ? partTag(id) : undefined}
            onConfirm={st === 'draft' ? async () => { if (await setConfirmed(id, true)) replaceTop(viewOf(id, { ...d, status: 'confirmed' })) } : undefined}
            onUnconfirm={billable ? async () => { if (await setConfirmed(id, false)) replaceTop(viewOf(id, { ...d, status: 'draft' })) } : undefined}
            onCancel={st === 'draft' || billable ? async () => { if (await cancelQuote(id, d.no)) replaceTop(viewOf(id, { ...d, status: 'cancelled' })) } : undefined} />
        )
      })()}
      {split && (
        <SplitDialog kind={split.kind} quoteNo={split.d.no} total={totalOfQuote(split.id, split.d)} issued={issuedFrom(saved, split.id, split.kind)}
          onOpen={(x) => { setSplit(null); push(viewOf(x.id, normalizeDoc(x.doc))) }} onIssue={issuePart} onClose={() => setSplit(null)} />
      )}
      {accountOpen && <AccountDialog co={co} onClose={() => setAccountOpen(false)} />}
      {jobEdit && (
        <JobEditor key={jobEdit.job?.id ?? 'new'} job={jobEdit.job} preset={jobEdit.preset} jd={jd} customers={cs.list} onCustomersChanged={cs.reload}
          isAdmin={isAdmin} me={me} link={jobLink(jobEdit.job)} onReceipt={receiptForJob} onOpenReceipt={(rid) => { const q = saved.find((x) => x.id === rid); if (q) { setJobEdit(null); push(viewOf(q.id, q.doc)) } }} onClose={() => setJobEdit(null)} onSaved={() => { setJobEdit(null); jd.reload() }} />
      )}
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
