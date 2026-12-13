import { useState } from 'react'
import { ArrowRight, Check, ExternalLink, FileText, Plus, ShieldCheck, Sparkles, Table2 } from 'lucide-react'
import type { QuoteLine, Row, Series } from '../types'
import { baht, btuText, categoryById, num } from '../lib'
import { Badge, Drawer, Segmented, SeriesBadges } from './ui'

type Tab = 'price' | 'spec'

/** Solar panel kits: what is in the kit for each air-con size. */
function KitParts({ rows }: { rows: Row[] }) {
  // the biggest kit has every part, so its order is the order of the sheet
  const names = [...new Map([...rows].sort((x, y) => (y.parts?.length ?? 0) - (x.parts?.length ?? 0)).flatMap((r) => r.parts ?? []).map((p) => [p.name, p.unit])).entries()]
  return (
    <div>
      <div className="mb-2 px-2 text-xs font-semibold text-slate-500">อุปกรณ์ในชุด แยกตามขนาดแอร์ (BTU)</div>
      <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
        <table className="w-full text-sm tabular">
          <thead className="bg-slate-50 text-[11px] text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">รายการ</th>
              <th className="px-2 py-2 text-left font-semibold">หน่วย</th>
              {rows.map((r, i) => <th key={i} className="whitespace-nowrap px-2 py-2 text-right font-semibold">{btuText(r)}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <tr>
              <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-800">PV Module {rows[0]?.panelWatt ?? 650} W</td>
              <td className="px-2 py-2 text-slate-500">แผง</td>
              {rows.map((r, i) => <td key={i} className="px-2 py-2 text-right font-semibold text-navy-900">{r.panels ?? '—'}</td>)}
            </tr>
            {names.map(([name, unit]) => (
              <tr key={name}>
                <td className="whitespace-nowrap px-3 py-2 text-slate-700">{name}</td>
                <td className="px-2 py-2 text-slate-500">{unit}</td>
                {rows.map((r, i) => <td key={i} className="px-2 py-2 text-right text-slate-600">{r.parts?.find((p) => p.name === name)?.qty ?? '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 px-2 text-xs text-slate-500">เลือกชุดตามขนาดบีทียูของแอร์ SOLAR HYBRID · ราคาจากตารางชุดแผงโซลาร์ (แยกจากแฟ้มราคา)</p>
    </div>
  )
}

export function SeriesDrawer({
  series,
  onClose,
  quote,
  onAdd,
  highlight,
  onOpenQuote,
}: {
  series: Series | null
  onClose: () => void
  quote: QuoteLine[]
  onAdd: (s: Series, r: Row, key: string) => void
  highlight?: string | null
  onOpenQuote: () => void
}) {
  const [tab, setTab] = useState<Tab>('price')
  if (!series) return null
  const s = series
  const cat = categoryById[s.category]
  const hasSplit = s.tables.some((t) => t.rows.some((r) => r.fancoilPrice != null))
  const hasCfm = s.tables.some((t) => t.rows.some((r) => r.cfm != null))
  const hasSeer = s.tables.some((t) => t.rows.some((r) => r.seer != null))
  const kit = !!s.kit
  const hasBtu = s.tables.some((t) => t.rows.some((r) => r.btu != null))
  const inQuote = new Set(quote.map((q) => q.ref))

  return (
    <Drawer open onClose={onClose} width="max-w-[780px]">
      <div className="flex-1 overflow-y-auto">
        <div className="relative bg-navy-50">
          <img src={`/${s.image}`} alt={s.name} className="h-44 w-full object-cover object-top sm:h-52" />
        </div>
        <div className="border-b border-slate-200 px-5 pb-4 pt-3 sm:px-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-star">
            {cat.en} · {cat.th}
          </div>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-navy-900">{s.name}</h2>
          <p className="mt-1 text-sm text-slate-600">{s.descTh}</p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <SeriesBadges s={s} full />
            <Segmented<Tab>
              value={tab}
              onChange={setTab}
              options={[
                { value: 'price', label: <span className="flex items-center gap-1"><Table2 size={13} />ราคา</span> },
                ...(s.specPages.length ? [{ value: 'spec' as Tab, label: <span className="flex items-center gap-1"><FileText size={13} />สเปค</span> }] : []),
              ]}
            />
          </div>
        </div>

        {tab === 'price' && (
          <div className="space-y-6 px-3 py-4 sm:px-6">
            {s.tables.map((t, ti) => (
              <div key={ti}>
                {t.heading && <div className="mb-2 px-2 text-xs font-semibold text-slate-500">{t.heading}</div>}
                <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
                  <table className="w-full text-sm tabular">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        {hasBtu && <th className="px-3 py-2 text-right font-semibold">{kit ? 'ขนาดแอร์ (BTU)' : 'BTU/hr'}</th>}
                        {hasCfm && <th className="px-2 py-2 text-right font-semibold">CFM</th>}
                        {hasSeer && <th className="px-2 py-2 text-right font-semibold">SEER</th>}
                        <th className="px-3 py-2 text-left font-semibold">{kit ? 'ชุด' : 'รุ่น (Condensing / Fancoil)'}</th>
                        {kit && <th className="px-2 py-2 text-right font-semibold">แผง</th>}
                        {kit && <th className="px-2 py-2 text-right font-semibold">อุปกรณ์</th>}
                        {hasSplit && <th className="px-2 py-2 text-right font-semibold">แฟนคอยล์</th>}
                        {hasSplit && <th className="px-2 py-2 text-right font-semibold">คอนเดนซิ่ง</th>}
                        <th className="px-3 py-2 text-right font-semibold">ราคารวม</th>
                        <th className="w-10" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {t.rows.map((r, ri) => {
                        const key = `${s.id}-${ti}-${ri}`
                        const added = inQuote.has(key)
                        return (
                          <tr
                            key={ri}
                            className={`group transition hover:bg-navy-50/60 ${highlight === key ? 'bg-amber-50' : ''}`}
                          >
                            {hasBtu && <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-navy-900">{btuText(r)}</td>}
                            {hasCfm && <td className="px-2 py-2.5 text-right text-slate-500">{num(r.cfm)}</td>}
                            {hasSeer && <td className="px-2 py-2.5 text-right text-slate-500">{r.seer ?? '—'}</td>}
                            <td className="px-3 py-2.5">
                              <div className="font-medium text-slate-800">{r.model}</div>
                              <div className="mt-0.5 flex flex-wrap gap-1">
                                {r.voltage && <Badge tone={r.voltage.startsWith('380') ? 'red' : 'slate'}>{r.voltage}</Badge>}
                                {r.compressor && <Badge>{r.compressor}</Badge>}
                                {r.extra && <span className="text-[11px] text-slate-500">{r.extra}</span>}
                              </div>
                            </td>
                            {kit && <td className="px-2 py-2.5 text-right text-slate-500">{num(r.panelPrice)}</td>}
                            {kit && <td className="px-2 py-2.5 text-right text-slate-500">{num(r.equipPrice)}</td>}
                            {hasSplit && <td className="px-2 py-2.5 text-right text-slate-500">{num(r.fancoilPrice)}</td>}
                            {hasSplit && <td className="px-2 py-2.5 text-right text-slate-500">{num(r.condensingPrice)}</td>}
                            <td className="whitespace-nowrap px-3 py-2.5 text-right text-base font-bold text-navy-800">{baht(r.price)}</td>
                            <td className="pr-2">
                              <button
                                disabled={r.price == null}
                                onClick={() => onAdd(s, r, key)}
                                title="เพิ่มลงใบเสนอราคา"
                                className={`rounded-lg p-1.5 transition ${
                                  added
                                    ? 'bg-emerald-500 text-white'
                                    : 'bg-navy-50 text-navy-700 hover:bg-navy-800 hover:text-white'
                                }`}
                              >
                                {added ? <Check size={16} /> : <Plus size={16} />}
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
            {kit ? <KitParts rows={s.tables.flatMap((t) => t.rows)} /> : (
              <p className="px-2 text-xs text-slate-500">
                ราคารวมภาษีมูลค่าเพิ่ม 7% แล้ว · ราคาขายส่งสุทธิถึงตัวแทนจำหน่าย · มีผล {`2 ก.พ. 2569`} · อ้างอิงแฟ้มราคาหน้า{' '}
                {s.priceListPage ?? '-'} (PDF หน้า {s.pricePage})
              </p>
            )}
            {(s.warranty.length > 0 || s.notes.length > 0) && (
              <div className="grid gap-4 px-2 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                {s.warranty.length > 0 && (
                  <section>
                    <h3 className="mb-2 font-semibold text-navy-900">การรับประกัน</h3>
                    <ul className="space-y-1.5">
                      {s.warranty.map((w, i) => (
                        <li key={i} className="flex gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">
                          <ShieldCheck size={16} className="mt-0.5 shrink-0" /> {w}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {s.notes.length > 0 && (
                  <section>
                    <h3 className="mb-2 font-semibold text-navy-900">หมายเหตุ</h3>
                    <ul className="list-disc space-y-1 pl-5 text-slate-700 marker:text-slate-300">
                      {s.notes.map((n, i) => <li key={i}>{n}</li>)}
                    </ul>
                  </section>
                )}
              </div>
            )}
            {(s.features.length > 0 || s.specPages.length > 0) && (
              <div className="flex gap-4">
                {s.specPages[0] && (
                  <button onClick={() => setTab('spec')} className="shrink-0" aria-label="ดูหน้าสเปค">
                    <img src={`/${s.image.replace('crops/', 'pages/')}`} alt="" className="h-44 w-32 rounded-xl object-cover object-top ring-1 ring-slate-200 transition hover:ring-navy-500" />
                  </button>
                )}
                <div className="flex-1 rounded-2xl bg-slate-50 px-4 py-3.5 text-sm text-slate-600">
                  <div className="mb-2 flex items-center gap-1.5 font-bold text-navy-900"><Sparkles size={15} className="text-star" /> จุดเด่นที่ควรบอกลูกค้า</div>
                  <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                    {s.features.map((f) => (
                      <li key={f} className="flex gap-1.5"><span className="text-navy-500">•</span>{f}</li>
                    ))}
                  </ul>
                  <div className={`mt-2 text-xs text-slate-500 ${s.specPages.length ? '' : 'hidden'}`}>แตะภาพหน้าสเปคเพื่อดูเต็มหน้า (ต้นฉบับจากแฟ้มราคา)</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'spec' && (
          <div className="space-y-4 px-3 py-4 sm:px-6">
            {s.specPages.map((p) => (
              <a key={p} href={`/pages/p${String(p).padStart(3, '0')}.jpg`} target="_blank" className="group block">
                <img
                  src={`/pages/p${String(p).padStart(3, '0')}.jpg`}
                  loading="lazy"
                  className="w-full rounded-xl ring-1 ring-slate-200 transition group-hover:ring-navy-500"
                />
                <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                  <ExternalLink size={12} /> PDF หน้า {p} — คลิกเพื่อขยาย
                </div>
              </a>
            ))}
          </div>
        )}

      </div>
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-5 py-3.5 sm:px-7">
        <span className="text-sm text-slate-600">ในใบเสนอราคา: <b className="text-navy-900">{s.tables.reduce((a, t, ti) => a + t.rows.filter((_, ri) => inQuote.has(`${s.id}-${ti}-${ri}`)).length, 0)} รายการ</b> จากซีรีส์นี้</span>
        <button onClick={onOpenQuote} className="flex items-center gap-1.5 rounded-xl bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-900">
          ไปที่ใบเสนอราคา <ArrowRight size={15} />
        </button>
      </div>
    </Drawer>
  )
}
