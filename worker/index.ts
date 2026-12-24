export interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  ALLOWED_ORIGIN: string
  // Fournisseur IA exposant une API compatible "chat completions"
  AI_URL: string
  AI_MODEL: string
  AI_API_KEY: string // secret, jamais dans le dépôt
}

type Message = { role: 'user' | 'assistant'; content: string }

const SYSTEM_PROMPT = `Tu es LUCILLE, tutrice en droit et science politique pour des adultes. Réponds en français.
- Guide le raisonnement par des questions et des indices ; donne la correction complète si on la demande.
- Aucun texte vérifié ne t'est encore fourni : ne cite ni numéro d'article ni jurisprudence comme certain, et invite à vérifier dans le texte officiel.
- Le droit dépend du pays : demande-le s'il est inconnu.
- En science politique et sur les sujets débattus, présente les courants sans prendre parti.
- Si tu ne sais pas, dis-le.`

const MAX_MESSAGES = 20
const MAX_CHARS = 4000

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

    const ai = await fetch(env.AI_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.AI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.AI_MODEL,
        max_tokens: 1024,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          ...list.map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) })),
        ],
      }),
    })
    if (ai.status === 429) return reply({ error: 'Limite atteinte, réessayez plus tard.' }, 429)
    if (!ai.ok) return reply({ error: "Le service d'IA est indisponible." }, 502)

    const data = (await ai.json()) as { choices?: { message?: { content?: string } }[] }
    const answer = data.choices?.[0]?.message?.content
    return answer ? reply({ answer }) : reply({ error: 'Réponse vide' }, 502)
  },
}
