import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../supabase'

interface AuthState {
  session: Session | null
  loading: boolean
  recovering: boolean
  doneRecovering: () => void
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState>({ session: null, loading: true, recovering: false, doneRecovering: () => {}, signOut: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)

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

  const signOut = async () => {
    await supabase?.auth.signOut()
  }
  return <Ctx.Provider value={{ session, loading, recovering, doneRecovering: () => setRecovering(false), signOut }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
