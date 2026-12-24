import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Client public uniquement : aucune clé service_role ne doit être utilisée ici.
export const hasSupabase = Boolean(url && key && !String(url).includes('YOUR_PROJECT'))
export const supabase = hasSupabase ? createClient(url, key) : null
