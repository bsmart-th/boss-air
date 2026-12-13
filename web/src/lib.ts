import { useEffect, useState } from 'react'
import type { Catalog, Category, Item, Series } from './types'

/* The catalog lives in Supabase (readable only by approved members) and is
   installed once with setCatalog() before <App> renders. ES module live
   bindings mean every importer sees the loaded values. */
export let catalog: Catalog
export let categoryById: Record<string, Category> = {}
export let items: Item[] = []

export function setCatalog(c: Catalog) {
  catalog = c
  categoryById = Object.fromEntries(c.categories.map((x) => [x.id, x]))
  items = c.series.flatMap((s) =>
    s.tables.flatMap((t, ti) => t.rows.map((r, ri) => ({ ...r, key: `${s.id}-${ti}-${ri}`, series: s }))),
  )
}

const thb = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 })
export const baht = (n: number | null | undefined) => (n == null ? '—' : `฿${thb.format(n)}`)
export const num = (n: number | null | undefined) => (n == null ? '—' : thb.format(n))

/** Compact BTU label: 12,574 → "12.5K" */
export const kbtu = (n: number | null | undefined) =>
  n == null ? '—' : n >= 1000 ? `${(Math.floor(n / 100) / 10).toLocaleString('th-TH')}K` : String(n)

/** BTU of a price row; kits that fit a range of sizes show "25,000–30,000" */
export const btuText = (r: { btu: number | null; btuMax?: number | null }) =>
  r.btu == null ? '—' : r.btuMax ? `${thb.format(r.btu)}–${thb.format(r.btuMax)}` : thb.format(r.btu)

export const isKit = (seriesId?: string) => !!seriesId && !!catalog?.series.find((s) => s.id === seriesId)?.kit

export const seriesName = (s: Series) => s.name

export const norm = (s: string) => s.toLowerCase().replace(/[\s\-_./]/g, '')

export const BTU_RANGES = [
  { id: 'xs', label: '≤ 12K', min: 0, max: 12999 },
  { id: 's', label: '13K–18K', min: 13000, max: 18999 },
  { id: 'm', label: '19K–25K', min: 19000, max: 25999 },
  { id: 'l', label: '26K–36K', min: 26000, max: 36999 },
  { id: 'xl', label: '37K–60K', min: 37000, max: 62000 },
  { id: 'xxl', label: '> 60K', min: 62001, max: Infinity },
] as const

export interface Filters {
  q: string
  category: string | null
  btu: string | null
  inverter: 'all' | 'inv' | 'fixed'
  voltage: 'all' | '220' | '380'
}

export function matchItem(it: Item, f: Filters) {
  const s = it.series
  if (f.category && s.category !== f.category) return false
  if (f.inverter === 'inv' && !s.inverter) return false
  if (f.inverter === 'fixed' && s.inverter) return false
  if (f.voltage !== 'all') {
    const v = it.voltage ?? '220V'
    if (!v.startsWith(f.voltage)) return false
  }
  if (f.btu) {
    const r = BTU_RANGES.find((x) => x.id === f.btu)!
    if (it.btu == null || it.btu > r.max || (it.btuMax ?? it.btu) < r.min) return false
  }
  const q = f.q.trim()
  if (q) {
    const n = Number(q.replace(/[,k]/gi, (m) => (m.toLowerCase() === 'k' ? '000' : '')))
    if (Number.isFinite(n) && n >= 1000) {
      return it.btu != null && (Math.abs(it.btu - n) / n <= 0.12 || (it.btuMax != null && n >= it.btu && n <= it.btuMax))
    }
    const hay = norm([it.model, s.name, s.descTh, s.titleTh, ...s.models, it.compressor, s.refrigerant].join(' '))
    return q
      .split(/\s+/)
      .map(norm)
      .every((tok) => hay.includes(tok))
  }
  return true
}

export function useLocalState<T>(key: string, init: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(key)
      return s ? (JSON.parse(s) as T) : init
    } catch {
      return init
    }
  })
  useEffect(() => {
    const json = JSON.stringify(v)
    if (localStorage.getItem(key) !== json) {
      localStorage.setItem(key, json)
      window.dispatchEvent(new CustomEvent('local-state', { detail: key }))
    }
  }, [key, v])
  useEffect(() => {
    const sync = (e: Event) => {
      if ((e as CustomEvent).detail !== key) return
      const s = localStorage.getItem(key)
      if (s == null) return
      try { setV(JSON.parse(s) as T) } catch { /* ignore unreadable values */ }
    }
    window.addEventListener('local-state', sync)
    return () => window.removeEventListener('local-state', sync)
  }, [key])
  return [v, setV] as const
}
