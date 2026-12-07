import { Gift, Phone, ShieldCheck, Wrench } from 'lucide-react'
import { baht, catalog } from '../lib'
import { Drawer } from './ui'

/* eslint-disable @typescript-eslint/no-explicit-any */
export function InfoDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cl = catalog.coverLetter as any
  const acc = catalog.accessories as any
  const terms = catalog.terms as any
  const promo = cl?.promotion
  return (
    <Drawer open={open} onClose={onClose} width="max-w-2xl">
      <div className="flex-1 space-y-8 overflow-y-auto px-5 py-6 text-sm sm:px-8">
        <div>
          <h2 className="text-xl font-bold text-navy-900">ข้อมูลสำหรับตัวแทนจำหน่าย</h2>
          <p className="mt-1 text-slate-500">{cl?.dateTh}</p>
        </div>

        {promo && (
          <section>
            <h3 className="mb-3 flex items-center gap-2 font-semibold text-navy-900"><Gift size={16} className="text-star" /> โปรโมชันและเป้ายอดขายปี 2569</h3>
            <div className="rounded-xl bg-gradient-to-br from-navy-800 to-navy-900 p-4 text-white">
              <div className="text-xs text-navy-200">{promo.periodTh}</div>
              <div className="mt-1 text-2xl font-bold">{promo.discount}</div>
            </div>
            {promo.tiers && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {promo.tiers.map((t: any) => (
                  <div key={t.points} className="rounded-xl p-3 ring-1 ring-slate-200">
                    <div className="text-xs text-slate-500">ครบ {t.points} คะแนน</div>
                    <div className="mt-0.5 font-bold text-navy-900">{baht(t.valueBaht)}</div>
                    <div className="text-xs text-slate-500">{t.reward === 'trip' ? `ตั๋วท่องเที่ยว${t.seats ? ` ${t.seats} ที่นั่ง` : ''}` : 'เงินสด'}</div>
                  </div>
                ))}
              </div>
            )}
            {cl.pointsPerSet && <PointsTable points={cl.pointsPerSet} />}
            {cl.notes?.map((n: string, i: number) => (
              <p key={i} className="mt-2 text-xs text-slate-500">* {n}</p>
            ))}
          </section>
        )}

        {acc?.options && (
          <section>
            <h3 className="mb-3 flex items-center gap-2 font-semibold text-navy-900"><Wrench size={16} className="text-star" /> อุปกรณ์เสริม (ราคาต่อชุด)</h3>
            <div className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
              {acc.options.map((o: any, i: number) => (
                <div key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div>
                    <div className="font-medium text-slate-800">{o.group}</div>
                    <div className="text-xs text-slate-500">{o.item}</div>
                  </div>
                  <div className="font-bold text-navy-800 tabular">{baht(o.pricePerSet)}</div>
                </div>
              ))}
            </div>
            {acc.abbreviations && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {acc.abbreviations.map((a: any) => (
                  <span key={a.code} className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">
                    <b className="text-navy-800">{a.code}</b> {a.th}
                  </span>
                ))}
              </div>
            )}
          </section>
        )}

        {terms?.clauses && (
          <section>
            <h3 className="mb-3 flex items-center gap-2 font-semibold text-navy-900"><ShieldCheck size={16} className="text-star" /> {terms.titleTh ?? 'เงื่อนไขการรับประกัน'}</h3>
            <ol className="space-y-2 text-slate-700">
              {terms.clauses.map((c: any) => (
                <li key={c.no} className={`flex gap-2 ${String(c.no).includes('.') ? 'pl-6 text-slate-600' : ''}`}>
                  <span className="w-7 shrink-0 font-semibold text-slate-400">{c.no}</span>
                  <span>{c.textTh}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {cl?.company && (
          <section className="rounded-xl bg-slate-50 p-4 text-slate-600">
            <div className="flex items-center gap-2 font-semibold text-navy-900"><Phone size={15} /> {cl.company.nameTh}</div>
            <div className="mt-1">{cl.company.addressTh}</div>
            <div className="mt-1">โทร {cl.company.tel} · แฟกซ์ {cl.company.fax} · {cl.company.email}</div>
          </section>
        )}
      </div>
    </Drawer>
  )
}

function PointsTable({ points }: { points: any }) {
  const list = Array.isArray(points) ? points : points?.bands
  if (!Array.isArray(list)) return null
  return (
    <div className="mt-3 rounded-xl ring-1 ring-slate-200">
      <div className="border-b border-slate-100 px-3 py-2 text-xs font-semibold text-slate-500">การนับคะแนนต่อชุด</div>
      {list.map((p: any, i: number) => (
        <div key={i} className="flex justify-between px-3 py-1.5 text-sm">
          <span className="text-slate-600">{p.textTh ?? p.range ?? `${p.btuMin ?? ''} – ${p.btuMax ?? ''} BTU`}</span>
          <span className="font-semibold text-navy-800">{p.points} คะแนน</span>
        </div>
      ))}
    </div>
  )
}
