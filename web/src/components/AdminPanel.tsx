import { useCallback, useEffect, useState } from 'react'
import { BadgeDollarSign, Check, Loader2, Shield, ShieldOff, UserX, Wrench, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { listMembers, updateMember } from '../db'
import type { Member } from '../types'

type Tab = Member['status']
const TABS: { id: Tab; label: string }[] = [
  { id: 'pending', label: 'รออนุมัติ' },
  { id: 'approved', label: 'อนุมัติแล้ว' },
  { id: 'rejected', label: 'ไม่อนุมัติ' },
]

/** Pending sign-ups, polled for the header badge. */
export function usePendingCount(enabled: boolean) {
  const [n, setN] = useState(0)
  const refresh = useCallback(() => {
    if (!enabled) return
    listMembers().then((ms) => setN(ms.filter((m) => m.status === 'pending').length)).catch(() => {})
  }, [enabled])
  useEffect(() => {
    refresh()
    const t = setInterval(refresh, 60_000)
    return () => clearInterval(t)
  }, [refresh])
  return [n, refresh] as const
}

export function AdminPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session } = useAuth()
  const me = session?.user.id ?? ''
  const [members, setMembers] = useState<Member[] | null>(null)
  const [tab, setTab] = useState<Tab>('pending')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => listMembers().then(setMembers).catch((e: Error) => setError(e.message)), [])
  useEffect(() => {
    if (open) load()
  }, [open, load])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, onClose])
  if (!open) return null

  const act = async (m: Member, patch: Partial<Pick<Member, 'status' | 'role' | 'is_sale' | 'is_partner'>>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(m.user_id)
    setError(null)
    try {
      await updateMember(m.user_id, patch, me)
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const shown = (members ?? []).filter((m) => m.status === tab)
  const count = (t: Tab) => (members ?? []).filter((m) => m.status === t).length
  const date = (s: string) => new Date(s).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50">
      <div className="mx-auto max-w-4xl px-4 py-8">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.2em] text-star">Admin</div>
            <h2 className="mt-1 text-2xl font-bold text-navy-900">จัดการสมาชิก</h2>
            <p className="mt-1 text-sm text-slate-500">ผู้สมัครใหม่จะเข้าใช้งานได้หลังจากคุณกดอนุมัติ · กำหนดว่าแต่ละคนเป็นเซลส์ ช่าง หรือทั้งสองอย่าง</p>
          </div>
          <button onClick={onClose} aria-label="ปิด" className="rounded-full bg-white p-2 text-slate-500 ring-1 ring-slate-200 hover:text-slate-900">
            <X size={18} />
          </button>
        </div>

        <div className="mt-6 flex gap-1 rounded-xl bg-slate-200/60 p-1 text-sm font-semibold sm:inline-flex">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 ${tab === t.id ? 'bg-white text-navy-800 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>
              {t.label}
              <span className={`rounded px-1.5 text-[11px] ${t.id === 'pending' && count(t.id) ? 'bg-star text-white' : 'bg-slate-100 text-slate-500'}`}>{count(t.id)}</span>
            </button>
          ))}
        </div>

        {error && <div className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}
        {!members && !error && <div className="mt-10 flex justify-center text-slate-400"><Loader2 className="animate-spin" /></div>}
        {members && shown.length === 0 && (
          <div className="mt-6 rounded-2xl border-2 border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">ไม่มีรายการ</div>
        )}

        <ul className="mt-4 space-y-2">
          {shown.map((m) => {
            const self = m.user_id === me
            return (
              <li key={m.user_id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-4 py-3.5 ring-1 ring-slate-200">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy-50 font-bold text-navy-700">
                  {(m.full_name || m.email).slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-semibold text-slate-800">
                    {m.full_name || m.email}
                    {m.role === 'admin' && <span className="rounded bg-star/10 px-1.5 text-[11px] font-bold text-star">ADMIN</span>}
                    {m.role !== 'admin' && m.is_sale !== false && <span className="rounded bg-navy-50 px-1.5 text-[11px] font-bold text-navy-700">เซลส์</span>}
                    {m.is_partner && <span className="rounded bg-amber-50 px-1.5 text-[11px] font-bold text-amber-700">ช่าง</span>}
                    {self && <span className="text-xs font-normal text-slate-400">(คุณ)</span>}
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    {[m.full_name && m.email, m.phone, m.company].filter(Boolean).join(' · ')}
                  </div>
                  <div className="text-[11px] text-slate-400">สมัคร {date(m.created_at)}</div>
                </div>
                {busy === m.user_id ? (
                  <Loader2 size={18} className="animate-spin text-slate-400" />
                ) : self ? null : (
                  <div className="flex flex-wrap gap-1.5">
                    {m.status !== 'approved' && (
                      <button onClick={() => act(m, { status: 'approved' })} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
                        <Check size={15} /> อนุมัติ
                      </button>
                    )}
                    {m.status !== 'rejected' && (
                      <button onClick={() => act(m, { status: 'rejected', role: 'user' }, m.status === 'approved' ? `ระงับการใช้งานของ ${m.email}?` : undefined)}
                        className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50">
                        <UserX size={15} /> {m.status === 'approved' ? 'ระงับ' : 'ไม่อนุมัติ'}
                      </button>
                    )}
                    {m.status === 'approved' && m.role !== 'admin' && (
                      <>
                        <Toggle on={m.is_sale !== false} onClick={() => act(m, { is_sale: m.is_sale === false })} icon={<BadgeDollarSign size={15} />}
                          title="เซลส์: เห็นแคตตาล็อก ออกใบเสนอราคา/ใบเสร็จ และดูแลลูกค้าของตัวเอง">เซลส์</Toggle>
                        <Toggle on={!!m.is_partner} onClick={() => act(m, { is_partner: !m.is_partner })} icon={<Wrench size={15} />}
                          title="ช่าง: รับงานติดตั้ง/ล้างแอร์ (หน้ารับงานกำลังจะมา)">ช่าง</Toggle>
                      </>
                    )}
                    {m.status === 'approved' && (
                      m.role === 'admin' ? (
                        <button onClick={() => act(m, { role: 'user' }, `ถอดสิทธิ์ผู้ดูแลของ ${m.email}?`)} className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
                          <ShieldOff size={15} /> ถอดแอดมิน
                        </button>
                      ) : (
                        <button onClick={() => act(m, { role: 'admin' }, `ให้ ${m.email} เป็นผู้ดูแล (อนุมัติสมาชิกได้)?`)} className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
                          <Shield size={15} /> ตั้งเป็นแอดมิน
                        </button>
                      )
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function Toggle({ on, onClick, icon, title, children }: { on: boolean; onClick: () => void; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} aria-pressed={on}
      className={`flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold ring-1 ${on ? 'bg-navy-800 text-white ring-navy-800 hover:bg-navy-900' : 'text-slate-500 ring-slate-200 hover:bg-slate-50'}`}>
      {on ? <Check size={15} /> : icon} {children}
    </button>
  )
}
