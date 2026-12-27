import { supabase } from './supabase'

export type Kind = 'note' | 'cards' | 'quiz' | 'plan'

export async function createShare(kind: Kind, title: string, payload: unknown): Promise<string> {
  const { data, error } = await supabase.from('shares').insert({ kind, title: title.slice(0, 200), payload }).select('code').single()
  if (error) throw new Error(error.message)
  return data.code
}

/** Copie un partage dans l'espace de l'étudiant. Seuls les champs attendus sont repris. */
export async function importShare(code: string): Promise<string> {
  const { data, error } = await supabase.rpc('get_share', { share_code: code })
  if (error) throw new Error(error.message)
  const share = data?.[0] as { kind: Kind; title: string; payload: any } | undefined
  if (!share) throw new Error('Code inconnu')
  const p = share.payload
  const result =
    share.kind === 'note'
      ? await supabase.from('notes').insert({ title: share.title, body: String(p.body ?? '') })
      : share.kind === 'cards'
        ? await supabase.from('flashcards').insert(p.cards.map((c: any) => ({ front: c.front, back: c.back, subject: c.subject ?? '' })))
        : share.kind === 'quiz'
          ? await supabase.from('saved_quizzes').insert({ topic: share.title, questions: p.questions })
          : await supabase.from('sessions').insert(p.sessions.map((s: any) => ({
              kind: s.kind, subject: s.subject, activity: s.activity, day: s.day, minutes: s.minutes,
            })))
  if (result.error) throw new Error(result.error.message)
  return share.title
}
