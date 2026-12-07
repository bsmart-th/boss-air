import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Loader2 } from 'lucide-react'
import './index.css'
import App from './App.tsx'
import { supabase } from './supabase'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { LoginPage, SetNewPassword, SetupNeeded } from './auth/LoginPage'

function Gate() {
  const { session, loading, recovering, doneRecovering } = useAuth()
  if (!supabase) return <SetupNeeded />
  if (loading)
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-400">
        <Loader2 className="animate-spin" />
      </div>
    )
  if (!session) return <LoginPage />
  if (recovering) return <SetNewPassword onDone={doneRecovering} />
  return <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <Gate />
    </AuthProvider>
  </StrictMode>,
)
