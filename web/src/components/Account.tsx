import { useState } from 'react'
import { PenLine, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { setMyName } from '../db'
import type { useCompany } from './QuotePanel'

/** Read an image file, scaled down to fit a signature box, as a PNG data URL. */
const readSignature = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, 480 / img.width, 240 / img.height)
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => reject(new Error('อ่านรูปไม่ได้'))
    img.src = URL.createObjectURL(file)
  })

/** "My account": the name and signature printed on every document this account issues. */
export function AccountDialog({ co, onClose }: { co: ReturnType<typeof useCompany>; onClose: () => void }) {
  const { session, member, refreshMember } = useAuth()
  const [name, setName] = useState(member?.full_name ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const { company, setCompany, persist } = co
  const changed = name.trim() !== (member?.full_name ?? '')

  const saveName = async () => {
    if (!name.trim() || !changed) return
    setBusy(true)
    try {
      await setMyName(name.trim())
      refreshMember()
      setMsg({ ok: true, text: 'บันทึกชื่อแล้ว — ใช้กับเอกสารทุกใบที่คุณออก' })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'บันทึกชื่อไม่สำเร็จ' })
    }
    setBusy(false)
  }
  const setSignature = async (signature: string) => {
    const next = { ...company, signature }
    setCompany(next)
    setMsg((await persist(next)) ? { ok: true, text: signature ? 'บันทึกลายเซ็นแล้ว' : 'ลบลายเซ็นแล้ว' } : { ok: false, text: 'บันทึกลายเซ็นไม่สำเร็จ ลองใหม่อีกครั้ง' })
  }
  const onFile = async (file: File | undefined) => {
    if (!file) return
    try { await setSignature(await readSignature(file)) } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'อ่านรูปไม่ได้' }) }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy-950/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="บัญชีของฉัน">
        <div className="mb-4 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-navy-900">บัญชีของฉัน</h2>
            <p className="truncate text-xs text-slate-500">{session?.user.email}</p>
          </div>
          <button onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <p className="mb-4 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200">ชื่อและลายเซ็นนี้ผูกกับบัญชีของคุณ และพิมพ์ในช่องผู้ออกเอกสารของทุกใบที่คุณออก</p>

        <label className="block text-xs font-semibold text-slate-500">
          <span className="mb-1 block">ชื่อ-นามสกุล (พิมพ์ใต้ลายเซ็น)</span>
          <div className="flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveName()} placeholder="เช่น นาย สมชาย ใจดี"
              className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
            <button onClick={saveName} disabled={busy || !changed || !name.trim()} className="shrink-0 rounded-xl bg-navy-800 px-4 py-2 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-40">บันทึก</button>
          </div>
        </label>

        <div className="mt-4 text-xs font-semibold text-slate-500">
          <span className="mb-1 block">ลายเซ็น</span>
          <div className="flex items-center gap-3">
            <label className="flex h-24 w-44 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white text-slate-400 hover:border-navy-300">
              {company.signature ? <img src={company.signature} alt="ลายเซ็น" className="max-h-full max-w-full object-contain" /> : <span className="flex flex-col items-center text-xs"><PenLine size={20} />อัปโหลดลายเซ็น</span>}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </label>
            <div className="font-normal text-slate-500">
              <div>รูปลายเซ็นบนพื้นขาวหรือพื้นใส (PNG / JPG)</div>
              <div>กดที่กรอบเพื่อเลือกรูปใหม่</div>
              {company.signature && <button onClick={() => setSignature('')} className="mt-1 font-semibold text-rose-600 hover:underline">ลบลายเซ็น</button>}
            </div>
          </div>
        </div>

        {msg && <div className={`mt-4 rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</div>}
      </div>
    </div>
  )
}
