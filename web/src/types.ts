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
  [k: string]: unknown
}

export interface PriceTable {
  heading: string | null
  columns?: string[]
  rows: Row[]
  warranty?: string | string[]
}

export interface Series {
  id: string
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
  key: string
  seriesId: string
  model: string
  btu: number | null
  price: number
  qty: number
  label: string
  desc?: string
}
