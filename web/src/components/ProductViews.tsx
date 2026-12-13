import { ArrowRight, Check, Plus } from 'lucide-react'
import type { Item, Row, Series } from '../types'
import { baht, btuText, kbtu } from '../lib'
import { SeriesBadges } from './ui'

type Add = (s: Series, r: Row, key: string) => void

const byBtu = (a: Item, b: Item) => (a.btu ?? 0) - (b.btu ?? 0) || (a.price ?? 0) - (b.price ?? 0)

/** BTU (or model when there is no BTU) as the main label of a price row. */
function RowLabel({ it, big }: { it: Item; big?: boolean }) {
  return it.btu ? (
    <span className="min-w-0">
      <span className={`font-bold text-navy-900 tabular ${big ? 'text-base' : 'text-sm'}`}>{btuText(it)}</span>
      <span className="ml-1 text-[11px] font-medium text-slate-400">BTU</span>
      <span className="block truncate text-[11px] text-slate-500">{it.model}{it.voltage && it.voltage !== '220V' ? ` · ${it.voltage}` : ''}</span>
    </span>
  ) : (
    <span className={`block truncate font-semibold text-slate-800 ${big ? 'text-sm' : 'text-[13px]'}`}>{it.model}</span>
  )
}

function AddButton({ added, onClick, size = 'md' }: { added: boolean; onClick: () => void; size?: 'md' | 'lg' }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick() }}
      aria-label={added ? 'เพิ่มอีก 1 ชุด' : 'เพิ่มลงใบเสนอราคา'}
      title={added ? 'อยู่ในใบเสนอราคาแล้ว — กดเพื่อเพิ่มจำนวน' : 'เพิ่มลงใบเสนอราคา'}
      className={`flex shrink-0 items-center justify-center rounded-lg transition ${size === 'lg' ? 'h-10 w-10' : 'h-8 w-8'} ${
        added ? 'bg-emerald-600 text-white' : 'bg-navy-50 text-navy-700 hover:bg-navy-800 hover:text-white'
      }`}
    >
      {added ? <Check size={16} /> : <Plus size={16} />}
    </button>
  )
}

/* ── Grid: one card per series with its sizes and prices visible ── */

const CARD_ROWS = 5

export function SeriesCard({ s, rows, inQuote, onOpen, onAdd }: { s: Series; rows: Item[]; inQuote: Set<string>; onOpen: () => void; onAdd: Add }) {
  const sorted = [...rows].sort(byBtu)
  const shown = sorted.slice(0, CARD_ROWS)
  const more = sorted.length - shown.length
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 transition hover:shadow-xl hover:shadow-navy-900/5 hover:ring-navy-200">
      <button onClick={onOpen} className="group text-left">
        <div className="relative aspect-[16/7] overflow-hidden bg-gradient-to-b from-navy-50 to-white">
          <img src={`/${s.image}`} alt={s.name} loading="lazy" className="h-full w-full object-cover object-top transition duration-500 group-hover:scale-[1.03]" />
        </div>
        <div className="px-4 pt-3">
          <div className="text-base font-bold leading-snug text-navy-900 group-hover:underline">{s.name}</div>
          <div className="mt-0.5 line-clamp-1 text-xs text-slate-500">{s.descTh}</div>
          <div className="mt-2"><SeriesBadges s={s} /></div>
        </div>
      </button>
      <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
        {shown.map((it) => (
          <li key={it.key} className="flex items-center gap-3 px-4 py-2">
            <div className="min-w-0 flex-1"><RowLabel it={it} /></div>
            <span className="text-[15px] font-bold text-navy-800 tabular">{baht(it.price)}</span>
            <AddButton added={inQuote.has(it.key)} onClick={() => onAdd(s, it, it.key)} />
          </li>
        ))}
      </ul>
      <button onClick={onOpen} className="mt-auto flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2.5 text-xs font-semibold text-navy-700 hover:bg-navy-50">
        <span>{more > 0 ? `ดูอีก ${more} รุ่น · สเปค · ประกัน` : 'ดูสเปค · ประกัน'}</span>
        <ArrowRight size={14} />
      </button>
    </article>
  )
}

/* ── List: grouped by series, one clear row per size ── */

export function SeriesList({ s, rows, inQuote, onOpen, onAdd }: { s: Series; rows: Item[]; inQuote: Set<string>; onOpen: (key?: string) => void; onAdd: Add }) {
  const sorted = [...rows].sort(byBtu)
  const btus = sorted.map((r) => r.btu).filter((b): b is number => b != null)
  return (
    <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200">
      <button onClick={() => onOpen()} className="flex w-full items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-3 py-2.5 text-left hover:bg-navy-50/60 sm:px-4">
        <img src={`/${s.image}`} alt="" loading="lazy" className="h-12 w-16 shrink-0 rounded-lg object-cover object-top ring-1 ring-slate-200" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold text-navy-900">{s.name}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <SeriesBadges s={s} />
            {btus.length > 1 && <span className="text-[11px] text-slate-400">{kbtu(Math.min(...btus))}–{kbtu(Math.max(...btus))} BTU</span>}
          </div>
        </div>
        <span className="hidden items-center gap-1 text-xs font-semibold text-navy-700 sm:flex">สเปค <ArrowRight size={13} /></span>
      </button>
      <ul className="divide-y divide-slate-100">
        {sorted.map((it) => (
          <li key={it.key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-navy-50/40 sm:px-4">
            <button onClick={() => onOpen(it.key)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              <div className="w-40 min-w-0 shrink-0 sm:w-52"><RowLabel it={it} big /></div>
              <div className="hidden min-w-0 flex-1 truncate text-xs text-slate-500 md:block">
                {[it.compressor, it.seer && `SEER ${it.seer}`, it.extra].filter(Boolean).join(' · ')}
              </div>
            </button>
            <span className="text-base font-bold text-navy-800 tabular sm:text-lg">{baht(it.price)}</span>
            <AddButton added={inQuote.has(it.key)} onClick={() => onAdd(s, it, it.key)} size="lg" />
          </li>
        ))}
      </ul>
    </div>
  )
}
