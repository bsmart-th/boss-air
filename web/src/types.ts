export interface Row {
  btu: number | null
  cfm: number | null
  seer: number | null
  model: string | null
  condensing: string | null
  fancoil: string | null
  voltage: string | null
  compressor: string | null
  price: number | null
  extra: string | null
  fancoilPrice?: number | null
  condensingPrice?: number | null
  /** solar panel kits: the kit fits air-cons from `btu` up to `btuMax` */
  btuMax?: number | null
  panels?: number
  panelWatt?: number
  panelPrice?: number
  equipPrice?: number
  parts?: KitPart[]
  [k: string]: unknown
}

export interface KitPart {
  name: string
  unit: string
  qty: number
}

export interface PriceTable {
  heading: string | null
  columns?: string[]
  rows: Row[]
  warranty?: string | string[]
}

export interface Series {
  id: string
  /** a set of parts (solar panel kit), not an air-conditioner */
  kit?: boolean
  category: string
  pricePage: number
  priceListPage: number | null
  specPages: number[]
  image: string
  name: string
  descTh: string
  models: string[]
  features: string[]
  titleTh: string | null
  energyLabel: string | null
  refrigerant: string | null
  inverter: boolean
  warranty: string[]
  notes: string[]
  tables: PriceTable[]
  rowCount: number
  priceMin: number | null
  priceMax: number | null
  btuMin: number | null
  btuMax: number | null
}

export interface Category {
  id: string
  th: string
  en: string
  hero: string | null
}

export interface Catalog {
  meta: { brand: string; year: number; effective: string; source: string; pageCount: number }
  categories: Category[]
  series: Series[]
  coverLetter?: unknown
  toc?: unknown
  accessories?: unknown
  terms?: unknown
}

/** A price row flattened with a pointer back to its series. */
export interface Item extends Row {
  key: string
  series: Series
}

export interface QuoteLine {
  /** unique per line (the same product may appear on several lines) */
  key: string
  /** catalog item key (`series-table-row`) or accessory key; empty for custom lines */
  ref?: string
  seriesId?: string
  model?: string
  btu?: number | null
  /** bold first line on the document */
  title: string
  /** free text under the title (multi-line) */
  desc: string
  qty: number
  unit: string
  price: number
  /** per-line discount in baht */
  discount: number
  /** catalog price before VAT (what the dealer pays); never printed */
  cost?: number
  /** per-line discount unit; older lines are baht */
  discountType?: 'percent' | 'baht'
  /** catalog price — the selling price before VAT when profit is 0% */
  list?: number
  /** a service line (install / clean / repair…): becomes a service job; kind is a JobKind */
  svc?: { kind: string; category: string; btu: number | null }
}

export interface Customer {
  code: string
  name: string
  taxId: string
  branch: string
  address: string
  contact: string
  phone: string
  email: string
}

export type DocKind = 'quotation' | 'invoice' | 'receipt'

export interface QuoteDoc {
  /** quotation, billing note/invoice or receipt — same lines and totals, different paper */
  kind: DocKind
  no: string
  /** number of the document this one was made from (e.g. the quotation of an invoice) */
  refNo: string
  /** print an original and a copy (ต้นฉบับ / สำเนา) */
  copies: boolean
  /** receipts: how the customer paid */
  paidBy: string
  /** ISO date yyyy-mm-dd */
  date: string
  validDays: number
  customer: Customer
  lines: QuoteLine[]
  /** discount on the subtotal, as % or baht */
  discount: number
  discountType: 'percent' | 'baht'
  /** deduct 3% withholding tax (หัก ณ ที่จ่าย) from the amount payable */
  withholding: boolean
  /** print per-model conditions from the price book (warranty, what is not included…) */
  productNotes: boolean
  notes: string
  /** price-book conditions already copied into `notes` (not re-added after the user deletes them) */
  autoNotes: string[]
  /** prices are entered including VAT (all documents since 2026-12-08) */
  vatIncluded: boolean
  /** print the company signature and date on this document */
  signed: boolean
  seller: string
  /** quotations: draft → approved (a receipt was issued from it) or cancelled; expiry is computed from date + validDays */
  status: DocStatus
  /** receipts/invoices: id of the saved quotation this document was issued from */
  sourceId: string
  /** id in the customer list ('' = not linked yet; a customer is added to the list when the document is saved) */
  customerId: string
}

/** A customer in the list (table public.customers) */
export interface CustomerRec extends Customer {
  id: string
  /** the sale who looks after this customer */
  ownerId: string | null
  note: string
  /** cleaning reminder every N months (null = none); column added by migration 20261212000000 */
  cleanEveryMonths: number | null
  createdAt: string
  updatedAt: string
}

/** quotation: draft → confirmed (the customer agreed; billing is allowed) → approved (a receipt was issued) */
export type DocStatus = 'draft' | 'confirmed' | 'approved' | 'cancelled'

export interface Company {
  name: string
  branch: string
  taxId: string
  address: string
  phone: string
  email: string
  website: string
  /** data: URL, resized on upload */
  logo: string
  defaultNotes: string
  /** bank accounts / how to pay, printed on quotations and invoices */
  payment: string
  /** data: URL of the authorised signature, printed in the company signing box */
  signature: string
}

export interface Member {
  user_id: string
  email: string
  full_name: string
  phone: string
  company: string
  status: 'pending' | 'approved' | 'rejected'
  role: 'user' | 'admin'
  /** may sell: catalog, quotations, receipts, customers (missing before migration 20261211000000) */
  is_sale?: boolean
  /** technician: installs / cleans air-conditioners */
  is_partner?: boolean
  created_at: string
  reviewed_at: string | null
}
