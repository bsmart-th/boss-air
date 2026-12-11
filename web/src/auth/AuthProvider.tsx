import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../supabase'
import { getMember } from '../db'
import type { Member } from '../types'

interface AuthState {
  session: Session | null
  loading: boolean
  /** undefined while loading; null when the account has no members row */
  member: Member | null | undefined
  memberError: string | null
  refreshMember: () => void
  recovering: boolean
  doneRecovering: () => void
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState>({
  session: null, loading: true, member: undefined, memberError: null, refreshMember: () => {},
  recovering: false, doneRecovering: () => {}, signOut: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)
  const [member, setMember] = useState<Member | null | undefined>(undefined)
  const [memberError, setMemberError] = useState<string | null>(null)
  const userId = session?.user.id

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const refreshMember = useCallback(() => {
    if (!userId) return
    setMemberError(null)
    getMember(userId).then(setMember).catch((e: Error) => {
      setMember(null)
      setMemberError(e.message)
    })
  }, [userId])

  useEffect(() => {
    setMember(undefined)
    refreshMember()
  }, [refreshMember])

  const signOut = async () => {
    await supabase?.auth.signOut()
  }
  return (
    <Ctx.Provider value={{ session, loading, member, memberError, refreshMember, recovering, doneRecovering: () => setRecovering(false), signOut }}>
      {children}
    </Ctx.Provider>
  )
}

export const useAuth = () => useContext(Ctx)
export const useIsAdmin = () => {
  const { member } = useAuth()
  return member?.role === 'admin' && member.status === 'approved'
}

/** What the signed-in member may do. `is_sale` is missing before migration 20261211000000: everyone sells. */
export const rolesOf = (m: Member | null | undefined) => {
  const approved = m?.status === 'approved'
  const isAdmin = approved && m?.role === 'admin'
  return { isAdmin, canSell: approved && (isAdmin || m?.is_sale !== false), isPartner: approved && !!m?.is_partner }
}
export const useRoles = () => rolesOf(useAuth().member)
