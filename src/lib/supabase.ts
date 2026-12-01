import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

// Capture only the recovery intent before the SDK consumes and clears URL tokens.
export const isPasswordRecoveryRedirect = (() => {
  const params = new URLSearchParams(window.location.hash.slice(1))
  return params.get('type') === 'recovery' && Boolean(params.get('access_token') && params.get('refresh_token'))
})()

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null
