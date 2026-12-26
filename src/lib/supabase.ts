import { createClient } from '@supabase/supabase-js'

// Valeurs publiques (protégées par les règles RLS), fixées ici pour qu'un .env ajouté par l'hébergeur ne les remplace pas.
export const url = 'https://edwpgolakkpesxncnvxz.supabase.co'
const key = 'sb_publishable_zM_P-begKTZa-OkDuFeKsQ_DpWKKc4i'

export const supabase = createClient(url, key)
