import { useEffect, useState, type ReactNode } from 'react'
import { Clock, Loader2, LogOut, RefreshCw, ShieldX, TriangleAlert, Wrench } from 'lucide-react'
import { rolesOf, useAuth } from './AuthProvider'
import { StarLogo } from '../components/ui'
import { loadCatalog } from '../db'
import { PartnerApp } from '../components/Jobs'
import { setCatalog } from '../lib'

export const Spinner = () => (
  <div className="flex min-h-screen items-center justify-center text-slate-400">
    <Loader2 className="animate-spin" />
  </div>
)

function Card({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  const { session, signOut, refreshMember } = useAuth()
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 ring-1 ring-slate-200">
        <StarLogo />
        <div className="mt-7 flex h-12 w-12 items-center justify-center rounded-2xl bg-navy-50 text-navy-700">{icon}</div>
        <h2 className="mt-4 text-xl font-bold text-navy-900">{title}</h2>
        <div className="mt-2 text-sm leading-relaxed text-slate-600">{children}</div>
        <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-5 text-sm">
          <span className="min-w-0 flex-1 truncate text-slate-500">{session?.user.email}</span>
          <button onClick={refreshMember} className="flex items-center gap-1.5 rounded-lg px-3 py-2 font-semibold text-navy-700 hover:bg-navy-50">
            <RefreshCw size={14} /> ตรวจสอบอีกครั้ง
          </button>
          <button onClick={signOut} className="flex items-center gap-1.5 rounded-lg px-3 py-2 font-semibold text-slate-600 hover:bg-slate-100">
            <LogOut size={14} /> ออก
          </button>
        </div>
      </div>
    </div>
  )
}

/** Shows the app only to approved members, after the catalog has loaded. */
export function AccessGate({ children }: { children: ReactNode }) {
  const { member, memberError } = useAuth()
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'empty' | string>('loading')
  const approved = member?.status === 'approved'
  // technicians only (not sales): no catalog prices
  const canSell = rolesOf(member).canSell

  useEffect(() => {
    if (!approved || !canSell) return
    loadCatalog()
      .then((c) => {
        if (!c) return setCatalogState('empty')
        setCatalog(c)
        setCatalogState('ready')
      })
      .catch((e: Error) => setCatalogState(e.message))
  }, [approved, canSell])

  if (member === undefined) return <Spinner />
  if (!member)
    return (
      <Card icon={<TriangleAlert />} title="ยังเปิดระบบสมาชิกไม่ได้">
        {memberError
          ? <>เชื่อมตารางสมาชิกไม่สำเร็จ: <code className="rounded bg-slate-100 px-1 text-xs">{memberError}</code><br />ผู้ดูแลต้องรันไฟล์ใน <code className="rounded bg-slate-100 px-1 text-xs">supabase/migrations</code> ก่อน</>
          : 'ไม่พบข้อมูลสมาชิกของบัญชีนี้ กรุณาติดต่อผู้ดูแลระบบ'}
      </Card>
    )
  if (member.status === 'pending')
    return (
      <Card icon={<Clock />} title="รอผู้ดูแลอนุมัติ">
        สมัครเรียบร้อยแล้ว ผู้ดูแลจะตรวจสอบและอนุมัติบัญชีของคุณ เมื่ออนุมัติแล้วกด “ตรวจสอบอีกครั้ง” เพื่อเข้าใช้งาน
      </Card>
    )
  if (member.status === 'rejected')
    return (
      <Card icon={<ShieldX />} title="บัญชีนี้ไม่ได้รับอนุมัติ">
        กรุณาติดต่อผู้ดูแลระบบหากคิดว่าเป็นความผิดพลาด
      </Card>
    )
  if (!canSell && rolesOf(member).isPartner) return <PartnerApp />
  if (!canSell)
    return (
      <Card icon={<Wrench />} title="ยังไม่ได้กำหนดสิทธิ์">
        บัญชีนี้ยังไม่ได้เป็นทั้ง “เซลส์” และ “ช่าง” — ให้ผู้ดูแลเปิดสิทธิ์ในหน้าสมาชิก
      </Card>
    )
  if (catalogState === 'loading') return <Spinner />
  if (catalogState !== 'ready')
    return (
      <Card icon={<TriangleAlert />} title="โหลดแคตตาล็อกไม่สำเร็จ">
        {catalogState === 'empty'
          ? <>ยังไม่มีข้อมูลแคตตาล็อกในฐานข้อมูล — ผู้ดูแลต้องรันไฟล์ <code className="rounded bg-slate-100 px-1 text-xs">supabase/migrations/…_seed_catalog.sql</code></>
          : catalogState}
      </Card>
    )
  return <>{children}</>
}
