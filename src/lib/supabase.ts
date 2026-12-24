import { createClient } from '@supabase/supabase-js'

// Valeurs publiques (protégées par les règles RLS) ; un fichier .env peut les remplacer.
export const url = import.meta.env.VITE_SUPABASE_URL || 'https://edwpgolakkpesxncnvxz.supabase.co'
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_zM_P-begKTZa-OkDuFeKsQ_DpWKKc4i'

export const supabase = url && key ? createClient(url, key) : null
