import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { supabase } from './supabase'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { LoginPage, SetNewPassword, SetupNeeded } from './auth/LoginPage'
import { AccessGate, Spinner } from './auth/Access'

function Gate() {
  const { session, loading, recovering, doneRecovering } = useAuth()
  if (!supabase) return <SetupNeeded />
  if (loading) return <Spinner />
  if (!session) return <LoginPage />
  if (recovering) return <SetNewPassword onDone={doneRecovering} />
  return (
    <AccessGate>
      <App />
    </AccessGate>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <Gate />
    </AuthProvider>
  </StrictMode>,
)
