import { useState, type FormEvent, type ReactNode } from 'react'
import { Building2, Loader2, LockKeyhole, Mail, Phone, User } from 'lucide-react'
import { allowSignup, supabase } from '../supabase'
import { StarLogo } from '../components/ui'

type Mode = 'login' | 'signup' | 'reset'

const thaiError = (msg: string) => {
  if (/invalid login credentials/i.test(msg)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'
  if (/email not confirmed/i.test(msg)) return 'ยังไม่ได้ยืนยันอีเมล — กรุณาเปิดลิงก์ยืนยันในอีเมลก่อน'
  if (/already registered/i.test(msg)) return 'อีเมลนี้มีบัญชีอยู่แล้ว'
  if (/password should be at least/i.test(msg)) return 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'
  if (/rate limit/i.test(msg)) return 'ลองบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่'
  if (/signups not allowed/i.test(msg)) return 'ระบบปิดการสมัครสมาชิก กรุณาติดต่อผู้ดูแล'
  return msg
}

export function LoginPage() {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [company, setCompany] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin, data: { full_name: fullName.trim(), phone: phone.trim(), company: company.trim() } },
        })
        if (error) throw error
        if (!data.session) {
          setInfo('สมัครสำเร็จ — กรุณาเปิดลิงก์ยืนยันในอีเมล แล้วรอผู้ดูแลอนุมัติบัญชี')
          setMode('login')
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
        if (error) throw error
        setInfo('ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่อีเมลแล้ว')
      }
    } catch (err) {
      setError(thaiError((err as Error).message))
    } finally {
      setBusy(false)
    }
  }

  const field = 'w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3 text-sm outline-none transition focus:border-navy-500 focus:ring-2 focus:ring-navy-100'

  return (
    <div className="flex min-h-screen">
      <div className="relative hidden flex-1 overflow-hidden bg-navy-900 lg:block">
        <img src="/pages/p088.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-top opacity-20 mix-blend-luminosity" />
        <div className="absolute inset-0 bg-gradient-to-br from-navy-900 via-navy-900/90 to-navy-800/70" />
        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <div className="text-xs font-semibold tracking-[0.2em] text-navy-200">PRICE LIST 2026</div>
          <h1 className="mt-3 text-4xl font-bold leading-tight">เยี่ยมในความเย็นและคุณภาพ</h1>
          <p className="mt-3 max-w-md text-navy-100">แคตตาล็อกและราคาเครื่องปรับอากาศ STAR-AIRE สำหรับตัวแทนจำหน่าย</p>
        </div>
      </div>

      <div className="flex w-full items-center justify-center px-6 py-12 lg:w-[520px]">
        <form onSubmit={submit} className="w-full max-w-sm">
          <StarLogo />
          <h2 className="mt-8 text-2xl font-bold text-navy-900">
            {mode === 'login' ? 'เข้าสู่ระบบ' : mode === 'signup' ? 'สร้างบัญชี' : 'ลืมรหัสผ่าน'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'reset' ? 'กรอกอีเมลเพื่อรับลิงก์ตั้งรหัสผ่านใหม่' : mode === 'signup' ? 'สมัครแล้วรอผู้ดูแลอนุมัติก่อนจึงจะเข้าใช้งานได้' : 'สำหรับตัวแทนจำหน่ายและทีมขาย'}
          </p>

          <label className="mt-6 block text-xs font-semibold text-slate-600">
            อีเมล
            <span className="relative mt-1.5 block">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} placeholder="name@example.com" />
            </span>
          </label>
          {mode === 'signup' && (
            <>
              <IconField label="ชื่อ-นามสกุล" icon={<User size={16} />} value={fullName} onChange={setFullName} required autoComplete="name" className={field} />
              <IconField label="เบอร์โทร" icon={<Phone size={16} />} value={phone} onChange={setPhone} required autoComplete="tel" type="tel" className={field} />
              <IconField label="ชื่อร้าน / บริษัท" icon={<Building2 size={16} />} value={company} onChange={setCompany} autoComplete="organization" className={field} />
            </>
          )}
          {mode !== 'reset' && (
            <label className="mt-4 block text-xs font-semibold text-slate-600">
              รหัสผ่าน
              <span className="relative mt-1.5 block">
                <LockKeyhole size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="password" required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
              </span>
            </label>
          )}

          {error && <div className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}
          {info && <div className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">{info}</div>}

          <button disabled={busy} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-navy-800 py-3 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60">
            {busy && <Loader2 size={16} className="animate-spin" />}
            {mode === 'login' ? 'เข้าสู่ระบบ' : mode === 'signup' ? 'สร้างบัญชี' : 'ส่งลิงก์'}
          </button>

          <div className="mt-5 flex justify-between text-sm">
            {mode === 'login' ? (
              <button type="button" onClick={() => setMode('reset')} className="font-semibold text-navy-700 hover:underline">ลืมรหัสผ่าน?</button>
            ) : (
              <button type="button" onClick={() => setMode('login')} className="font-semibold text-navy-700 hover:underline">← กลับไปเข้าสู่ระบบ</button>
            )}
            {allowSignup && mode === 'login' && (
              <button type="button" onClick={() => setMode('signup')} className="font-semibold text-star hover:underline">สร้างบัญชีใหม่</button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

function IconField({ label, icon, value, onChange, className, ...rest }: {
  label: string; icon: ReactNode; value: string; onChange: (v: string) => void; className: string
  required?: boolean; autoComplete?: string; type?: string
}) {
  return (
    <label className="mt-4 block text-xs font-semibold text-slate-600">
      {label}
      <span className="relative mt-1.5 block">
        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">{icon}</span>
        <input {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={className} />
      </span>
    </label>
  )
}

export function SetupNeeded() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-lg rounded-2xl bg-white p-8 ring-1 ring-slate-200">
        <StarLogo />
        <h2 className="mt-6 text-xl font-bold text-navy-900">ยังไม่ได้เชื่อม Supabase</h2>
        <p className="mt-2 text-sm text-slate-600">
          สร้างไฟล์ <code className="rounded bg-slate-100 px-1">web/.env.local</code> โดยคัดลอกจาก <code className="rounded bg-slate-100 px-1">.env.example</code> แล้วใส่ค่า
          Project URL และ anon key จาก Supabase (Project Settings → API) จากนั้นรีสตาร์ทเซิร์ฟเวอร์
        </p>
      </div>
    </div>
  )
}

export function SetNewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase!.auth.updateUser({ password })
    setBusy(false)
    if (error) setError(thaiError(error.message))
    else onDone()
  }
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-8 ring-1 ring-slate-200">
        <StarLogo />
        <h2 className="mt-6 text-xl font-bold text-navy-900">ตั้งรหัสผ่านใหม่</h2>
        <label className="mt-5 block text-xs font-semibold text-slate-600">
          รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)
          <input type="password" required minLength={6} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100" />
        </label>
        {error && <div className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
        <button disabled={busy} className="mt-6 w-full rounded-xl bg-navy-800 py-3 text-sm font-semibold text-white hover:bg-navy-900 disabled:opacity-60">บันทึกรหัสผ่าน</button>
      </form>
    </div>
  )
}
