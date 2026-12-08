import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined

/** null when the project has not been configured yet (no .env.local). */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null

/** Sign-up is on by default (new accounts wait for admin approval). */
export const allowSignup = import.meta.env.VITE_ALLOW_SIGNUP !== 'false'
