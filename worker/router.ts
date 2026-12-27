// AI Router : choisit le fournisseur et le modèle, bascule en cas de panne, compte la consommation.
import { ADAPTERS, ProviderError, type AiBinding, type Message } from './providers'

export type Provider = { name: string; enabled: boolean; priority: number; paid: boolean; monthly_budget: number; key_cipher: string | null }
export type Model = { provider: string; model: string; tier: 'eco' | 'fort'; price_in: number; price_out: number }
export type State = { provider: string; failures: number; open_until: string | null; last_error?: string | null }
export type Settings = { daily_limit: number; per_minute: number; cache: boolean; switch_on: string[]; routes: Record<string, string> }
export type Context = { recent: number; settings: Settings; providers: Provider[]; models: Model[]; state: State[]; spent: Record<string, number> }
export type Candidate = { provider: Provider; model: Model; cost: number }
export type Env = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; LUCILLE_SECRET?: string; AI?: AiBinding }

export function classify(question: string, quiz: boolean) {
  if (quiz) return 'quiz'
  if (/arr[êe]t|jurisprudence/i.test(question)) return 'jurisprudence'
  if (/fiche/i.test(question)) return 'fiche'
  if (/dissertation|commentaire|cas pratique|consultation|synth[èe]se|expos[ée]|examen blanc|m[ée]moire/i.test(question) || question.length > 1500)
    return 'devoir'
  return question.length < 80 ? 'simple' : 'cours'
}

/** Fournisseurs utilisables, dans l'ordre d'essai : priorité, puis coût estimé. */
export function plan(ctx: Context, task: string, chars: number, maxTokens: number, now = Date.now()) {
  const tier = ctx.settings.routes[task] === 'fort' ? 'fort' : 'eco'
  const list: Candidate[] = []
  for (const provider of ctx.providers) {
    if (!provider.enabled || (provider.name !== 'workersai' && !provider.key_cipher)) continue
    const state = ctx.state.find((s) => s.provider === provider.name)
    if (state?.open_until && Date.parse(state.open_until) > now) continue
    const models = ctx.models.filter((m) => m.provider === provider.name)
    const model = models.find((m) => m.tier === tier) ?? models[0]
    if (!model) continue
    const cost = (chars / 4 * model.price_in + maxTokens * model.price_out) / 1e6
    // Un fournisseur payant n'est appelé que dans la limite du plafond fixé.
    if (provider.paid && (ctx.spent[provider.name] ?? 0) + cost > provider.monthly_budget) continue
    list.push({ provider, model, cost })
  }
  return list.sort((a, b) => a.provider.priority - b.provider.priority || a.cost - b.cost)
}

type Request = { task: string; system: string; messages: Message[]; maxTokens: number }
type Deps = { key: (p: Provider) => Promise<string>; ai?: AiBinding; adapters?: typeof ADAPTERS; wait?: (ms: number) => Promise<unknown>; now?: () => number }

export async function run(ctx: Context, candidates: Candidate[], request: Request, deps: Deps) {
  const { adapters = ADAPTERS, wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now } = deps
  const calls: object[] = []
  const states: object[] = []
  const events: { from_provider: string; to_provider: string | null; reason: string }[] = []
  let answer: string | undefined
  let failure: ProviderError | undefined

  for (const [index, { provider, model }] of candidates.entries()) {
    const { name } = provider
    const previous = ctx.state.find((s) => s.provider === name)
    try {
      const ask = async () => adapters[name]({ ...request, model: model.model, key: await deps.key(provider) }, deps.ai)
      // Une seule nouvelle tentative, et seulement après une panne : un délai dépassé a pu être facturé.
      const result = await ask().catch(async (e) => {
        if (!(e instanceof ProviderError) || e.kind !== 'down') throw e
        await wait(600)
        return ask()
      })
      const cost = (result.tokensIn * model.price_in + result.tokensOut * model.price_out) / 1e6
      calls.push({ provider: name, model: model.model, task: request.task, tokens_in: result.tokensIn, tokens_out: result.tokensOut, cost })
      if (previous?.failures || previous?.open_until || result.limits && Object.keys(result.limits).length)
        states.push({ provider: name, failures: 0, open_until: null, last_error: null, limits: result.limits })
      answer = result.text
      break
    } catch (e) {
      failure = e instanceof ProviderError ? e : new ProviderError('down', String(e).slice(0, 200))
      // Refus ou requête invalide : changer de fournisseur n'a pas de sens.
      if (failure.kind === 'request' || failure.kind === 'refused') break
      const failures = (previous?.failures ?? 0) + 1
      // Disjoncteur : quota et clé refusée coupent tout de suite, les pannes après trois échecs.
      const pause = failure.kind === 'rate' ? (failure.retryAfter ?? 60) : failure.kind === 'auth' ? 600 : failures >= 3 ? 120 : 0
      states.push({ provider: name, failures, open_until: pause ? new Date(now() + pause * 1000).toISOString() : null, last_error: `${failure.kind} : ${failure.message}`, limits: null })
      const mayBeBilled = failure.kind === 'timeout' && provider.paid
      const next = !mayBeBilled && ctx.settings.switch_on.includes(failure.kind) ? candidates[index + 1] : undefined
      events.push({ from_provider: name, to_provider: next?.provider.name ?? null, reason: failure.kind })
      if (!next) break
    }
  }
  return { answer, failure, calls, states, events }
}

// --- Clés chiffrées (AES-GCM) avec le secret du serveur, jamais lisibles depuis l'application. ---
const bytes = (text: string) => new TextEncoder().encode(text)
const digest = (text: string) => crypto.subtle.digest('SHA-256', bytes(text))
const aes = async (secret: string) => crypto.subtle.importKey('raw', await digest(`cles:${secret}`), 'AES-GCM', false, ['encrypt', 'decrypt'])
const b64 = (data: Uint8Array) => btoa(String.fromCharCode(...data))
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

export async function encrypt(secret: string, value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(secret), bytes(value))
  return `${b64(iv)}.${b64(new Uint8Array(data))}`
}

export async function decrypt(secret: string, cipher: string) {
  const [iv, data] = cipher.split('.')
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aes(secret), unb64(data)))
}

export async function hash(text: string) {
  return b64(new Uint8Array(await digest(text)))
}

export async function rpc(env: Env, authorization: string, name: string, args: object) {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { Authorization: authorization, apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  }).catch(() => null)
  if (!res?.ok) return undefined
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

/** Réglages du moteur ; si la base ne répond pas, seul le modèle intégré reste disponible. */
export async function load(env: Env, authorization: string): Promise<Context> {
  const found = env.LUCILLE_SECRET ? await rpc(env, authorization, 'ai_context', { p_secret: env.LUCILLE_SECRET }) : undefined
  return found ?? {
    recent: 0,
    settings: { daily_limit: 0, per_minute: 6, cache: false, switch_on: [], routes: {} },
    providers: [{ name: 'workersai', enabled: true, priority: 1, paid: false, monthly_budget: 0, key_cipher: null }],
    models: [{ provider: 'workersai', model: '@cf/openai/gpt-oss-120b', tier: 'eco', price_in: 0, price_out: 0 }],
    state: [],
    spent: {},
  }
}

export const keyOf = (env: Env) => async (p: Provider) => (p.key_cipher ? decrypt(env.LUCILLE_SECRET!, p.key_cipher) : '')

/** Administration : enregistrer une clé ou tester une connexion. */
export async function admin(env: Env, authorization: string, body: { action?: string; provider?: string; key?: string }, reply: (b: unknown, s?: number) => Response) {
  const headers = { Authorization: authorization, apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }
  if ((await rpc(env, authorization, 'is_admin', {})) !== true) return reply({ error: 'Réservé à l’administrateur' }, 403)
  const name = String(body.provider ?? '')
  if (!env.LUCILLE_SECRET || !(name in ADAPTERS)) return reply({ error: 'Requête invalide' }, 400)

  if (body.action === 'key') {
    const key = String(body.key ?? '').trim()
    if (key && (key.length < 20 || key.length > 300 || /\s/.test(key))) return reply({ error: 'Cette clé ne ressemble pas à une clé API.' }, 400)
    const saved = await fetch(`${env.SUPABASE_URL}/rest/v1/ai_providers?name=eq.${name}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ key_cipher: key ? await encrypt(env.LUCILLE_SECRET, key) : null }),
    })
    // Une nouvelle clé remet le fournisseur en service.
    await fetch(`${env.SUPABASE_URL}/rest/v1/ai_state?provider=eq.${name}`, { method: 'DELETE', headers })
    return saved.ok ? reply({ ok: true }) : reply({ error: 'La clé n’a pas pu être enregistrée.' }, 502)
  }

  const ctx = await load(env, authorization)
  const provider = ctx.providers.find((p) => p.name === name)
  const model = ctx.models.find((m) => m.provider === name && m.tier === 'eco') ?? ctx.models.find((m) => m.provider === name)
  if (!provider || !model) return reply({ error: 'Aucun modèle activé pour ce fournisseur.' }, 400)
  if (provider.name !== 'workersai' && !provider.key_cipher) return reply({ error: 'Aucune clé enregistrée.' }, 400)
  try {
    const result = await ADAPTERS[name]({ model: model.model, key: await keyOf(env)(provider), system: 'Réponds en un mot.', messages: [{ role: 'user', content: 'Dis « prêt ».' }], maxTokens: 300, timeout: 30_000 }, env.AI)
    const cost = (result.tokensIn * model.price_in + result.tokensOut * model.price_out) / 1e6
    await rpc(env, authorization, 'ai_record', { p_secret: env.LUCILLE_SECRET, p_states: [], p_events: [], p_calls: [{ provider: name, model: model.model, task: 'test', tokens_in: result.tokensIn, tokens_out: result.tokensOut, cost }] })
    return reply({ ok: true, model: model.model })
  } catch (e) {
    return reply({ error: `Échec (${e instanceof ProviderError ? `${e.kind} : ${e.message}` : 'clé illisible'})` }, 502)
  }
}
