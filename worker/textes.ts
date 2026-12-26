import type { Env } from './handler'

const MAX_FILE = 15 * 1024 * 1024

type Reply = (body: unknown, status?: number) => Response

const supabaseHeaders = (env: Env, authorization: string) => ({
  Authorization: authorization,
  apikey: env.SUPABASE_ANON_KEY,
  'Content-Type': 'application/json',
})

/** Convertit un PDF en texte, pour les administrateurs seulement. */
export async function extract(request: Request, env: Env, authorization: string, reply: Reply) {
  // La sécurité de la base ne renvoie à chacun que sa propre ligne.
  const admin = await fetch(`${env.SUPABASE_URL}/rest/v1/app_admins?select=user_id`, {
    headers: supabaseHeaders(env, authorization),
  })
  if (!admin.ok || ((await admin.json()) as unknown[]).length === 0) return reply({ error: 'Réservé à l’administrateur' }, 403)

  const file = (await request.formData().catch(() => null))?.get('file')
  if (!file || typeof file === 'string') return reply({ error: 'Fichier manquant' }, 400)
  if (file.size > MAX_FILE) return reply({ error: 'Fichier trop lourd (15 Mo maximum)' }, 413)
  if (!env.AI?.toMarkdown) return reply({ error: 'Lecture des PDF indisponible' }, 503)

  const result = await env.AI.toMarkdown({ name: 'texte.pdf', blob: new Blob([await file.arrayBuffer()], { type: 'application/pdf' }) })
    .catch(() => null)
  if (!result || result.format === 'error' || !result.data) return reply({ error: 'Ce fichier n’a pas pu être lu' }, 422)
  return reply({ text: result.data })
}

/** Articles liés à la question, à joindre à la consigne. Chaîne vide si rien n'est trouvé. */
export async function sources(env: Env, authorization: string, question: string) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/search_articles`, {
    method: 'POST',
    headers: supabaseHeaders(env, authorization),
    body: JSON.stringify({ question: question.slice(0, 1000), max_results: 4 }),
  }).catch(() => null)
  if (!res?.ok) return ''
  const found = (await res.json()) as { title: string; number: string; content: string }[]
  if (!found.length) return ''
  return '\n\nTEXTES FOURNIS\n' + found.map((a) => `[${a.title}, article ${a.number}]\n${a.content.slice(0, 1500)}`).join('\n\n')
}
