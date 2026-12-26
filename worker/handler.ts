export interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  ALLOWED_ORIGIN: string
  // Liste JSON ordonnée : [{"url":"...","model":"...","key":"NOM_DU_SECRET"}]
  AI_PROVIDERS: string
  DAILY_LIMIT: string // questions par utilisateur et par jour
  AI?: { run(model: string, input: object): Promise<unknown> } // Workers AI, sans clé
  // Les secrets (clés API) sont lus par leur nom et ne vont jamais dans le dépôt.
  [secret: string]: unknown
}

type Message = { role: 'user' | 'assistant'; content: string }

const SYSTEM_PROMPT = `Tu es LUCILLE, tutrice en droit et science politique pour des adultes. Réponds en français.
- Guide le raisonnement par des questions et des indices ; donne la correction complète si on la demande.
- Aucun texte vérifié ne t'est encore fourni : ne cite ni numéro d'article ni jurisprudence comme certain, et invite à vérifier dans le texte officiel.
- Le droit dépend du pays : demande-le s'il est inconnu.
- En science politique et sur les sujets débattus, présente les courants sans prendre parti.
- Si tu ne sais pas, dis-le.
- L'écran est un téléphone : phrases courtes, listes à puces, pas de tableaux.`

const MAX_MESSAGES = 20
const MAX_CHARS = 4000

type AiResult = { output?: { type: string; content?: { type: string; text: string }[] }[] }

async function askWorkersAI(env: Env, messages: object[]) {
  if (!env.AI) return
  try {
    const result = (await env.AI.run('@cf/openai/gpt-oss-120b', { input: messages, max_output_tokens: 1024 })) as AiResult
    return result.output
      ?.filter((o) => o.type === 'message')
      .flatMap((o) => o.content ?? [])
      .map((c) => c.text)
      .join('')
  } catch (e) {
    console.warn('Workers AI indisponible', e)
  }
}

type Provider = { url: string; model: string; key: string }

/** Essaie chaque modèle dans l'ordre ; passe au suivant en cas de quota atteint ou de panne. */
async function askProviders(env: Env, messages: object[]) {
  const direct = await askWorkersAI(env, messages)
  if (direct) return { answer: direct }

  let limited = false
  let providers: Provider[] = []
  try {
    providers = JSON.parse(env.AI_PROVIDERS || '[]')
  } catch {
    console.error('AI_PROVIDERS invalide')
  }
  for (const p of providers) {
    if (!env[p.key]) continue
    try {
      const res = await fetch(p.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env[p.key]}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: p.model, max_tokens: 1024, messages }),
        signal: AbortSignal.timeout(30_000),
      })
      if (res.ok) {
        const data = (await res.json()) as { choices?: { message?: { content?: string } }[] }
        const answer = data.choices?.[0]?.message?.content
        if (answer) return { answer }
      }
      if (res.status === 429) limited = true
      console.warn(`Modèle ${p.model} indisponible (${res.status})`)
    } catch (e) {
      console.warn(`Modèle ${p.model} injoignable`, e)
    }
  }
  return { limited }
}

function isMessage(m: unknown): m is Message {
  const x = m as Message
  return !!x && (x.role === 'user' || x.role === 'assistant') && typeof x.content === 'string'
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    }
    const reply = (body: unknown, status = 200) => Response.json(body, { status, headers })

    if (request.method === 'OPTIONS') return new Response(null, { headers })
    if (request.method !== 'POST') return reply({ error: 'Méthode non autorisée' }, 405)

    // Seul un utilisateur connecté peut consommer le quota IA.
    const authorization = request.headers.get('Authorization') ?? ''
    if (!authorization.startsWith('Bearer ')) return reply({ error: 'Connexion requise' }, 401)
    const user = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: env.SUPABASE_ANON_KEY },
    })
    if (!user.ok) return reply({ error: 'Session invalide' }, 401)

    const body = (await request.json().catch(() => null)) as { messages?: unknown } | null
    const list = Array.isArray(body?.messages) ? body.messages.slice(-MAX_MESSAGES) : []
    if (list.length === 0 || !list.every(isMessage)) return reply({ error: 'Requête invalide' }, 400)
    if (list[list.length - 1].content.length > MAX_CHARS) return reply({ error: 'Message trop long' }, 413)

    // La base compte avec le jeton de l'utilisateur ; en cas d'erreur, on bloque.
    const quota = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/consume_question`, {
      method: 'POST',
      headers: { Authorization: authorization, apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ daily_limit: Number(env.DAILY_LIMIT) || 5 }),
    })
    if (!quota.ok) return reply({ error: 'Quota indisponible' }, 503)
    if ((await quota.json()) !== true) return reply({ error: 'Vous avez atteint votre limite du jour.' }, 429)

    const result = await askProviders(env, [
      { role: 'system', content: SYSTEM_PROMPT },
      ...list.map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) })),
    ])
    if (result.answer) return reply({ answer: result.answer })
    return result.limited
      ? reply({ error: 'Limite atteinte, réessayez plus tard.' }, 429)
      : reply({ error: "Le service d'IA est indisponible." }, 502)
  },
}
