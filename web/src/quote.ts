import type { Company, Customer, DocKind, DocStatus, QuoteDoc, QuoteLine, Series } from './types'
import { catalog, isKit } from './lib'

/** The company this site issues documents for — used wherever the profile leaves a field empty. */
export const emptyCompany: Company = {
  name: 'บริษัท เซต บี โซลูชันส์ จำกัด',
  branch: 'สำนักงานใหญ่',
  taxId: '0655559000218',
  address: '276/20 ถนนพิชัยสงคราม ตำบลในเมือง\nอำเภอเมืองพิษณุโลก จังหวัดพิษณุโลก 65000',
  phone: '', email: '', website: '', logo: '',
  defaultNotes: [
    '- ราคาเครื่องปรับอากาศเป็นราคาเฉพาะตัวเครื่อง ยังไม่รวมค่าติดตั้ง (เว้นแต่ระบุเป็นรายการในใบเสนอราคานี้)',
    '- ไม่รวมท่อน้ำยาส่วนที่เกิน สายไฟ เบรกเกอร์ และงานระบบไฟฟ้าเพิ่มเติม',
    '- ไม่รวมงานเจาะ/รื้อถอน งานฝ้า งานโครงเหล็ก และงานที่สูงที่ต้องใช้นั่งร้าน',
    '- การรับประกันเป็นไปตามเงื่อนไขของผู้ผลิต ไม่ครอบคลุมความเสียหายจากการใช้งานผิดวิธี ไฟตก-ไฟเกิน ภัยธรรมชาติ และการล้างทำความสะอาด',
    '- ชำระมัดจำ 50% เมื่อยืนยันการสั่งซื้อ ส่วนที่เหลือชำระเมื่อส่งมอบ/ติดตั้งแล้วเสร็จ',
    '- ระยะเวลาส่งสินค้าและติดตั้งประมาณ 7–15 วันหลังได้รับมัดจำ',
  ].join('\n'),
  payment: '',
  signature: '',
}

export const DOC_KINDS: Record<DocKind, { th: string; en: string; prefix: string; short: string; seller: string; days?: string; due?: string; sign: [string, string] }> = {
  quotation: { th: 'ใบเสนอราคา', en: 'Quotation', prefix: 'QT', short: 'เสนอราคา', seller: 'ผู้เสนอราคา', days: 'ยืนราคา (วัน)', due: 'ยืนราคาถึง', sign: ['ผู้สั่งซื้อสินค้า', 'ผู้อนุมัติ'] },
  invoice: { th: 'ใบวางบิล/ใบแจ้งหนี้', en: 'Billing Note / Invoice', prefix: 'BL', short: 'วางบิล', seller: 'ผู้ขาย', days: 'เครดิต (วัน)', due: 'ครบกำหนด', sign: ['ผู้รับวางบิล', 'ผู้วางบิล'] },
  receipt: { th: 'ใบเสร็จรับเงิน', en: 'Receipt', prefix: 'RE', short: 'ใบเสร็จ', seller: 'ผู้ขาย', sign: ['ผู้จ่ายเงิน', 'ผู้รับเงิน'] },
}
export const PAID_BY = ['โอนเงิน', 'เงินสด', 'เช็ค', 'บัตรเครดิต']

export const emptyCustomer: Customer = { code: '', name: '', taxId: '', branch: '', address: '', contact: '', phone: '', email: '' }

export const uid = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 13)

const todayIso = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * QT-202612-0001 — year (Christian era) + month of the document date, running number among `existing`;
 * a new month or year starts again at 0001 by itself.
 * Only a preview: the database issues the real number when the document is first saved.
 */
export function nextQuoteNo(existing: string[], kind: DocKind = 'quotation', date = todayIso()) {
  const d = new Date(`${date}T00:00:00`)
  const prefix = `${DOC_KINDS[kind].prefix}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}-`
  const max = existing
    .filter((n) => n.startsWith(prefix))
    .map((n) => Number(n.slice(prefix.length)))
    .filter(Number.isFinite)
    .reduce((a, b) => Math.max(a, b), 0)
  return prefix + String(max + 1).padStart(4, '0')
}

export function newDoc(no: string, notes = '', kind: DocKind = 'quotation'): QuoteDoc {
  return { kind, no, refNo: '', copies: kind !== 'quotation', paidBy: kind === 'receipt' ? PAID_BY[0] : '', date: todayIso(), validDays: kind === 'invoice' ? 0 : 30, customer: { ...emptyCustomer }, lines: [], discount: 0, discountType: 'percent', withholding: false, productNotes: false, notes, autoNotes: [], vatIncluded: true, signed: true, seller: '', status: 'draft', sourceId: '', customerId: '' }
}

/** Accepts lines saved by older versions ({label, desc, model, price, qty}). */
export function normalizeLine(l: Partial<QuoteLine> & { label?: string }): QuoteLine {
  const legacy = l.title == null
  return {
    key: legacy ? uid() : (l.key ?? uid()),
    ref: l.ref ?? (legacy ? l.key : undefined),
    seriesId: l.seriesId,
    model: l.model,
    btu: l.btu ?? null,
    title: l.title ?? (l.desc || l.model || l.label || ''),
    desc: legacy ? (l.model && l.desc ? `รุ่น ${l.model}` : '') : (l.desc ?? ''),
    qty: Number(l.qty) || 1,
    unit: l.unit ?? 'ชุด',
    price: Number(l.price) || 0,
    discount: Number(l.discount) || 0,
    discountType: l.discountType ?? 'baht',
    ...(l.cost != null ? { cost: Number(l.cost) } : {}),
    ...(l.list != null ? { list: Number(l.list) } : {}),
    ...(l.svc ? { svc: l.svc } : {}),
  }
}

export function normalizeDoc(d: Partial<QuoteDoc> & { discounts?: number[] }): QuoteDoc {
  // older docs stored chained % discounts, e.g. [3, 3, 3]
  const legacyPct = d.discounts?.length ? r2((1 - d.discounts.reduce((f, x) => f * (1 - x / 100), 1)) * 100) : 0
  const { discounts: _legacy, ...rest } = d
  void _legacy
  const doc = normalizeFields(d, rest, legacyPct)
  return doc.vatIncluded ? doc : toVatIncluded(doc)
}

/** Documents made before 2026-12-08 stored prices before VAT; same totals, shown VAT-inclusive. */
function toVatIncluded(doc: QuoteDoc): QuoteDoc {
  const up = (n: number) => r2((n * (100 + VAT_RATE)) / 100)
  return {
    ...doc,
    vatIncluded: true,
    discount: doc.discountType === 'baht' ? up(doc.discount) : doc.discount,
    lines: doc.lines.map((l) => ({ ...l, price: up(l.price), discount: l.discountType === 'percent' ? l.discount : up(l.discount) })),
  }
}

function normalizeFields(d: Partial<QuoteDoc>, rest: Partial<QuoteDoc>, legacyPct: number): QuoteDoc {
  return {
    ...newDoc(d.no ?? '', '', d.kind ?? 'quotation'),
    ...rest,
    discount: d.discount ?? legacyPct,
    discountType: d.discountType ?? 'percent',
    withholding: d.withholding ?? false,
    productNotes: d.productNotes ?? true,
    autoNotes: d.autoNotes ?? [],
    signed: d.signed ?? true,
    vatIncluded: d.vatIncluded ?? false,
    customer: { ...emptyCustomer, ...(d.customer ?? {}) },
    lines: (d.lines ?? []).map(normalizeLine),
  }
}

const r2 = (n: number) => Math.round(n * 100) / 100

export const lineGross = (l: QuoteLine) => r2(l.qty * l.price)
/** Discount of a line in baht: a % of the line or a fixed amount. */
export const lineDiscount = (l: QuoteLine) =>
  Math.min(lineGross(l), l.discountType === 'percent' ? r2((lineGross(l) * Math.min(l.discount || 0, 100)) / 100) : l.discount || 0)
export const lineNet = (l: QuoteLine) => r2(lineGross(l) - lineDiscount(l))

export const VAT_RATE = 7
export const WHT_RATE = 3

/**
 * Prices include VAT: subtotal − discount = grand total; VAT 7% is taken out of it.
 * Withholding 3% is on the amount before VAT.
 */
export function totals(doc: Pick<QuoteDoc, 'lines' | 'discount' | 'discountType' | 'withholding'>) {
  const sum = r2(doc.lines.reduce((a, l) => a + lineNet(l), 0))
  const d = Math.max(0, doc.discount || 0)
  const discount = Math.min(sum, r2(doc.discountType === 'percent' ? (sum * Math.min(d, 100)) / 100 : d))
  const grand = r2(sum - discount)
  const preVat = exVat(grand)
  const vat = r2(grand - preVat)
  const wht = doc.withholding ? r2((preVat * WHT_RATE) / 100) : 0
  return { sum, discount, afterDiscount: grand, preVat, vat, grand, wht, payable: r2(grand - wht) }
}

/** Catalog prices include VAT; quotations add VAT on top, so store them before VAT. */
export const exVat = (priceInclVat: number) => r2((priceInclVat * 100) / (100 + VAT_RATE))

/** Catalog price of a line (older drafts only kept the pre-VAT cost). */
export const listOf = (l: QuoteLine) => l.list ?? (l.cost != null ? r2((l.cost * (100 + VAT_RATE)) / 100) : l.price)

/**
 * Drafts made before 2026-12-08 priced catalog lines from the pre-VAT cost (38,900 → 36,355.14).
 * Re-base them on the catalog price, keeping the same profit %. Lines already converted are left alone.
 */
export function rebaseOldLines(lines: QuoteLine[]): QuoteLine[] | null {
  // only catalog lines (they have a series); own lines keep a typed cost and no catalog price
  const old = (l: QuoteLine) => l.cost != null && l.list == null && !!l.seriesId
  if (!lines.some(old)) return null
  return lines.map((l) => {
    if (!old(l)) return l
    const list = listOf(l)
    // `price` is VAT-inclusive by now; the old margin was price-before-VAT ÷ cost
    return { ...l, list, price: r2(l.cost ? (exVat(l.price) / l.cost) * list : l.price) }
  })
}

/* ── Pricing: how a catalog price turns into a selling price and a real cost ── */

export interface Pricing {
  /** 'incl': catalog price is what the customer pays incl. VAT · 'plus': catalog price + VAT */
  mode: 'incl' | 'plus'
  /** extra profit % on top of the base price */
  markup: number
  /** dealer discount off the catalog price (catalog 38,900 → dealer 33,259.50 = 14.5%) */
  dealer: number
  /** shipping paid per unit, as invoiced */
  ship: number
  /** the shipping company issues a tax invoice (its VAT is claimable) */
  shipVat: boolean
  /** recorded dealer prices incl. VAT by catalog item key; models without one use `dealer` % */
  prices?: Record<string, number>
}
export const defaultPricing: Pricing = { mode: 'incl', markup: 0, dealer: 14.5, ship: 0, shipVat: true }

/** Shipping per unit as a cost before VAT. */
export const shipCost = (p: Pricing) => (p.shipVat ? exVat(p.ship) : p.ship)
/** Selling price incl. VAT for a catalog price; shipping is passed on to the customer at cost. */
export const sellPrice = (list: number, p: Pricing) =>
  r2(withMarkup(p.mode === 'incl' ? list : (list * (100 + VAT_RATE)) / 100, p.markup) + (shipCost(p) * (100 + VAT_RATE)) / 100)
/** What one unit really costs, before VAT: dealer price + shipping. */
/** What STAR-AIRE charges for one unit incl. VAT: the recorded dealer price, else catalog − dealer %. */
export const dealerPrice = (list: number, p: Pricing, ref?: string) => {
  const own = ref ? p.prices?.[ref] : undefined
  return own != null && own > 0 ? own : r2(list * (1 - p.dealer / 100))
}
export const unitCost = (list: number, p: Pricing, ref?: string) => r2(exVat(dealerPrice(list, p, ref)) + shipCost(p))
/** VAT paid on one unit that can be claimed back. */
export const unitInputVat = (list: number, p: Pricing, ref?: string) => {
  const dealer = dealerPrice(list, p, ref)
  return r2(dealer - exVat(dealer) + (p.shipVat ? p.ship - exVat(p.ship) : 0))
}
/** Shipping is per air-conditioner; accessories and solar panel kits travel with it. */
export const pricingFor = (l: Pick<QuoteLine, 'seriesId'>, p: Pricing): Pricing => (l.seriesId === 'acc' || isKit(l.seriesId) ? { ...p, ship: 0 } : p)
/** Selling price of a catalog line under the current pricing (null for own lines). */
export const lineSellPrice = (l: QuoteLine, p: Pricing) => (l.list != null ? sellPrice(l.list, pricingFor(l, p)) : null)
/** Cost of a line before VAT: catalog lines from the pricing, own lines from what was typed. */
export const lineCost = (l: QuoteLine, p: Pricing) => (l.list != null ? unitCost(l.list, pricingFor(l, p), l.ref) : (l.cost ?? 0))

/** Profit and VAT to pay for a document — shown to the seller only. */
export function profitOf(doc: QuoteDoc, p: Pricing) {
  const t = totals(doc)
  const cost = r2(doc.lines.reduce((a, l) => a + lineCost(l, p) * l.qty, 0))
  const inputVat = r2(doc.lines.reduce((a, l) => a + (l.list != null ? unitInputVat(l.list, pricingFor(l, p), l.ref) * l.qty : 0), 0))
  const profit = r2(t.preVat - cost)
  return { cost, profit, pct: cost ? r2((profit / cost) * 100) : 0, inputVat, vatToPay: r2(t.vat - inputVat), missingCost: doc.lines.some((l) => l.list == null && !l.cost) }
}

/** Ready-made discounts: 3% taken 1, 2 or 3 times in a row, shown as the real % (3%, 5.91%, 8.7327%). */
export const CHAINED_3 = [1, 2, 3].map((n) => {
  const pct = Math.round((1 - 0.97 ** n) * 1e6) / 1e4
  return { label: `${pct}%`, pct }
})

/** A price plus a profit margin in %. */
export const withMarkup = (cost: number, markupPct: number) => r2(cost * (1 + (markupPct || 0) / 100))

/* ── Per-model conditions taken from the price book ───────────────────────
   The book's notes mix dealer-only facts (wholesale price, VAT included,
   effective date) with technical details and things the customer must know.
   Only the last group is printed, rewritten for the customer. */

const CUSTOMER_NOTE = /ไม่รวม|ไม่มี|ท่อสำเร็จ|รีโมท|ใช้กับแผง|หัวฉีดน้ำยา|อุปกรณ์(ที่ใส่)?ในคอนเดนซิ่ง/
const DEALER_ONLY = /ขายส่ง|เริ่มใช้ตั้งแต่|เปลี่ยนแปลงได้|รวมภาษีมูลค่าเพิ่ม/
const toNum = (x: string) => Number(x.replace(/,/g, ''))
const BTU = '(?:btu|บีทียู)'

type Fit = 'all' | 'some' | 'none'

/** Whether a note limited to certain sizes covers all, some or none of the quoted units. */
function sizeFit(note: string, btus: number[]): Fit {
  let test: ((b: number) => boolean) | null = null
  const range = note.match(new RegExp(`ขนาด\\s*([\\d,.]+)\\s*-\\s*([\\d,.]+)\\s*${BTU}`, 'i'))
  const up = note.match(new RegExp(`ขนาด\\s*([\\d,.]+)\\s*${BTU}\\.?\\s*ขึ้นไป`, 'i'))
  const one = note.match(new RegExp(`ขนาด\\s*([\\d,.]+)\\s*${BTU}\\.?\\s*เป็น`, 'i'))
  if (range) test = (b) => b >= toNum(range[1]) * 0.98 && b <= toNum(range[2]) * 1.02
  else if (up) test = (b) => b >= toNum(up[1]) * 0.98
  else if (one) test = (b) => Math.abs(b - toNum(one[1])) / toNum(one[1]) < 0.03
  if (!test || !btus.length) return 'all'
  const n = btus.filter(test).length
  return n === btus.length ? 'all' : n ? 'some' : 'none'
}

/** Drop a leading "ขนาด … BTU (เป็น …)" when the note applies to every quoted unit anyway. */
const stripSize = (t: string) =>
  t.replace(new RegExp(`^(เครื่องปรับอากาศ)?ขนาด\\s*[\\d,.]+(\\s*-\\s*[\\d,.]+)?\\s*${BTU}\\.?\\s*(ขึ้นไป\\s*)?(เป็น(เบอร์ 5|รุ่นมาตรฐาน)\\s*)?`, 'i'), '')

function customerText(note: string, fit: Fit) {
  const t = note
    .replace(/^\*+\s*/, '')
    .replace(/ราคาดังกล่าว(ข้างต้น|ในตัวเครื่อง)?/g, (_m, w) => (w === 'ในตัวเครื่อง' ? 'ตัวเครื่อง' : 'ราคา'))
    .replace(/\s*\((?:กรณี)?ส่งในเขต[^)]*\)/g, '')
    .replace(/ราคาควบคุมอุณหภูมิเป็นรีโมทมีสาย\s*กรณีเพิ่มตัวยิงไร้สาย\s*เพิ่มตัวละ\s*[\d,]+\s*บาท/, 'ควบคุมด้วยรีโมทมีสาย (เพิ่มรีโมทไร้สายได้ มีค่าใช้จ่ายเพิ่ม)')
    .replace(/ราคาควบคุมอุณหภูมิเป็นรีโมท(มี|ไร้)สาย$/, 'ควบคุมด้วยรีโมท$1สาย')
    .replace(/\s*\/\s*/g, ' และ')
    .replace(/\s+/g, ' ')
    .replace(/\s*Btu\./gi, ' BTU')
    .trim()
  return fit === 'all' ? stripSize(t).replace(/^ราคา(?=ไม่รวม)/, '') : t
}

function warrantyText(s: Series, tables: Set<number>, btus: number[]) {
  const own = s.tables.flatMap((t, i) => (tables.has(i) ? (Array.isArray(t.warranty) ? t.warranty : t.warranty ? [t.warranty] : []) : []))
  const anyTableWarranty = s.tables.some((t) => t.warranty && (!Array.isArray(t.warranty) || t.warranty.length))
  const ws = (anyTableWarranty ? own : s.warranty)
    .map((w) => [w, sizeFit(w, btus)] as const)
    .filter(([, f]) => f !== 'none')
    .map(([w, f]) => {
      let t = w.replace(/^\*+\s*การรับประกัน\s*:\s*/, '').replace(/\s+/g, ' ').replace(/\s*Btu\./gi, ' BTU').trim()
      if (f === 'all') t = stripSize(t)
      return t
        .replace(/ใช้คอมเพรสเซอร์แบบ SCROLL/g, 'คอมเพรสเซอร์ SCROLL')
        .replace(/\s*รับประกัน\s*/g, ' ')
        .replace(/อะไหล่\s*และ\s*อุปกรณ์/g, 'อะไหล่และอุปกรณ์')
        .replace(/\s*,\s*/g, ', ')
        .replace(/\s+/g, ' ')
        .trim()
    })
  const uniq = [...new Set(ws)].filter(Boolean)
  return uniq.length ? `รับประกัน ${uniq.join(', ')}` : ''
}

export interface ProductNote {
  /** line numbers (1-based) the note applies to; empty = every unit in the quote */
  lines: number[]
  label: string
  notes: string[]
}

export function productNotes(lines: QuoteLine[]): ProductNote[] {
  const bySeries = new Map<string, { s: Series; idx: number[]; btus: number[]; tables: Set<number> }>()
  lines.forEach((l, i) => {
    const s = l.seriesId && catalog?.series.find((x) => x.id === l.seriesId)
    if (!s) return
    const g = bySeries.get(s.id) ?? { s, idx: [], btus: [], tables: new Set<number>() }
    g.idx.push(i + 1)
    if (l.btu) g.btus.push(l.btu)
    const ti = l.ref?.startsWith(`${s.id}-`) ? Number(l.ref.split('-').at(-2)) : NaN
    if (Number.isFinite(ti)) g.tables.add(ti)
    bySeries.set(s.id, g)
  })
  const groups = [...bySeries.values()].map((g) => {
    const notes = g.s.notes
      .filter((n) => CUSTOMER_NOTE.test(n) && !DEALER_ONLY.test(n))
      .map((n) => [n, sizeFit(n, g.btus)] as const)
      .filter(([, f]) => f !== 'none')
      .map(([n, f]) => customerText(n, f))
    const w = warrantyText(g.s, g.tables, g.btus)
    return { ...g, notes: [...new Set([w, ...notes].filter(Boolean))] }
  })
  if (!groups.length) return []
  // notes shared by every model are printed once
  const shared = groups.length > 1 ? groups[0].notes.filter((n) => groups.every((g) => g.notes.includes(n))) : []
  const out: ProductNote[] = []
  if (shared.length) out.push({ lines: [], label: 'ทุกรุ่น', notes: shared })
  for (const g of groups) {
    const own = g.notes.filter((n) => !shared.includes(n))
    if (own.length) out.push({ lines: g.idx, label: g.s.name, notes: own })
  }
  return out
}

/**
 * Copy price-book conditions for the quoted models into the editable notes, once each.
 * Returns null when there is nothing new to add.
 */
export function withProductNotes(doc: QuoteDoc): QuoteDoc | null {
  if (doc.kind !== 'quotation') return null
  const groups = productNotes(doc.lines)
  const seen = new Set(doc.autoNotes)
  const add: string[] = []
  const keys: string[] = []
  for (const g of groups)
    for (const n of g.notes) {
      if (seen.has(n) || doc.notes.includes(n)) continue
      seen.add(n)
      keys.push(n)
      add.push(groups.length > 1 && g.label ? `- (${g.label}) ${n}` : `- ${n}`)
    }
  if (!add.length) return null
  const notes = doc.notes.trimEnd()
  return { ...doc, notes: notes ? `${notes}\n${add.join('\n')}` : add.join('\n'), autoNotes: [...doc.autoNotes, ...keys], productNotes: false }
}

export const lineRefs = (idx: number[]) => (idx.length ? `รายการที่ ${idx.join(', ')}` : '')

export const money = (n: number) => n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const thaiDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: 'numeric' })

export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/* ── Thai baht text: 1037.90 → "หนึ่งพันสามสิบเจ็ดบาทเก้าสิบสตางค์" ── */
const DIGITS = ['', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า']
const PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน']

function readInt(n: number, higher = false): string {
  if (n === 0) return ''
  if (n >= 1_000_000) return readInt(Math.floor(n / 1_000_000)) + 'ล้าน' + readInt(n % 1_000_000, true)
  const s = String(n)
  let out = ''
  for (let i = 0; i < s.length; i++) {
    const d = Number(s[i])
    const place = s.length - i - 1
    if (d === 0) continue
    if (place === 1 && d === 1) out += 'สิบ'
    else if (place === 1 && d === 2) out += 'ยี่สิบ'
    else if (place === 0 && d === 1 && (s.length > 1 || higher)) out += 'เอ็ด'
    else out += DIGITS[d] + PLACES[place]
  }
  return out
}

export function bahtText(amount: number) {
  const satang = Math.round(Math.abs(amount) * 100)
  const b = Math.floor(satang / 100)
  const s = satang % 100
  if (b === 0 && s === 0) return 'ศูนย์บาทถ้วน'
  return `${b ? readInt(b) + 'บาท' : ''}${s ? readInt(s) + 'สตางค์' : 'ถ้วน'}`
}

/* ── Document status (list pages) ── */

export type ShownStatus = DocStatus | 'expired'
export const STATUS: Record<ShownStatus, { th: string; cls: string }> = {
  draft: { th: 'ร่าง', cls: 'bg-slate-100 text-slate-700' },
  confirmed: { th: 'ยืนยันแล้ว', cls: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200' },
  approved: { th: 'อนุมัติ', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' },
  cancelled: { th: 'ยกเลิก', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' },
  expired: { th: 'หมดอายุ', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' },
}

/** A draft quotation past its validity (date + validDays) counts as expired. */
export function shownStatus(d: QuoteDoc, today = todayIso()): ShownStatus {
  if (d.status !== 'draft' || d.kind !== 'quotation') return d.status
  return addDays(d.date, d.validDays || 30) < today ? 'expired' : 'draft'
}

/** A receipt made from a saved quotation (same customer and lines, refers to its number). */
export function receiptFrom(q: QuoteDoc, no: string, sourceId: string): QuoteDoc {
  return {
    ...newDoc(no, '', 'receipt'),
    customer: q.customer, lines: q.lines, discount: q.discount, discountType: q.discountType, withholding: q.withholding,
    seller: q.seller, signed: q.signed, refNo: q.no, sourceId, customerId: q.customerId,
  }
}

/** A billing note made from a confirmed quotation (same customer and lines, refers to its number). */
export function invoiceFrom(q: QuoteDoc, no: string, sourceId: string): QuoteDoc {
  return {
    ...newDoc(no, '', 'invoice'),
    customer: q.customer, lines: q.lines, discount: q.discount, discountType: q.discountType, withholding: q.withholding,
    seller: q.seller, signed: q.signed, refNo: q.no, sourceId, customerId: q.customerId,
  }
}

/** The receipt issued for a billing note (it refers to the note's number). */
export const receiptOf = <T extends { id: string; doc: QuoteDoc }>(all: T[], d: QuoteDoc) =>
  d.no ? all.find((x) => x.doc.kind === 'receipt' && x.doc.refNo === d.no) : undefined
/** Billing notes / receipts issued from a quotation — it may be billed in several parts. */
export const issuedFrom = <T extends { id: string; doc: QuoteDoc }>(all: T[], quoteId: string, kind: 'invoice' | 'receipt') =>
  all.filter((x) => x.doc.kind === kind && x.doc.sourceId === quoteId)
/** Is a quotation fully paid by these receipt totals? (a satang of rounding is forgiven) */
export const settled = (quoteTotal: number, paid: number) => paid >= quoteTotal - 0.01

/** One part of a quotation (a deposit, an instalment, the balance) as a billing note or receipt: a single line for the amount. */
export function partFrom(q: QuoteDoc, kind: 'invoice' | 'receipt', sourceId: string, amount: number, part: number, balance: boolean): QuoteDoc {
  return {
    ...newDoc('', '', kind),
    customer: q.customer, seller: q.seller, signed: q.signed, refNo: q.no, sourceId, customerId: q.customerId,
    lines: [{
      key: uid(), btu: null, qty: 1, unit: 'งวด', price: amount, discount: 0, discountType: 'percent',
      title: `ค่าสินค้าและบริการ งวดที่ ${part}${balance ? ' (ส่วนที่เหลือ)' : ''}`,
      desc: `ตามใบเสนอราคาเลขที่ ${q.no}`,
    }],
  }
}

export type BillState = 'paid' | 'overdue' | 'open'
export const BILL_STATE: Record<BillState, { th: string; cls: string }> = {
  paid: { th: 'เก็บเงินแล้ว', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' },
  overdue: { th: 'เกินกำหนด', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' },
  open: { th: 'รอเก็บเงิน', cls: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' },
}
/** A billing note is paid once it has a receipt; past its due date it is overdue. */
export function billState<T extends { id: string; doc: QuoteDoc }>(all: T[], d: QuoteDoc, today = todayIso()): BillState {
  if (receiptOf(all, d)) return 'paid'
  return addDays(d.date, d.validDays || 0) < today ? 'overdue' : 'open'
}

/** Copy of a document as a new draft: new number, today's date, no status or links. */
export function copyOf(d: QuoteDoc, no: string): QuoteDoc {
  return { ...d, no, date: todayIso(), status: 'draft', sourceId: '' }
}
