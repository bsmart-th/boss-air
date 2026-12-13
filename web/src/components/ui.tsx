import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Series } from '../types'

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'violet' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700 ring-slate-200',
    blue: 'bg-navy-50 text-navy-700 ring-navy-100',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    red: 'bg-rose-50 text-rose-700 ring-rose-200',
    violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  }
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${tones[tone]}`}>
      {children}
    </span>
  )
}

export function SeriesBadges({ s, full }: { s: Series; full?: boolean }) {
  const comp = s.warranty.find((w) => w.includes('คอมเพรสเซอร์'))?.match(/(\d+)\s*ปี/)?.[1]
  const parts = s.warranty.find((w) => w.includes('อะไหล่') && !w.includes('คอมเพรสเซอร์'))?.match(/(\d+)\s*ปี/)?.[1]
  return (
    <div className="flex flex-wrap gap-1">
      {s.kit ? <Badge tone="blue">ชุดแผง + อุปกรณ์</Badge> : s.inverter ? <Badge tone="violet">INVERTER</Badge> : <Badge>FIXED SPEED</Badge>}
      {s.refrigerant && <Badge tone="green">{s.refrigerant.replace(/^R\s*/, 'R-')}</Badge>}
      {s.descTh.includes('เบอร์') && <Badge tone="amber">เบอร์ 5</Badge>}
      {s.category === 'solar' && <Badge tone="amber">☀ SOLAR</Badge>}
      {comp && <Badge tone="blue">คอมฯ ประกัน {comp} ปี{full && parts ? ` · อะไหล่ ${parts} ปี` : ''}</Badge>}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
}) {
  return (
    <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
            value === o.value ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition ${
        active ? 'bg-navy-800 text-white ring-navy-800' : 'bg-white text-slate-600 ring-slate-200 hover:ring-navy-200 hover:text-navy-800'
      }`}
    >
      {children}
    </button>
  )
}

export function Drawer({
  open,
  onClose,
  children,
  width = 'max-w-3xl',
}: {
  open: boolean
  onClose: () => void
  children: ReactNode
  width?: string
}) {
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="no-print absolute inset-0 bg-navy-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative flex h-full w-full ${width} flex-col bg-white shadow-2xl`}>
        <button
          onClick={onClose}
          aria-label="ปิด"
          className="no-print absolute right-3 top-3 z-10 rounded-full bg-white/90 p-1.5 text-slate-600 shadow ring-1 ring-slate-200 hover:text-slate-900"
        >
          <X size={18} />
        </button>
        {children}
      </div>
    </div>
  )
}

export function StarLogo({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <svg viewBox="0 0 32 32" className="h-8 w-8">
        <rect width="32" height="32" rx="8" fill="#0c2244" />
        <path d="M16 5l3.1 6.9 7.4.7-5.6 5 1.7 7.4L16 21.2 9.4 25l1.7-7.4-5.6-5 7.4-.7z" fill="#e5283a" />
      </svg>
      <div className="leading-none">
        <div className="text-[15px] font-bold tracking-tight text-navy-900">
          STAR<span className="text-star">·</span>AIRE
        </div>
        <div className="mt-0.5 text-[10px] font-medium text-slate-500">แคตตาล็อก & ราคา 2569</div>
      </div>
    </div>
  )
}
