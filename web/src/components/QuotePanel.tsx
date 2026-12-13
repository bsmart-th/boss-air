import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Ban, Building2, ChevronDown, Copy, FilePlus2, ImagePlus, Loader2, PenLine, Eye, Pencil, Plus, Printer, ReceiptText, Save, Search, Share2, Trash2, User, UserCheck, Wrench, X, HardHat, Undo2, CheckCircle2, FileText } from 'lucide-react'
import { useAuth, useRoles } from '../auth/AuthProvider'
import { loadCompany, loadMemberSignature, loadOwnSignature, nextDocNo, saveCompany, saveCustomer, saveOwnSignature, saveQuote, setMyName, setQuoteStatus } from '../db'
import { AIR_TYPES, JOB_KINDS, addUnits, suggestCost, suggestPrice, svcTitle, type JobKind } from '../jobs'
import type { Company, CustomerRec, DocKind, QuoteDoc, QuoteLine } from '../types'
import { CustomerPicker, customerOf, differs, sameName } from './Customers'
import { baht, catalog, isKit, num, useLocalState } from '../lib'
import {
  CHAINED_3, withProductNotes, DOC_KINDS, STATUS, shownStatus, PAID_BY, addDays, bahtText, defaultPricing, emptyCompany, emptyCustomer, exVat, lineCost, lineDiscount, lineRefs, pricingFor, profitOf, sellPrice, unitCost as unitCostOf, type Pricing, productNotes, lineGross, lineNet, money, newDoc, nextQuoteNo,
  thaiDate, totals, uid, settled,
} from '../quote'

/* eslint-disable @typescript-eslint/no-explicit-any */
const accessories = (): { group: string; item: string; pricePerSet: number }[] => (catalog.accessories as any)?.options ?? []

/** Crop the blank margin around a signature so it sits right on the signing line. */
function trimImage(src: string): Promise<string> {
  return new Promise((resolve) => {
    if (!src) return resolve('')
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
      let x0 = width, y0 = height, x1 = -1, y1 = -1
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4
          const ink = data[i + 3] > 40 && (data[i] + data[i + 1] + data[i + 2]) / 3 < 200
          if (ink) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
        }
      if (x1 < 0) return resolve(src)
      const pad = 2
      x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad)
      const out = document.createElement('canvas')
      out.width = x1 - x0 + 1
      out.height = y1 - y0 + 1
      out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
      resolve(out.toDataURL('image/png'))
    }
    img.onerror = () => resolve(src)
    img.src = src
  })
}

const field =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-navy-500 focus:ring-2 focus:ring-navy-100'

/** Append ready-made notes, skipping lines that are already there. */
const addNotes = (cur: string, add: string) => {
  const fresh = add.split('\n').filter((l) => l.trim() && !cur.includes(l.trim()))
  return [cur.trimEnd(), ...fresh].filter(Boolean).join('\n')
}

const lockedCls = 'disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600'

/** Company profile (printed on every document), loaded once per signed-in user. */
export function useCompany() {
  const { session, member } = useAuth()
  const { isAdmin } = useRoles()
  // wait for the member row: admins load (and edit) their own details, others the shared ones
  const userId = member ? session?.user.id ?? '' : ''
  const [company, setCompany] = useState<Company>(emptyCompany)
  const [loaded, setLoaded] = useState(false)
  // sales print the admin's company details and can't change them
  const [shared, setShared] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [signature, setSignature] = useState('')
  useEffect(() => {
    if (!userId) return
    let live = true
    loadCompany(userId, !isAdmin)
      // sales print the admin's company details with their own signature
      .then(async (r) => (r.shared ? { ...r, company: { ...r.company, signature: await loadOwnSignature(userId).catch(() => '') } } : r))
      .then((r) => { if (live) { setCompany(r.company); setShared(r.shared); setLoaded(true) } })
      .catch((e) => live && setError((e as Error).message))
    return () => { live = false }
  }, [userId, isAdmin])
  useEffect(() => {
    let live = true
    trimImage(company.signature).then((s) => live && setSignature(s))
    return () => { live = false }
  }, [company.signature])
  const persist = useCallback(
    (c?: Company) => {
      // sales keep only their signature; everything else is the admin's
      const done = shared ? saveOwnSignature(userId, (c ?? company).signature) : saveCompany(userId, c ?? company)
      return done.then(() => true, (e) => { setError((e as Error).message); return false })
    },
    [userId, company, shared],
  )
  return { company, setCompany, persist, loaded, error, signature, shared }
}
export type CompanyState = ReturnType<typeof useCompany>

const sigCache = new Map<string, Promise<string>>()
/** Signature printed on a document: the issuer's. Admins opening a sale's document get that sale's signature. */
export function useIssuerSignature(ownerId: string | null | undefined, co: CompanyState) {
  const { session } = useAuth()
  const mine = !ownerId || ownerId === session?.user.id
  const [other, setOther] = useState<{ id: string; sig: string } | null>(null)
  useEffect(() => {
    if (mine || !ownerId) return
    let live = true
    if (!sigCache.has(ownerId)) sigCache.set(ownerId, loadMemberSignature(ownerId).then(trimImage))
    sigCache.get(ownerId)!.then((sig) => live && setOther({ id: ownerId, sig }))
    return () => { live = false }
  }, [ownerId, mine])
  return mine ? co.signature : other?.id === ownerId ? other.sig : ''
}

/**
 * Document editor. Without `savedId` it is the unsaved document (built from the catalog):
 * “สร้าง…” saves it and the database issues its number. With `savedId` it edits a saved document.
 */
/** A service charge as a document line, priced from the shop's rate table. */
export async function svcLine(kind: JobKind, category: string, btu: number | null, qty: number, withCost = false): Promise<QuoteLine> {
  const one = [{ title: '', category, btu, qty: 1 }]
  const [p, fee] = await Promise.all([suggestPrice(kind, one), withCost ? suggestCost(kind, one) : null])
  const price = p ?? 0
  return {
    key: uid(), seriesId: 'svc', svc: { kind, category, btu }, btu: null,
    title: svcTitle(kind),
    desc: [AIR_TYPES[category] && `แอร์${AIR_TYPES[category]}`, btu ? `${num(btu)} BTU` : ''].filter(Boolean).join(' '),
    qty, unit: 'เครื่อง', price, discount: 0, discountType: 'percent',
    // the technician's fee is the cost of the service
    ...(fee ? { cost: fee } : {}),
  }
}

export function QuotePanel({ open, onClose, doc, setDoc, savedId, existingNos, co, dealerPrices, showCost, onSaved, onPickCatalog, customers, onCustomersChanged, onUnitsChanged, ownerId, issuerId, issuerName, sourceLeft, unitLines }: {
  open: boolean
  onClose: () => void
  doc: QuoteDoc
  setDoc: (f: (d: QuoteDoc) => QuoteDoc) => void
  savedId: string | null
  /** numbers already used, for the number preview of an unsaved document */
  existingNos: string[]
  co: CompanyState
  /** recorded dealer prices (cost) by catalog item key */
  dealerPrices: Record<string, number>
  /** pricing settings, cost and profit are for admins only */
  showCost: boolean
  onSaved: (id: string, doc: QuoteDoc) => void
  onPickCatalog?: () => void
  /** the customer list (pick a customer instead of typing) */
  customers: CustomerRec[]
  onCustomersChanged: () => void
  /** a new receipt adds the air-cons it sold to the customer's list */
  onUnitsChanged?: () => void
  /** admins issuing a document for a sale (receipt of that sale's quotation): the owner of the new document */
  ownerId?: string
  /** who issued the saved document (their signature is printed); empty = the signed-in user */
  issuerId?: string
  /** the issuer's account name: printed under the signature (falls back to the name typed in the document) */
  issuerName?: string
  /** billing note / receipt of a quotation: what is left of that quotation without this document (it may not exceed it) */
  sourceLeft?: number
  /** first receipt of a quotation paid in parts: the quotation's lines, for the customer's air-con list */
  unitLines?: QuoteLine[]
}) {
  const { company, setCompany, persist: persistCompany, loaded: companyLoaded } = co
  const { member, refreshMember } = useAuth()
  const { isAdmin } = useRoles()
  const sig = useIssuerSignature(issuerId, co)
  // the member's own name: printed under their signature on the documents they issue
  const [myName, setMyNameText] = useState<string | null>(null)
  const nameValue = myName ?? member?.full_name ?? ''
  const saveName = async () => {
    const name = nameValue.trim()
    if (myName == null || name === (member?.full_name ?? '')) return
    try {
      await setMyName(name)
      refreshMember()
      // an unsaved document still carrying the old name (or none) follows the new one
      if (!savedId) setDoc((d) => (!d.seller || d.seller === (member?.full_name ?? '') ? { ...d, seller: name } : d))
    } catch (e) { setError((e as Error).message) }
  }
  // company name, address, tax id and branch are fixed; an admin has to unlock them to change
  const [unlocked, setUnlocked] = useState(false)
  const locked = !isAdmin || !unlocked
  // a new document is issued in the name of the signed-in member
  const sellerSet = useRef(false)
  useEffect(() => {
    if (sellerSet.current || savedId || !member?.full_name) return
    sellerSet.current = true
    if (!doc.seller) setDoc((d) => (d.seller ? d : { ...d, seller: member.full_name }))
  }, [member?.full_name]) // eslint-disable-line react-hooks/exhaustive-deps
  const [status, setStatus] = useState<'idle' | 'saving'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [showAcc, setShowAcc] = useState(false)
  const [storedPricing] = useLocalState<Pricing>('pref.pricing', defaultPricing)
  const pricing: Pricing = { ...defaultPricing, ...storedPricing, prices: dealerPrices }
  const [customDiscount, setCustomDiscount] = useState(false)
  const [preview, setPreview] = useState(false)
  const t = totals(doc)
  const kind = DOC_KINDS[doc.kind]
  const editing = !!savedId
  // an unsaved document shows the number it will most likely get; the database issues the real one
  const [dbNo, setDbNo] = useState<string | null>(null)
  useEffect(() => {
    if (!open || editing) return
    let live = true
    nextDocNo(doc.kind, doc.date).then((n) => live && setDbNo(n))
    return () => { live = false }
  }, [open, editing, doc.kind, doc.date])
  const docNo = editing ? doc.no : dbNo ?? nextQuoteNo(existingNos, doc.kind, doc.date)
  // customer fields typed in this editor (then the customer list gets the new details too)
  const custTouched = useRef(false)
  const linked = customers.find((x) => x.id === doc.customerId)
  const patch = (p: Partial<QuoteDoc>) => setDoc((d) => ({ ...d, ...p }))


  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (preview) setPreview(false); else onClose() } }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, preview])
  if (!open) return null
  const preset = doc.discount === 0 ? 'none' : doc.discountType === 'percent' && CHAINED_3.some((c) => c.pct === doc.discount) ? String(doc.discount) : 'custom'
  const discountChoice = customDiscount ? 'custom' : preset

  const pf = profitOf(doc, pricing)
  const openCompany = () => {
    const el = document.getElementById('sec-company') as HTMLDetailsElement | null
    if (!el) return
    el.open = true
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  /* ── line helpers ── */
  const setLine = (key: string, p: Partial<QuoteLine>) =>
    setDoc((d) => ({ ...d, lines: d.lines.map((l) => (l.key === key ? { ...l, ...p } : l)) }))
  const removeLine = (key: string) => setDoc((d) => ({ ...d, lines: d.lines.filter((l) => l.key !== key) }))
  const duplicateLine = (key: string) =>
    setDoc((d) => {
      const i = d.lines.findIndex((l) => l.key === key)
      const copy = { ...d.lines[i], key: uid() }
      return { ...d, lines: [...d.lines.slice(0, i + 1), copy, ...d.lines.slice(i + 1)] }
    })
  const moveLine = (key: string, dir: -1 | 1) =>
    setDoc((d) => {
      const i = d.lines.findIndex((l) => l.key === key)
      const j = i + dir
      if (j < 0 || j >= d.lines.length) return d
      const lines = [...d.lines]
      ;[lines[i], lines[j]] = [lines[j], lines[i]]
      return { ...d, lines }
    })
  const addCustom = () =>
    setDoc((d) => ({ ...d, lines: [...d.lines, { key: uid(), title: '', desc: '', qty: 1, unit: 'รายการ', price: 0, discount: 0, discountType: 'percent' }] }))
  /** A service (install / clean / repair…) as a line; the price comes from the rate table when there is one. */
  const [svc, setSvc] = useState<{ kind: JobKind; category: string; btu: string; qty: string } | null>(null)
  const [svcBusy, setSvcBusy] = useState(false)
  const addSvc = async () => {
    if (!svc) return
    setSvcBusy(true)
    const line = await svcLine(svc.kind, svc.category, Number(svc.btu.replace(/,/g, '')) || null, Math.max(1, Math.round(Number(svc.qty)) || 1), true)
    setDoc((d) => ({ ...d, lines: [...d.lines, line] }))
    setSvcBusy(false)
    setSvc(null)
  }
  // air-cons in this document that have no installation line yet
  const toInstall = doc.lines.filter((l) => l.ref && l.seriesId && l.seriesId !== 'acc' && !isKit(l.seriesId) && l.btu)
    .filter((l) => !doc.lines.some((x) => x.svc?.kind === 'install' && x.svc.btu === l.btu && x.svc.category === (catalog.series.find((s) => s.id === l.seriesId)?.category ?? '')))
  const addInstallAll = async () => {
    setSvcBusy(true)
    const lines = await Promise.all(toInstall.map((l) => svcLine('install', catalog.series.find((s) => s.id === l.seriesId)?.category ?? '', l.btu ?? null, l.qty, true)))
    setDoc((d) => ({ ...d, lines: [...d.lines, ...lines] }))
    setSvcBusy(false)
  }
  const addAcc = (i: number) => {
    const a = accessories()[i]
    setDoc((d) => ({
      ...d,
      lines: [...d.lines, { key: uid(), ref: `acc-${i}`, seriesId: 'acc', title: a.group, desc: a.item, qty: 1, unit: 'ชุด', list: a.pricePerSet, price: sellPrice(a.pricePerSet, pricingFor({ seriesId: 'acc' }, pricing)), discount: 0, discountType: 'percent' }],
    }))
  }

  /* ── persistence ── */
  // the linked customer's name was changed here: ask whether to rename them or add a new customer
  const [askName, setAskName] = useState(false)
  const save = async (as?: 'rename' | 'new') => {
    const typed = doc.customer.name.trim()
    if (!as && linked && custTouched.current && typed && typed !== linked.name.trim()) { setAskName(true); return }
    // parts of a quotation may not add up to more than the quotation
    if (sourceLeft != null && t.grand > sourceLeft + 0.01) return setError(`ยอดของใบนี้ ${money(t.grand)} บาท เกินยอดคงเหลือของใบเสนอราคา (${money(Math.max(0, sourceLeft))} บาท)`)
    setAskName(false)
    setStatus('saving')
    setError(null)
    try {
      const d = { ...doc, seller: issuerName || doc.seller, customerId: await syncCustomer(as === 'new') }
      const { id, no } = await saveQuote(d, t.grand, savedId, ownerId)
      // a quotation is approved once its receipts add up to its total (it may be paid in parts)
      if (doc.kind === 'receipt' && doc.sourceId && sourceLeft != null) await setQuoteStatus(doc.sourceId, settled(sourceLeft, t.grand) ? 'approved' : 'confirmed')
      // the air-cons sold on a new receipt go to the customer's list (for installation / cleaning)
      if (!savedId && d.kind === 'receipt' && d.customerId) {
        const us = [...d.lines, ...(unitLines ?? [])].filter((l) => l.seriesId && l.seriesId !== 'acc' && !isKit(l.seriesId) && l.ref).flatMap((l) => {
          const s = catalog.series.find((x) => x.id === l.seriesId)
          return Array.from({ length: Math.max(1, Math.min(50, Math.round(l.qty))) }, () => ({
            customer_id: d.customerId, title: l.model || l.title, model: l.model ?? '', category: s?.category ?? '', btu: l.btu ?? null, receipt_id: id, purchased_on: d.date,
          }))
        })
        await addUnits(us).then(() => onUnitsChanged?.(), () => {})
      }
      if (d.customerId !== doc.customerId) setDoc((x) => ({ ...x, customerId: d.customerId }))
      onSaved(id, { ...d, no })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setStatus('idle')
    }
  }
  /** The document's customer goes into the customer list (new), or updates it (details changed here). */
  const syncCustomer = async (asNew = false): Promise<string> => {
    const cust = doc.customer
    if (!cust.name.trim()) return ''
    try {
      if (linked && !asNew) {
        if (custTouched.current && differs(customerOf(linked), cust)) {
          await saveCustomer({ ...linked, ...cust }, linked.id)
          onCustomersChanged()
        }
        return linked.id
      }
      const same = sameName(customers, cust.name)
      if (same) return same.id
      const rec = await saveCustomer({ ...cust, note: '', ...(ownerId ? { ownerId } : {}) }, null)
      onCustomersChanged()
      return rec.id
    } catch (e) {
      // before the customers SQL is run: still save the document
      if ((e as Error).message.includes('20261211000000')) return doc.customerId
      throw e
    }
  }
  const clearDoc = () => {
    if (doc.lines.length && !window.confirm('ล้างรายการทั้งหมดในใบนี้?')) return
    setDoc(() => newDoc('', '', doc.kind))
  }
  /** Unsaved document: switch its type, keeping customer and lines. */
  const switchKind = (k: DocKind) => {
    if (k === doc.kind) return
    setDoc((d) => ({
      ...newDoc('', '', k),
      customer: d.customer, customerId: d.customerId, lines: d.lines, discount: d.discount, discountType: d.discountType, withholding: d.withholding,
      seller: d.seller, signed: d.signed, refNo: d.refNo, sourceId: d.sourceId,
      notes: k === 'quotation' ? d.notes : '',
    }))
  }

  const onImage = (key: 'logo' | 'signature', file: File | undefined) => {
    if (!file) return
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, 480 / img.width, 240 / img.height)
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      const next = { ...company, [key]: c.toDataURL(file.type === 'image/png' || key === 'signature' ? 'image/png' : 'image/jpeg', 0.9) }
      setCompany(next)
      persistCompany(next)
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(file)
  }

  const c = doc.customer
  const setCust = (p: Partial<QuoteDoc['customer']>) => { custTouched.current = true; setDoc((d) => ({ ...d, customer: { ...d.customer, ...p } })) }
  const pickCustomer = (x: CustomerRec) => { custTouched.current = false; setDoc((d) => ({ ...d, customer: customerOf(x), customerId: x.id })) }
  const unlinkCustomer = () => { custTouched.current = false; setDoc((d) => ({ ...d, customer: { ...emptyCustomer }, customerId: '' })) }
  const nameMatch = !linked && c.name.trim() ? sameName(customers, c.name) : undefined

  return (
    <div className="no-print fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#e9eef5]">
      <section className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col bg-white shadow-2xl shadow-navy-900/10 lg:my-6 lg:rounded-3xl">
        <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-6 lg:pt-6">
          <div>
            <h2 className="text-xl font-bold text-navy-900 sm:text-2xl">{editing ? `แก้ไข${kind.th}` : `สร้าง${kind.th}`}</h2>
            <p className="mt-1 hidden text-sm text-slate-500 sm:block">
              {editing ? 'แก้แล้วกด “บันทึกการแก้ไข”' : `กรอกข้อมูลลูกค้า ปรับรายการ ส่วนลด แล้วกด “สร้าง${kind.th}” — ระบบจะออกเลขที่ให้`}
            </p>
          </div>
          <button onClick={() => setPreview(true)} className="ml-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-navy-800 ring-1 ring-slate-200 hover:bg-slate-50">
            <Eye size={16} /> ดูตัวอย่าง
          </button>
          <button onClick={onClose} aria-label="ปิด" className="rounded-full p-2 text-slate-500 ring-1 ring-slate-200 hover:text-slate-900"><X size={18} /></button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 lg:py-5">
          {companyLoaded && !co.shared && !company.name && (
            <div className="flex items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <Building2 size={18} className="shrink-0" />
              <span className="flex-1">ยังไม่ได้ใส่ข้อมูลบริษัท — ชื่อร้าน โลโก้ ที่อยู่ และบัญชีธนาคารจะยังไม่ขึ้นบนเอกสาร</span>
              <button onClick={openCompany} className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700">กรอกตอนนี้</button>
            </div>
          )}
          {member && !member.full_name && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <PenLine size={18} className="shrink-0" />
              <span className="min-w-[12rem] flex-1">บัญชีของคุณยังไม่มีชื่อ-นามสกุล — ใช้พิมพ์ใต้ลายเซ็นในเอกสารที่คุณออก</span>
              <input value={nameValue} onChange={(e) => setMyNameText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveName()} placeholder="ชื่อ นามสกุล" aria-label="ชื่อ-นามสกุลของคุณ"
                className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm text-slate-800 outline-none focus:border-amber-500 sm:w-56" />
              <button onClick={saveName} disabled={!nameValue.trim()} className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40">บันทึกชื่อ</button>
            </div>
          )}
          {/* document type (only before it is created) */}
          {!editing && (
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
              {(Object.keys(DOC_KINDS) as DocKind[]).map((k) => (
                <button key={k} onClick={() => switchKind(k)}
                  className={`rounded-lg px-2 py-2 leading-tight ${doc.kind === k ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
                  {DOC_KINDS[k].th}
                </button>
              ))}
            </div>
          )}
          {/* doc bar */}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span aria-label="เลขที่เอกสาร" title={editing ? 'เลขที่ออกโดยระบบ แก้ไม่ได้' : 'ระบบออกเลขที่จริงให้ตอนกดสร้าง (รันต่อจากใบล่าสุดของเดือน ไม่ซ้ำ)'}
              className="rounded-md bg-navy-50 px-2 py-1 font-semibold text-navy-800">
              {docNo}{!editing && <span className="ml-1 font-normal text-slate-500">(ออกให้ตอนสร้าง)</span>}
            </span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${editing ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>
              {editing ? 'กำลังแก้ไข' : 'ยังไม่ได้สร้าง'}
            </span>
            {editing && doc.kind === 'quotation' && shownStatus(doc) !== 'draft' && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[shownStatus(doc)].cls}`}>{STATUS[shownStatus(doc)].th}</span>
            )}
            {doc.refNo && <span className="text-xs text-slate-500">อ้างอิง {doc.refNo}</span>}
          </div>
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">บันทึกไม่สำเร็จ: {error}</div>}

          {/* customer */}
          <Section icon={<User size={16} />} title="ลูกค้า" defaultOpen subtitle={c.name || 'ยังไม่ได้ระบุ'}>
            <div className="mb-3">
              {linked ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200">
                  <UserCheck size={16} className="shrink-0" />
                  <span className="min-w-0 flex-1">ลูกค้าในรายชื่อ: <b>{linked.name}</b>
                    <span className="block text-xs text-emerald-700">แก้ข้อมูลด้านล่างได้ — รายชื่อลูกค้าจะอัปเดตตามเมื่อกดบันทึก</span>
                  </span>
                  <button onClick={unlinkCustomer} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-300 hover:bg-emerald-100">เลือกลูกค้าอื่น</button>
                </div>
              ) : (
                <>
                  <CustomerPicker customers={customers} onPick={pickCustomer} onNew={(name) => setCust({ ...emptyCustomer, name })} />
                  {c.name.trim() && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      {nameMatch
                        ? <>ชื่อนี้มีในรายชื่อแล้ว — <button onClick={() => pickCustomer(nameMatch)} className="font-semibold text-navy-700 underline">ใช้ข้อมูลของ “{nameMatch.name}”</button> หรือจะเชื่อมให้เองตอนบันทึก</>
                        : <>ลูกค้าใหม่ — จะเพิ่มเข้ารายชื่อลูกค้าให้เมื่อกด “{editing ? 'บันทึกการแก้ไข' : `สร้าง${kind.th}`}”</>}
                    </p>
                  )}
                </>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <F label="ชื่อลูกค้า / บริษัท" className="sm:col-span-2"><input value={c.name} onChange={(e) => setCust({ name: e.target.value })} placeholder="เช่น บริษัท ตัวอย่าง จำกัด" className={field} /></F>
              <F label="ที่อยู่" className="sm:col-span-2"><textarea value={c.address} onChange={(e) => setCust({ address: e.target.value })} rows={2} className={field} /></F>
              <F label="เลขประจำตัวผู้เสียภาษี"><input value={c.taxId} onChange={(e) => setCust({ taxId: e.target.value })} inputMode="numeric" className={field} /></F>
              <F label="สาขา"><input value={c.branch} onChange={(e) => setCust({ branch: e.target.value })} placeholder="สำนักงานใหญ่" className={field} /></F>
              <F label="ผู้ติดต่อ"><input value={c.contact} onChange={(e) => setCust({ contact: e.target.value })} className={field} /></F>
              <F label="โทรศัพท์"><input value={c.phone} onChange={(e) => setCust({ phone: e.target.value })} inputMode="tel" className={field} /></F>
              <F label="อีเมล / LINE"><input value={c.email} onChange={(e) => setCust({ email: e.target.value })} className={field} /></F>
              <F label="รหัสลูกค้า"><input value={c.code} onChange={(e) => setCust({ code: e.target.value })} placeholder="ไม่บังคับ" className={field} /></F>
            </div>
          </Section>

          {/* lines */}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="font-bold text-navy-900">รายการ <span className="text-sm font-normal text-slate-400">({doc.lines.length})</span></h3>
              {onPickCatalog && <button onClick={onPickCatalog} className="flex items-center gap-1 text-sm font-semibold text-navy-700 hover:underline"><Search size={14} /> เลือกจากแคตตาล็อก</button>}
            </div>
            {doc.lines.length === 0 && (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                ยังไม่มีรายการ — กด <Plus size={14} className="inline" /> ในหน้าแคตตาล็อก หรือเพิ่มรายการเองด้านล่าง
              </div>
            )}
            <ul className="space-y-2.5">
              {doc.lines.map((l, i) => (
                <LineEditor key={l.key} line={l} index={i} last={i === doc.lines.length - 1} cost={showCost ? lineCost(l, pricing) : null} lockCost={!isAdmin && !!l.svc}
                  onChange={(p) => setLine(l.key, p)} onRemove={() => removeLine(l.key)} onDuplicate={() => duplicateLine(l.key)} onMove={(d) => moveLine(l.key, d)} />
              ))}
            </ul>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button onClick={addCustom} className="flex items-center gap-1.5 rounded-xl border border-dashed border-navy-200 px-3 py-2 text-sm font-semibold text-navy-700 hover:bg-navy-50">
                <PenLine size={15} /> เพิ่มรายการเอง
              </button>
              <button onClick={() => setShowAcc((v) => !v)} className="flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                <Wrench size={15} /> อุปกรณ์เสริม <ChevronDown size={14} className={showAcc ? 'rotate-180' : ''} />
              </button>
              <button onClick={() => setSvc((v) => (v ? null : { kind: 'clean', category: 'wall', btu: '', qty: '1' }))} className="flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                <HardHat size={15} /> งานบริการ <ChevronDown size={14} className={svc ? 'rotate-180' : ''} />
              </button>
              {toInstall.length > 0 && (
                <button onClick={addInstallAll} disabled={svcBusy} className="flex items-center gap-1.5 rounded-xl border border-dashed border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
                  <Plus size={15} /> ค่าติดตั้งแอร์ในใบนี้ ({toInstall.reduce((a, l) => a + l.qty, 0)} เครื่อง)
                </button>
              )}
            </div>
            {svc && (
              <div className="mt-2 grid grid-cols-2 items-end gap-2 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-[1fr_1fr_7rem_5rem_auto]">
                <F label="ประเภทงาน">
                  <select value={svc.kind} onChange={(e) => setSvc({ ...svc, kind: e.target.value as JobKind })} className={field}>
                    {(Object.keys(JOB_KINDS) as JobKind[]).map((k) => <option key={k} value={k}>{JOB_KINDS[k]}</option>)}
                  </select>
                </F>
                <F label="ชนิดแอร์">
                  <select value={svc.category} onChange={(e) => setSvc({ ...svc, category: e.target.value })} className={field}>
                    {Object.entries(AIR_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </F>
                <F label="BTU"><input value={svc.btu} onChange={(e) => setSvc({ ...svc, btu: e.target.value })} inputMode="numeric" placeholder="เช่น 12000" className={field} /></F>
                <F label="จำนวน"><input value={svc.qty} onChange={(e) => setSvc({ ...svc, qty: e.target.value })} inputMode="numeric" className={field} /></F>
                <button onClick={addSvc} disabled={svcBusy} className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg bg-navy-800 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-50 sm:col-span-1">
                  {svcBusy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} เพิ่ม
                </button>
                <p className="col-span-2 text-xs text-slate-500 sm:col-span-5">ราคาดึงจากตาราง “ช่าง & ค่าแรง” ตามประเภทงานและขนาด BTU — ถ้ายังไม่มีในตารางจะเป็น 0 ให้ใส่ราคาเอง · แก้ราคาได้ในรายการ</p>
              </div>
            )}
            {showAcc && (
              <div className="mt-2 divide-y divide-slate-100 rounded-xl bg-slate-50 ring-1 ring-slate-200">
                {accessories().map((a, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-slate-800">{a.group}</div>
                      <div className="truncate text-xs text-slate-500">{a.item}</div>
                    </div>
                    <span className="text-sm font-semibold text-navy-800 tabular">{baht(a.pricePerSet)}</span>
                    <button onClick={() => addAcc(i)} aria-label={`เพิ่ม ${a.group}`} className="rounded-lg bg-white p-1.5 text-navy-700 ring-1 ring-slate-200 hover:bg-navy-800 hover:text-white"><Plus size={14} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* discount + VAT + totals */}
          <div className="space-y-3 rounded-2xl bg-slate-50 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex items-center gap-2 font-semibold text-slate-600">
                ส่วนลด
                <select value={discountChoice}
                  onChange={(e) => {
                    const v = e.target.value
                    setCustomDiscount(v === 'custom')
                    if (v === 'none') patch({ discount: 0 })
                    else if (v !== 'custom') patch({ discount: Number(v), discountType: 'percent' })
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100">
                  <option value="none">ไม่มีส่วนลด</option>
                  {CHAINED_3.map((c) => <option key={c.pct} value={String(c.pct)}>{c.label}</option>)}
                  <option value="custom">กำหนดเอง…</option>
                </select>
              </label>
              {discountChoice === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input type="number" min={0} step="any" value={doc.discount || ''} placeholder="0" autoFocus aria-label="ส่วนลดกำหนดเอง"
                    onChange={(e) => patch({ discount: Math.max(0, Number(e.target.value)) })}
                    className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-right tabular outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
                  <div className="flex rounded-lg bg-white p-0.5 ring-1 ring-slate-200">
                    {([['percent', '%'], ['baht', 'บาท']] as const).map(([v, label]) => (
                      <button key={v} onClick={() => patch({ discountType: v })}
                        className={`rounded-md px-3 py-1 text-xs font-semibold ${doc.discountType === v ? 'bg-navy-800 text-white' : 'text-slate-500 hover:text-slate-800'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <label className="ml-auto flex cursor-pointer items-center gap-2 font-semibold text-slate-600">
                <input type="checkbox" checked={doc.withholding} onChange={(e) => patch({ withholding: e.target.checked })} className="h-4 w-4 accent-navy-800" />
                หัก ณ ที่จ่าย 3%
              </label>
            </div>
            <div className="space-y-1.5 border-t border-slate-200 pt-3 tabular">
              {t.discount > 0 && <Row k="รวมเป็นเงิน" v={money(t.sum)} />}
              {t.discount > 0 && <Row k={doc.discountType === 'percent' ? `ส่วนลด ${discountLabel(doc.discount)}` : 'ส่วนลด'} v={`−${money(t.discount)}`} tone="text-rose-700" />}
              <Row k="ราคาไม่รวมภาษีมูลค่าเพิ่ม" v={money(t.preVat)} muted />
              <Row k="ภาษีมูลค่าเพิ่ม 7%" v={money(t.vat)} muted />
              <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold text-navy-900"><span>รวมทั้งสิ้น</span><span>{money(t.grand)}</span></div>
              {t.wht > 0 && <Row k="หัก ณ ที่จ่าย 3%" v={`−${money(t.wht)}`} tone="text-rose-700" />}
              {t.wht > 0 && <div className="flex justify-between font-bold text-navy-900"><span>ยอดชำระ</span><span>{money(t.payable)}</span></div>}
              <div className="text-right text-xs text-slate-500">({bahtText(t.grand)})</div>
            </div>
            {showCost && doc.lines.length > 0 && (
              <div className={`rounded-xl px-3.5 py-3 text-white ${pf.profit < 0 ? 'bg-rose-700' : 'bg-navy-900'}`}>
                <div className="flex items-baseline justify-between text-[11px] text-navy-200">
                  <span className="font-semibold uppercase tracking-wider">กำไรของคุณ</span>
                  <span>เห็นเฉพาะคุณ · ไม่พิมพ์ลงเอกสาร</span>
                </div>
                <div className="mt-1.5 grid grid-cols-3 gap-2 tabular">
                  <div><div className="text-[11px] text-navy-200">ทุน (ก่อน VAT)</div><div className="font-semibold">{money(pf.cost)}</div></div>
                  <div><div className="text-[11px] text-navy-200">กำไร</div><div className="text-lg font-bold leading-tight">{money(pf.profit)}</div>
                    <div className="text-[11px] text-navy-200">{pf.pct}% จากทุน</div></div>
                  <div><div className="text-[11px] text-navy-200">VAT ต้องส่งสรรพากร</div><div className="font-semibold">{money(pf.vatToPay)}</div>
                    <div className="text-[11px] text-navy-200">ภาษีขาย − ภาษีซื้อ</div></div>
                </div>
                {pf.missingCost && <div className="mt-2 text-[11px] text-amber-200">* มีรายการที่พิมพ์เองยังไม่ได้ใส่ทุน กำไรจริงจะน้อยกว่านี้</div>}
              </div>
            )}
          </div>

          {/* terms */}
          <Section icon={<FilePlus2 size={16} />} title="วันที่ / เงื่อนไข / หมายเหตุ"
            subtitle={doc.kind === 'quotation' ? `ยืนราคา ${doc.validDays} วัน` : doc.kind === 'invoice' ? (doc.validDays ? `เครดิต ${doc.validDays} วัน` : 'ครบกำหนดวันเดียวกัน') : `ชำระโดย ${doc.paidBy || '—'}`}>
            <div className="grid gap-3 sm:grid-cols-3">
              <F label="วันที่"><input type="date" value={doc.date} onChange={(e) => patch({ date: e.target.value })} className={field} /></F>
              {kind.days ? (
                <F label={kind.days}><input type="number" min={doc.kind === 'invoice' ? 0 : 1} value={doc.validDays}
                  onChange={(e) => patch({ validDays: Math.max(doc.kind === 'invoice' ? 0 : 1, Number(e.target.value)) })} className={field} /></F>
              ) : (
                <F label="ชำระโดย">
                  <input list="paid-by" value={doc.paidBy} onChange={(e) => patch({ paidBy: e.target.value })} className={field} />
                  <datalist id="paid-by">{PAID_BY.map((x) => <option key={x} value={x} />)}</datalist>
                </F>
              )}
              <F label={`${kind.seller} (ชื่อพิมพ์ใต้ลายเซ็น)`}>
                {issuerName
                  ? <input value={issuerName} disabled title="มาจากชื่อของบัญชีผู้ออกเอกสาร — แก้ได้ในส่วน “ชื่อและลายเซ็นของคุณ”" className={`${field} ${lockedCls}`} />
                  : <input value={doc.seller} onChange={(e) => patch({ seller: e.target.value })} placeholder="ชื่อพนักงานขาย" className={field} />}
              </F>
              <F label="อ้างอิงเอกสาร"><input value={doc.refNo} onChange={(e) => patch({ refNo: e.target.value })} placeholder="เช่น เลขใบเสนอราคา / PO" className={field} /></F>
              <label className="flex cursor-pointer items-center gap-2 self-end pb-2 text-sm font-semibold text-slate-700 sm:col-span-2">
                <input type="checkbox" checked={doc.copies} onChange={(e) => patch({ copies: e.target.checked })} className="h-4 w-4 accent-navy-800" />
                พิมพ์ต้นฉบับ + สำเนา (2 หน้า)
              </label>
              {sig && (
                <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-700 sm:col-span-3">
                  <input type="checkbox" checked={doc.signed} onChange={(e) => patch({ signed: e.target.checked })} className="h-4 w-4 accent-navy-800" />
                  ใส่ลายเซ็นและวันที่ในช่อง “{kind.sign[1]}”
                </label>
              )}
              <F label={doc.kind === 'quotation' ? 'หมายเหตุทั่วไป (ของร้านคุณ — ค่าติดตั้ง การชำระเงิน ระยะเวลา)' : 'หมายเหตุ'} className="sm:col-span-3">
                <textarea value={doc.notes} onChange={(e) => patch({ notes: e.target.value })} rows={doc.kind === 'quotation' ? 7 : 3}
                  placeholder="เว้นว่างได้ — พิมพ์เอง หรือกดปุ่มด้านล่างเพื่อใส่ข้อความสำเร็จรูป" className={field} />
              </F>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold sm:col-span-3">
                <button onClick={() => patch({ notes: addNotes(doc.notes, company.defaultNotes) })} disabled={!company.defaultNotes}
                  className="rounded-lg px-2.5 py-1.5 text-navy-700 ring-1 ring-navy-100 hover:bg-navy-50 disabled:opacity-40">+ ใส่หมายเหตุมาตรฐานของร้าน</button>
                {doc.kind === 'quotation' && productNotes(doc.lines).length > 0 && (
                  <button onClick={() => setDoc((d) => withProductNotes({ ...d, autoNotes: [] }) ?? d)}
                    className="rounded-lg px-2.5 py-1.5 text-navy-700 ring-1 ring-navy-100 hover:bg-navy-50">+ ใส่เงื่อนไขตามรุ่นจากแฟ้ม STAR-AIRE</button>
                )}
                {doc.notes && <button onClick={() => patch({ notes: '' })} className="px-1 py-1.5 text-slate-500 hover:underline">ล้างหมายเหตุ</button>}
                {isAdmin && doc.notes && doc.notes !== company.defaultNotes && (
                  <button onClick={() => { const next = { ...company, defaultNotes: doc.notes }; setCompany(next); persistCompany(next) }} className="ml-auto px-1 py-1.5 text-slate-500 hover:underline">
                    ตั้งข้อความนี้เป็นหมายเหตุมาตรฐาน
                  </button>
                )}
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600 sm:col-span-3">
                หมายเหตุจะว่างไว้จนกว่าจะพิมพ์เองหรือกดปุ่มใส่ — ระบบไม่ใส่ให้อัตโนมัติ ข้อความที่ใส่แล้วแก้หรือลบได้
                {doc.productNotes !== false && productNotes(doc.lines).length > 0 && (
                  <label className="mt-2 flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
                    <input type="checkbox" checked onChange={() => patch({ productNotes: false })} className="h-4 w-4 accent-navy-800" />
                    ใบนี้ยังพิมพ์เงื่อนไขแบบเดิมท้ายใบ (เอาติ๊กออกถ้าไม่ต้องการ)
                  </label>
                )}
              </div>
            </div>
          </Section>

          {/* company: fixed details set by the admin; everyone uploads their own signature */}
          <Section id="sec-company" icon={<Building2 size={16} />} title="ข้อมูลบริษัท · ชื่อและลายเซ็นของคุณ" subtitle={[company.name || 'ยังไม่ได้ตั้งค่า', member?.full_name ? `ผู้ออกเอกสาร: ${member.full_name}` : 'ยังไม่ได้ตั้งชื่อของคุณ'].join(' · ')}>
            <div className="grid gap-3 sm:grid-cols-2" onBlur={() => persistCompany()}>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                {isAdmin && (
                  <>
                    <label className="flex h-20 w-36 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-400 hover:border-navy-300">
                      {company.logo ? <img src={company.logo} alt="โลโก้" className="max-h-full max-w-full object-contain" /> : <span className="flex flex-col items-center text-xs"><ImagePlus size={20} />อัปโหลดโลโก้</span>}
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onImage('logo', e.target.files?.[0])} />
                    </label>
                    {company.logo && (
                      <button onClick={() => { const next = { ...company, logo: '' }; setCompany(next); persistCompany(next) }} className="text-xs font-semibold text-rose-600 hover:underline">ลบโลโก้</button>
                    )}
                  </>
                )}
                <label className="min-w-[12rem] flex-1 text-xs font-semibold text-slate-500" onBlur={(e) => { e.stopPropagation(); saveName() }}>
                  <span className="mb-1 block">ชื่อ-นามสกุลของคุณ (พิมพ์ใต้ลายเซ็น)</span>
                  <input value={nameValue} onChange={(e) => setMyNameText(e.target.value)} placeholder="เช่น สมชาย ใจดี" className={field} />
                </label>
                <div className="ml-auto flex items-center gap-3">
                  <div className="text-right text-xs text-slate-500">
                    <div className="font-semibold text-slate-700">ลายเซ็นของคุณ</div>
                    <div>ใช้กับเอกสารที่คุณเป็นผู้ออก</div>
                    {company.signature && (
                      <button onClick={() => { const next = { ...company, signature: '' }; setCompany(next); persistCompany(next) }} className="mt-0.5 font-semibold text-rose-600 hover:underline">ลบลายเซ็น</button>
                    )}
                  </div>
                  <label className="flex h-20 w-36 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white text-slate-400 hover:border-navy-300">
                    {company.signature ? <img src={company.signature} alt="ลายเซ็น" className="max-h-full max-w-full object-contain" /> : <span className="flex flex-col items-center text-xs"><PenLine size={20} />อัปโหลดลายเซ็น</span>}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onImage('signature', e.target.files?.[0])} />
                  </label>
                </div>
              </div>
              <F label="ชื่อบริษัท / ร้าน" className="sm:col-span-2"><input value={company.name} disabled={locked} onChange={(e) => setCompany({ ...company, name: e.target.value })} className={`${field} ${lockedCls}`} /></F>
              <F label="ที่อยู่" className="sm:col-span-2"><textarea value={company.address} disabled={locked} onChange={(e) => setCompany({ ...company, address: e.target.value })} rows={2} className={`${field} ${lockedCls}`} /></F>
              <F label="เลขประจำตัวผู้เสียภาษี"><input value={company.taxId} disabled={locked} onChange={(e) => setCompany({ ...company, taxId: e.target.value })} inputMode="numeric" className={`${field} ${lockedCls}`} /></F>
              <F label="สาขา"><input value={company.branch} disabled={locked} onChange={(e) => setCompany({ ...company, branch: e.target.value })} className={`${field} ${lockedCls}`} /></F>
              <div className="flex items-center gap-2 text-xs text-slate-500 sm:col-span-2">
                <span>ชื่อ ที่อยู่ เลขผู้เสียภาษี และสาขา ล็อกไว้ ใช้เหมือนกันทุกใบ</span>
                {isAdmin && (
                  <button onClick={() => setUnlocked((x) => !x)} className="font-semibold text-navy-700 hover:underline">{unlocked ? 'ล็อกกลับ' : 'ปลดล็อกเพื่อแก้ไข (แอดมิน)'}</button>
                )}
              </div>
              {isAdmin && (
                <>
                  <F label="โทรศัพท์"><input value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} className={field} /></F>
                  <F label="อีเมล"><input value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} className={field} /></F>
                  <F label="เว็บไซต์ / LINE" className="sm:col-span-2"><input value={company.website} onChange={(e) => setCompany({ ...company, website: e.target.value })} className={field} /></F>
                  <F label="ช่องทางชำระเงิน / บัญชีธนาคาร (พิมพ์บนใบเสนอราคาและใบวางบิล)" className="sm:col-span-2">
                    <textarea value={company.payment} onChange={(e) => setCompany({ ...company, payment: e.target.value })} rows={3}
                      placeholder={'โปรดโอนเงินเข้าบัญชี ชื่อบัญชี (ชื่อบริษัท)\nธนาคาร ... สาขา ... เลขที่บัญชี ...'} className={field} />
                  </F>
                </>
              )}
            </div>
          </Section>
        </div>

        <div className="flex items-baseline justify-between border-t border-slate-200 px-4 pt-2.5 text-sm sm:px-6">
          <span className="text-slate-500">{doc.lines.length} รายการ · รวมทั้งสิ้น (รวม VAT)</span>
          <span className="text-lg font-bold text-navy-900 tabular">{money(t.grand)}</span>
        </div>
        <div className="flex gap-2 px-4 pb-3 pt-2 sm:px-6">
          {editing ? (
            <button onClick={onClose} className="rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">ยกเลิกการแก้ไข</button>
          ) : (
            <button onClick={clearDoc} title="ล้างรายการในใบนี้" className="flex items-center gap-1.5 rounded-xl px-3 py-3 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
              <Trash2 size={15} /> <span className="hidden sm:inline">ล้างใบนี้</span>
            </button>
          )}
          <button onClick={() => save()} disabled={!doc.lines.length || status === 'saving'}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-navy-800 px-4 py-3 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-40">
            {status === 'saving' ? <Loader2 size={16} className="animate-spin" /> : editing ? <Save size={16} /> : <FilePlus2 size={16} />}
            {editing ? 'บันทึกการแก้ไข' : `สร้าง${kind.th}`}
          </button>
        </div>
      </section>

      {askName && linked && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true" aria-label="ชื่อลูกค้าเปลี่ยน">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-base font-bold text-navy-900">ชื่อลูกค้าไม่ตรงกับในรายชื่อ</h3>
            <p className="mt-2 text-sm text-slate-600">
              ใบนี้ผูกกับลูกค้า <b className="text-navy-900">{linked.name}</b> แต่ชื่อในใบเป็น <b className="text-navy-900">{doc.customer.name.trim()}</b>
            </p>
            <div className="mt-4 space-y-2">
              <button onClick={() => save('new')} className="block w-full rounded-xl bg-navy-800 px-4 py-3 text-left text-sm font-semibold text-white hover:bg-navy-900">
                เป็นลูกค้าอีกราย
                <span className="block text-xs font-normal text-navy-100">{sameName(customers, doc.customer.name) ? 'ใช้ลูกค้าชื่อนี้ที่มีอยู่ในรายชื่อ' : 'เพิ่มเป็นลูกค้าใหม่'} · “{linked.name}” ไม่ถูกแก้</span>
              </button>
              <button onClick={() => save('rename')} className="block w-full rounded-xl px-4 py-3 text-left text-sm font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                ลูกค้ารายเดิม แค่แก้ชื่อ
                <span className="block text-xs font-normal text-slate-500">เปลี่ยนชื่อ “{linked.name}” ในรายชื่อลูกค้าเป็นชื่อใหม่</span>
              </button>
              <button onClick={() => setAskName(false)} className="block w-full rounded-xl px-4 py-2.5 text-center text-sm font-semibold text-slate-500 hover:bg-slate-50">กลับไปแก้ไข</button>
            </div>
          </div>
        </div>
      )}

      {/* preview while creating / editing — printing and LINE come after it is created */}
      {preview && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-slate-900/70 backdrop-blur-sm">
          <div className="flex flex-wrap items-center gap-2 bg-white px-4 py-2.5 shadow-sm">
            <div className="mr-auto min-w-0">
              <div className="font-bold text-navy-900">ตัวอย่าง{kind.th} <span className="font-normal text-slate-500">{docNo}</span></div>
              <div className="text-xs text-slate-500">{editing ? 'ยังไม่ได้บันทึกการแก้ไข' : `ยังไม่ได้สร้าง — เลขที่จริงออกให้ตอนกด “สร้าง${kind.th}”`}</div>
            </div>
            <button onClick={() => setPreview(false)} className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">กลับไปแก้ไข</button>
            <button onClick={() => { setPreview(false); save() }} disabled={!doc.lines.length || status === 'saving'}
              className="flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-40">
              {editing ? <Save size={16} /> : <FilePlus2 size={16} />} {editing ? 'บันทึกการแก้ไข' : `สร้าง${kind.th}`}
            </button>
          </div>
          <div className="flex-1 overflow-auto p-4 sm:p-8" onClick={(e) => e.target === e.currentTarget && setPreview(false)}>
            <div className="flex flex-col items-start gap-6 sm:items-center" onClick={(e) => e.target === e.currentTarget && setPreview(false)}>
              {(doc.copies ? ['ต้นฉบับ', 'สำเนา'] : ['']).map((copy) => <QuotePaper key={copy} doc={{ ...doc, no: docNo, seller: issuerName || doc.seller }} company={{ ...company, signature: sig }} copy={copy} />)}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** A created document: the A4 paper with edit / LINE / print and, for quotations, receipt and cancel. */
export function DocView({ doc: saved, co, issuerId, issuerName, onClose, onEdit, onReceipt, onInvoice, tag, onConfirm, onUnconfirm, onCancel, onJob }: {
  doc: QuoteDoc
  co: CompanyState
  /** who issued the document (their signature is printed) */
  issuerId?: string
  /** the issuer's account name, printed under the signature */
  issuerName?: string
  onClose: () => void
  /** absent when the document is locked (a confirmed quotation) */
  onEdit?: () => void
  onReceipt?: () => void
  onInvoice?: () => void
  /** a state shown next to the number (billing note: paid / overdue / open) */
  tag?: { th: string; cls: string }
  /** draft quotation → confirmed (needed before billing) and back */
  onConfirm?: () => void
  onUnconfirm?: () => void
  onCancel?: () => void
  /** receipts: create the installation job */
  onJob?: () => void
}) {
  const { company } = co
  const signature = useIssuerSignature(issuerId, co)
  // name and signature belong to the issuer's account, not to the single document
  const doc = issuerName && issuerName !== saved.seller ? { ...saved, seller: issuerName } : saved
  const kind = DOC_KINDS[doc.kind]
  const t = totals(doc)
  const st = shownStatus(doc)
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const shareLine = () => {
    const text = [
      `${kind.th} ${doc.no}${doc.customer.name ? ` — ${doc.customer.name}` : ''}`,
      ...doc.lines.map((l, i) => `${i + 1}. ${l.title} × ${l.qty} ${l.unit} = ${money(lineNet(l))} บาท`),
      t.discount ? `ส่วนลด −${money(t.discount)} บาท` : '',
      `ยอดรวมทั้งสิ้น ${money(t.grand)} บาท (รวมภาษีมูลค่าเพิ่ม 7% ${money(t.vat)} บาท)`,
      t.wht ? `หัก ณ ที่จ่าย 3% −${money(t.wht)} บาท · ยอดชำระ ${money(t.payable)} บาท` : '',
      company.name ? `\n${company.name}${company.phone ? ` โทร ${company.phone}` : ''}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }
  const btn = 'flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold ring-1 ring-slate-200 hover:bg-slate-50'

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#e9eef5]">
      <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white px-4 py-2.5 shadow-sm">
        <button onClick={onClose} aria-label="ปิด" className="rounded-full p-2 text-slate-500 ring-1 ring-slate-200 hover:text-slate-900"><X size={18} /></button>
        <div className="mr-auto min-w-0">
          <div className="flex items-center gap-2 font-bold text-navy-900">
            {kind.th} {doc.no}
            {doc.kind === 'quotation' && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[st].cls}`}>{STATUS[st].th}</span>}
            {tag && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tag.cls}`}>{tag.th}</span>}
          </div>
          <div className="truncate text-xs text-slate-500">{doc.customer.name || 'ไม่ระบุลูกค้า'} · {money(t.grand)} บาท{doc.refNo ? ` · อ้างอิง ${doc.refNo}` : ''}</div>
        </div>
        {onCancel && <button onClick={onCancel} className={`${btn} text-rose-600`}><Ban size={15} /> <span className="hidden sm:inline">ยกเลิกใบนี้</span></button>}
        {onEdit && <button onClick={onEdit} className={`${btn} text-navy-800`}><Pencil size={15} /> แก้ไข</button>}
        <button onClick={shareLine} className={`${btn} text-navy-800`}><Share2 size={15} /> LINE</button>
        {onJob && (
          <button onClick={onJob} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-50">
            <Wrench size={15} /> สร้างงานบริการ
          </button>
        )}
        {onUnconfirm && <button onClick={onUnconfirm} className={`${btn} text-slate-600`}><Undo2 size={15} /> <span className="hidden sm:inline">กลับเป็นร่าง</span></button>}
        {onConfirm && (
          <button onClick={onConfirm} title="ยืนยันก่อน จึงจะออกใบวางบิลหรือใบเสร็จได้" className="flex items-center gap-1.5 rounded-xl bg-sky-700 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-800">
            <CheckCircle2 size={15} /> ยืนยันใบเสนอราคา
          </button>
        )}
        {onInvoice && <button onClick={onInvoice} className={`${btn} text-navy-800`}><FileText size={15} /> ออกใบวางบิล</button>}
        {onReceipt && (
          <button onClick={onReceipt} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            <ReceiptText size={15} /> ออกใบเสร็จ
          </button>
        )}
        <button onClick={() => window.print()} className="flex items-center gap-2 rounded-xl bg-navy-800 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-900">
          <Printer size={16} /> พิมพ์ / PDF
        </button>
      </div>
      <div className="flex-1 overflow-auto p-4 sm:p-8 print:overflow-visible print:p-0">
        <div className="print-area flex flex-col items-start gap-6 sm:items-center print:block">
          {(doc.copies ? ['ต้นฉบับ', 'สำเนา'] : ['']).map((copy) => <QuotePaper key={copy} doc={doc} company={{ ...company, signature }} copy={copy} />)}
        </div>
      </div>
    </div>
  )
}

/* ───────────────────────── editor pieces ───────────────────────── */

function F({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block text-xs font-semibold text-slate-500 ${className}`}>
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  )
}

function Row({ k, v, tone = '', muted }: { k: string; v: string; tone?: string; muted?: boolean }) {
  return (
    <div className={`flex justify-between ${muted ? 'text-xs text-slate-500' : ''}`}>
      <span className={muted ? '' : 'text-slate-500'}>{k}</span>
      <span className={tone}>{v}</span>
    </div>
  )
}

function Section({ id, icon, title, subtitle, defaultOpen, children }: { id?: string; icon: ReactNode; title: string; subtitle?: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details id={id} open={defaultOpen} className="group scroll-mt-4 rounded-2xl ring-1 ring-slate-200">
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-50 text-navy-700">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-navy-900">{title}</span>
          {subtitle && <span className="block truncate text-xs text-slate-500">{subtitle}</span>}
        </span>
        <ChevronDown size={16} className="text-slate-400 transition group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-4">{children}</div>
    </details>
  )
}

function LineEditor({ line: l, index, last, cost, lockCost, onChange, onRemove, onDuplicate, onMove }: {
  line: QuoteLine; index: number; last: boolean; cost: number | null
  /** the cost comes from the shop's tables and cannot be typed over (a service line, for sales) */
  lockCost?: boolean
  onChange: (p: Partial<QuoteLine>) => void; onRemove: () => void; onDuplicate: () => void; onMove: (d: -1 | 1) => void
}) {
  const icon = 'rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30'
  const small = 'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-right text-sm tabular outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100'
  // profit per unit before VAT, after this line's discount
  const unitProfit = l.qty && cost != null ? exVat(lineNet(l) / l.qty) - cost : 0
  return (
    <li className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
      <div className="flex items-start gap-2">
        <span className="mt-2 w-5 shrink-0 text-center text-xs font-bold text-slate-400">{index + 1}</span>
        <div className="min-w-0 flex-1 space-y-1.5">
          <input value={l.title} onChange={(e) => onChange({ title: e.target.value })} placeholder="ชื่อรายการ เช่น ค่าติดตั้ง, แอร์ติดผนัง 12,000 BTU"
            className="w-full rounded-lg border border-transparent px-2 py-1 text-sm font-semibold text-slate-800 outline-none hover:border-slate-200 focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
          <textarea value={l.desc} onChange={(e) => onChange({ desc: e.target.value })} placeholder="รายละเอียด (ไม่บังคับ) — ขึ้นบรรทัดใหม่ได้" rows={Math.max(1, Math.min(5, l.desc.split('\n').length))}
            className="w-full resize-y rounded-lg border border-transparent px-2 py-1 text-xs text-slate-600 outline-none hover:border-slate-200 focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
        </div>
        <div className="flex shrink-0 flex-col">
          <button onClick={() => onMove(-1)} disabled={index === 0} aria-label="เลื่อนขึ้น" className={icon}><ArrowUp size={13} /></button>
          <button onClick={() => onMove(1)} disabled={last} aria-label="เลื่อนลง" className={icon}><ArrowDown size={13} /></button>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-[0.8fr_0.8fr_1.3fr_1.5fr] items-end gap-2 pl-7 text-[11px] font-semibold text-slate-500">
        <label>จำนวน<input type="number" min={0} step="any" value={l.qty} onChange={(e) => onChange({ qty: Math.max(0, Number(e.target.value)) })} className={small} /></label>
        <label>หน่วย<input value={l.unit} onChange={(e) => onChange({ unit: e.target.value })} className={`${small} text-left`} /></label>
        <label>ราคา/หน่วย (รวม VAT)<input type="number" min={0} step="any" value={l.price} onChange={(e) => onChange({ price: Math.max(0, Number(e.target.value)) })} className={small} />
        </label>
        <LineDiscountField line={l} onChange={onChange} />
      </div>
      <div className="mt-2 flex items-center gap-1 pl-7">
        {cost == null ? null : l.list != null || lockCost ? (
          <span className={`text-[11px] ${unitProfit < 0 ? 'font-semibold text-rose-600' : 'text-slate-400'}`}>
            ทุน {money(cost)} (ก่อน VAT) · {unitProfit < 0 ? `ขาดทุน ${money(-unitProfit)}` : `กำไร ${money(unitProfit)}`}/หน่วย
          </span>
        ) : (
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400" title="เงินที่จ่ายจริงต่อหน่วย เช่น ค่าช่างติดตั้ง">ทุน/หน่วย
            <input type="number" min={0} step="any" value={l.cost || ''} placeholder="ไม่บังคับ" onChange={(e) => onChange({ cost: Math.max(0, Number(e.target.value)) })}
              className="w-24 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-right text-xs tabular outline-none focus:border-navy-500" />
          </label>
        )}
        <span className="ml-auto mr-1 text-sm font-bold text-navy-800 tabular">{money(lineNet(l))}</span>
        <button onClick={onDuplicate} title="ทำซ้ำรายการนี้" aria-label="ทำซ้ำ" className={icon}><Copy size={14} /></button>
        <button onClick={onRemove} title="ลบรายการ" aria-label="ลบรายการ" className="rounded-md p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
      </div>
    </li>
  )
}

/** 8.7327 → "8.7327%" */
const discountLabel = (pct: number) => `${pct}%`

/** Per-line discount: ready-made 3% steps, or a custom % or baht amount. */
function LineDiscountField({ line: l, onChange }: { line: QuoteLine; onChange: (p: Partial<QuoteLine>) => void }) {
  const [custom, setCustom] = useState<'pct' | 'baht' | null>(null)
  const preset = !l.discount ? 'none' : l.discountType === 'percent' ? (CHAINED_3.some((c) => c.pct === l.discount) ? String(l.discount) : 'pct') : 'baht'
  const choice = custom ?? preset
  const box = 'w-full rounded-lg border border-slate-300 bg-white px-1.5 py-1.5 text-sm text-slate-800 tabular outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100'
  return (
    <label>ส่วนลด
      <div className="flex gap-1">
        <select value={choice} aria-label="ส่วนลดรายการ"
          onChange={(e) => {
            const v = e.target.value
            if (v === 'pct' || v === 'baht') {
              setCustom(v)
              onChange({ discountType: v === 'pct' ? 'percent' : 'baht', discount: 0 })
            } else {
              setCustom(null)
              onChange(v === 'none' ? { discount: 0 } : { discount: Number(v), discountType: 'percent' })
            }
          }}
          className={`${box} min-w-0 flex-1 font-semibold`}>
          <option value="none">ไม่ลด</option>
          {CHAINED_3.map((c) => <option key={c.pct} value={String(c.pct)}>{c.label}</option>)}
          <option value="pct">กำหนด %</option>
          <option value="baht">กำหนด บาท</option>
        </select>
        {(choice === 'pct' || choice === 'baht') && (
          <input type="number" min={0} step="any" value={l.discount || ''} placeholder={choice === 'pct' ? '%' : 'บาท'} aria-label={choice === 'pct' ? 'ส่วนลด %' : 'ส่วนลด บาท'}
            onChange={(e) => onChange({ discount: Math.max(0, Number(e.target.value)) })} className={`${box} w-16 text-right`} />
        )}
      </div>
    </label>
  )
}

export function PricingSection({ pricing: p, setP }: { pricing: Pricing; setP: (p: Partial<Pricing>) => void }) {
  const ex = 38900
  const sell = sellPrice(ex, p)
  const numIn = (value: number, on: (n: number) => void, label: string, w = 'w-20') => (
    <input type="number" min={0} step="any" value={value || ''} placeholder="0" aria-label={label} onChange={(e) => on(Math.max(0, Number(e.target.value)))}
      className={`${w} rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-right text-sm tabular outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100`} />
  )
  const modes = [
    { v: 'incl', t: 'ลูกค้าจ่ายเท่าราคาแฟ้ม', d: 'ราคาแฟ้มรวม VAT แล้ว — 38,900 = ลูกค้าจ่าย 38,900' },
    { v: 'plus', t: 'ราคาแฟ้ม + VAT 7%', d: '38,900 + VAT = ลูกค้าจ่าย 41,623' },
  ] as const
  return (
    <Section icon={<Wrench size={16} />} title="ตั้งราคา / ทุน"
      subtitle={`${p.mode === 'incl' ? 'ราคาแฟ้มรวม VAT' : 'ราคาแฟ้ม + VAT'} · ทุน dealer −${p.dealer}%${Object.keys(p.prices ?? {}).length ? ` (กรอกเอง ${Object.keys(p.prices ?? {}).length} รุ่น)` : ''}${p.ship ? ` · ค่าส่ง ${money(p.ship)}/เครื่อง` : ''}${p.markup ? ` · กำไรเพิ่ม ${p.markup}%` : ''}`}>
      <div className="space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          {modes.map((m) => (
            <button key={m.v} onClick={() => setP({ mode: m.v })}
              className={`rounded-xl px-3 py-2.5 text-left ring-1 ${p.mode === m.v ? 'bg-navy-50 ring-2 ring-navy-700' : 'ring-slate-200 hover:bg-slate-50'}`}>
              <div className="font-semibold text-slate-800">{m.t}</div>
              <div className="text-xs text-slate-500">{m.d}</div>
            </button>
          ))}
        </div>
        <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-2 text-slate-600"><span>ส่วนลด dealer จากราคาแฟ้ม<span className="block text-[11px] font-normal text-slate-400">ใช้กับรุ่นที่ยังไม่ได้กรอกในหน้า “ราคาทุน”</span></span><span className="flex items-center gap-1">{numIn(p.dealer, (n) => setP({ dealer: Math.min(n, 99) }), 'ส่วนลด dealer')}%</span></label>
          <label className="flex items-center justify-between gap-2 text-slate-600">กำไรเพิ่ม<span className="flex items-center gap-1">{numIn(p.markup, (n) => setP({ markup: n }), 'กำไรเพิ่ม')}%</span></label>
          <label className="flex items-center justify-between gap-2 text-slate-600">ค่าขนส่งต่อเครื่อง<span className="flex items-center gap-1">{numIn(p.ship, (n) => setP({ ship: n }), 'ค่าขนส่งต่อเครื่อง', 'w-24')}บาท</span></label>
          <label className="flex cursor-pointer items-center gap-2 text-slate-600">
            <input type="checkbox" checked={p.shipVat} onChange={(e) => setP({ shipVat: e.target.checked })} className="h-4 w-4 accent-navy-800" />
            ขนส่งออกใบกำกับภาษีให้
          </label>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600 tabular">
          ตัวอย่าง ราคาแฟ้ม {money(ex)} → ราคาขาย (รวม VAT) <b className="text-slate-800">{money(sell)}</b>
          <br />ทุนจริง {money(unitCostOf(ex, p))} ก่อน VAT (dealer {money(ex * (1 - p.dealer / 100))} รวม VAT{p.ship ? ` + ค่าส่ง ${money(p.ship)}` : ''}) · กำไร <b className="text-slate-800">{money(exVat(sell) - unitCostOf(ex, p))}</b>/เครื่อง
        </div>
        <p className="text-[11px] text-slate-400">ค่าขนส่งบวกเข้าราคาแอร์ให้ลูกค้า (ไม่แยกบรรทัด) และไม่คิดกับอุปกรณ์เสริม · ตั้งค่านี้เก็บในเครื่องนี้ · ใช้กับรายการที่เพิ่มใหม่เท่านั้น ราคาในใบที่ทำไว้แล้วไม่เปลี่ยน</p>
      </div>
    </Section>
  )
}

/* ───────────────────────── printed document ───────────────────────── */

const exact = { printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' } as const

/** A4 document in the FlowAccount layout: quotation, billing note/invoice or receipt. */
function QuotePaper({ doc, company, copy }: { doc: QuoteDoc; company: Company; copy: string }) {
  const t = totals(doc)
  const c = doc.customer
  const kind = DOC_KINDS[doc.kind]
  const anyLineDiscount = doc.lines.some((l) => l.discount > 0)
  const info = (label: string, value: string) =>
    value ? (
      <div className="flex gap-3">
        <span className="w-24 shrink-0 text-navy-700">{label}</span>
        <span className="min-w-0 flex-1">{value}</span>
      </div>
    ) : null
  const sumRow = (label: string, value: number, bold = false) => (
    <div className={`flex justify-end gap-4 ${bold ? 'font-bold text-slate-900' : ''}`}>
      <span className="text-navy-700">{label}</span>
      <span className="w-32 text-right">{money(value)} บาท</span>
    </div>
  )
  const showPayment = doc.kind !== 'receipt' && company.payment.trim()

  return (
    <div className="relative mx-auto flex min-h-[1123px] w-[794px] shrink-0 flex-col overflow-hidden bg-white px-12 py-10 text-[12px] leading-relaxed text-slate-800 shadow-xl shadow-navy-900/10 print:min-h-[264mm] print:w-full print:p-0 print:shadow-none">
      {/* corner mark */}
      <div className="absolute right-6 top-0 h-16 w-16 bg-navy-800 [clip-path:polygon(0_0,100%_0,100%_100%)] print:right-0" style={exact} />

      {/* title row */}
      <div className="flex items-start justify-between gap-6 pr-14">
        <div className="min-h-12">{company.logo && <img src={company.logo} alt="" className="max-h-20 max-w-[160px] object-contain" />}</div>
        <div className="text-center">
          <div className="text-[24px] font-bold leading-tight text-navy-800">{kind.th}</div>
          <div className="text-[11px] text-slate-500">{copy || kind.en}</div>
        </div>
      </div>

      {/* seller + document info */}
      <div className="mt-4 grid grid-cols-[1.35fr_1fr] gap-8">
        <div className="min-w-0">
          <div className="font-semibold text-slate-900">
            {company.name || '[ชื่อบริษัทของคุณ — ตั้งค่าในหัวข้อ “ข้อมูลบริษัท”]'}
            {company.branch ? <span className="font-normal"> ({company.branch})</span> : null}
          </div>
          {company.address && <div className="whitespace-pre-line">{company.address}</div>}
          {company.taxId && <div>เลขประจำตัวผู้เสียภาษี {company.taxId}</div>}
          {company.phone && <div>โทร. {company.phone}</div>}
          {(company.email || company.website) && <div>{[company.email, company.website].filter(Boolean).join(' · ')}</div>}
        </div>
        <div className="self-start space-y-0.5 border-y border-slate-300 py-2">
          {info('เลขที่', doc.no)}
          {info('วันที่', thaiDate(doc.date))}
          {kind.due && info(kind.due, thaiDate(addDays(doc.date, doc.validDays)))}
          {info('อ้างอิง', doc.refNo)}
          {info(kind.seller, doc.seller)}
        </div>
      </div>

      {/* customer */}
      <div className="mt-4 max-w-[60%]">
        <div className="text-navy-700">ลูกค้า</div>
        <div className="font-semibold text-slate-900">{c.name || '—'}{c.branch ? <span className="font-normal"> ({c.branch})</span> : null}</div>
        {c.address && <div className="whitespace-pre-line">{c.address}</div>}
        {c.taxId && <div>เลขประจำตัวผู้เสียภาษี {c.taxId}</div>}
        {(c.contact || c.phone || c.email) && <div>{[c.contact && `ผู้ติดต่อ ${c.contact}`, c.phone && `โทร. ${c.phone}`, c.email].filter(Boolean).join(' · ')}</div>}
      </div>

      {/* items */}
      <div className="mt-5 text-right text-[11px] text-slate-500">ราคารวมภาษีมูลค่าเพิ่มแล้ว</div>
      <table className="mt-1 w-full border-collapse tabular">
        <thead>
          <tr className="border-y border-slate-300 text-slate-700">
            <th className="w-9 py-1.5 text-center font-semibold">#</th>
            <th className="px-2 py-1.5 text-center font-semibold">รายละเอียด</th>
            <th className="w-20 px-2 py-1.5 text-center font-semibold">จำนวน</th>
            <th className="w-28 px-2 py-1.5 text-right font-semibold">ราคาต่อหน่วย</th>
            {anyLineDiscount && <th className="w-20 px-2 py-1.5 text-right font-semibold">ส่วนลด</th>}
            <th className="w-28 px-2 py-1.5 text-right font-semibold">ยอดรวม</th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={l.key} className="break-inside-avoid border-b border-slate-200 align-top">
              <td className="py-2 text-center">{i + 1}</td>
              <td className="px-2 py-2">
                <div className="text-slate-900">{l.title || '—'}</div>
                {l.desc && <div className="whitespace-pre-line text-[11px] text-slate-500">{l.desc}</div>}
              </td>
              <td className="px-2 py-2 text-center">{num(l.qty)} {l.unit}</td>
              <td className="px-2 py-2 text-right">{money(l.price)}</td>
              {anyLineDiscount && <td className="px-2 py-2 text-right">{!l.discount ? '-' : l.discountType === 'percent' ? discountLabel(l.discount) : money(lineDiscount(l))}</td>}
              <td className="px-2 py-2 text-right">{money(anyLineDiscount ? lineNet(l) : lineGross(l))}</td>
            </tr>
          ))}
          {doc.lines.length === 0 && (
            <tr className="border-b border-slate-200"><td colSpan={6} className="py-8 text-center text-slate-400">ยังไม่มีรายการ</td></tr>
          )}
        </tbody>
      </table>

      {/* totals */}
      <div className="mt-3 grid break-inside-avoid grid-cols-[1fr_auto] items-end gap-6 tabular">
        <div className="pb-1">({bahtText(t.grand)})</div>
        <div className="space-y-1">
          {/* reads top to bottom: before VAT + VAT = total */}
          {t.discount > 0 && sumRow('รวมเป็นเงิน', t.sum)}
          {t.discount > 0 && sumRow(doc.discountType === 'percent' ? `ส่วนลด ${discountLabel(doc.discount)}` : 'ส่วนลด', t.discount)}
          {sumRow('ราคาไม่รวมภาษีมูลค่าเพิ่ม', t.preVat)}
          {sumRow('ภาษีมูลค่าเพิ่ม 7%', t.vat)}
          {sumRow('จำนวนเงินรวมทั้งสิ้น', t.grand, true)}
        </div>
      </div>
      {t.wht > 0 && (
        <div className="mt-2 ml-auto w-80 space-y-1 border-t border-slate-300 pt-2 tabular">
          {sumRow('หักภาษี ณ ที่จ่าย 3%', t.wht)}
          {sumRow(doc.kind === 'receipt' ? 'ยอดรับชำระ' : 'ยอดชำระ', t.payable, true)}
        </div>
      )}

      {/* notes */}
      <div className="mt-5 space-y-3 break-inside-avoid">
        {doc.kind === 'receipt' && doc.paidBy && (
          <div><span className="text-navy-700">ชำระโดย</span> {doc.paidBy}</div>
        )}
        {doc.notes && (
          <div>
            <div className="text-navy-700">หมายเหตุ</div>
            <div className="whitespace-pre-line text-[11px] leading-relaxed">{doc.notes}</div>
          </div>
        )}
        {showPayment && (
          <div>
            <div className="text-navy-700">ช่องทางการชำระเงิน</div>
            <div className="whitespace-pre-line text-[11px] leading-relaxed">{company.payment}</div>
          </div>
        )}
        {doc.productNotes !== false && productNotes(doc.lines).length > 0 && (
          <div>
            <div className="text-navy-700">เงื่อนไขตามรุ่นสินค้า <span className="text-slate-400">(ตามแฟ้มราคาผู้ผลิต)</span></div>
            <ProductNotesList lines={doc.lines} className="text-[11px] leading-relaxed" />
          </div>
        )}
      </div>

      {/* signatures: customer side · company side */}
      <div className="mt-auto grid break-inside-avoid grid-cols-2 gap-10 pt-12 text-center">
        {[
          { org: c.name || 'ลูกค้า', role: kind.sign[0], name: c.contact, sig: '', date: '' },
          {
            org: company.name || 'บริษัท', role: kind.sign[1], name: doc.seller,
            sig: doc.signed ? company.signature : '', date: doc.signed && company.signature ? thaiDate(doc.date) : '',
          },
        ].map((s) => (
          <div key={s.role} className="rounded-sm border border-slate-200 px-4 pb-3 pt-2">
            <div className="truncate text-[11px] text-navy-700">ในนาม {s.org}</div>
            <div className="mt-2 grid grid-cols-2 items-start gap-4">
              <div>
                <div className="relative h-12">
                  {/* the signature's lower edge overlaps the dotted line, like a pen signature */}
                  {s.sig && <img src={s.sig} alt="" className="absolute -bottom-6 left-1/2 max-h-12 max-w-[95%] -translate-x-1/2 object-contain mix-blend-multiply" />}
                </div>
                <div className="border-b border-dotted border-slate-400 pb-0.5">{'\u00a0'}</div>
                {/* printed name under the signing line, as on Thai forms */}
                {s.name && <div className="-mx-10 mt-1 whitespace-nowrap text-[12px] text-slate-700">({s.name})</div>}
                <div className="mt-1 text-[11px]">{s.role}</div>
              </div>
              <div>
                <div className="h-12" />
                <div className="border-b border-dotted border-slate-400 pb-0.5 text-slate-700">{s.date || '\u00a0'}</div>
                <div className="mt-1 text-[11px]">วันที่</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ProductNotesList({ lines, className, empty }: { lines: QuoteLine[]; className?: string; empty?: string }) {
  const groups = productNotes(lines)
  if (!groups.length) return empty ? <div className={className}>{empty}</div> : null
  const single = groups.length === 1
  return (
    <div className={`space-y-1 ${className ?? ''}`}>
      {groups.map((g) => (
        <div key={g.label}>
          {!single && <div className="font-semibold text-slate-700">{g.lines.length ? `${lineRefs(g.lines)} (${g.label})` : g.label}</div>}
          <ul>
            {g.notes.map((n) => <li key={n}>- {n}</li>)}
          </ul>
        </div>
      ))}
    </div>
  )
}
