// Tests sans appel facturé : `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADAPTERS, ProviderError, type Kind } from '../worker/providers'
import { classify, decrypt, encrypt, plan, run, type Context } from '../worker/router'
import handler from '../worker/handler'

const NAMES = ['openai', 'anthropic', 'gemini']
const context = (order = NAMES, extra: Partial<Context> = {}): Context => ({
  recent: 1,
  settings: { daily_limit: 5, per_minute: 6, cache: false, switch_on: ['rate', 'down', 'auth', 'timeout'], routes: { devoir: 'fort' } },
  providers: order.map((name, i) => ({ name, enabled: true, priority: i + 1, paid: name !== 'gemini', monthly_budget: 10, key_cipher: 'x' })),
  models: order.flatMap((provider) => [
    { provider, model: `${provider}-eco`, tier: 'eco' as const, price_in: 1, price_out: 2 },
    { provider, model: `${provider}-fort`, tier: 'fort' as const, price_in: 3, price_out: 6 },
  ]),
  state: [],
  spent: {},
  ...extra,
})
const ok = async () => ({ text: 'ok', tokensIn: 1000, tokensOut: 500 })
const fail = (kind: Kind) => async () => { throw new ProviderError(kind, kind) }
const request = { task: 'cours', system: 's', messages: [{ role: 'user' as const, content: 'q' }], maxTokens: 100 }
const deps = (adapters: object) => ({ adapters: adapters as typeof ADAPTERS, key: async () => 'k', wait: async () => {} })
const go = (ctx: Context, adapters: object) => run(ctx, plan(ctx, 'cours', 100, 100), request, deps(adapters))

test('choix du modèle selon la tâche', () => {
  assert.equal(classify('Fais une dissertation sur l’État', false), 'devoir')
  assert.equal(classify('Commente cet arrêt', false), 'jurisprudence')
  assert.equal(classify('C’est quoi la loi ?', false), 'simple')
  assert.equal(plan(context(), 'devoir', 10, 10)[0].model.model, 'openai-fort')
  assert.equal(plan(context(), 'simple', 10, 10)[0].model.model, 'openai-eco')
})

for (const [from, to] of [['openai', 'anthropic'], ['anthropic', 'gemini'], ['gemini', 'openai']]) {
  test(`basculement ${from} vers ${to} après quota atteint`, async () => {
    const ctx = context([from, to])
    const seen: unknown[] = []
    const result = await go(ctx, { [from]: fail('rate'), [to]: async (a: { messages: unknown; system: string }) => (seen.push(a.system, a.messages), ok()) })
    assert.equal(result.answer, 'ok')
    assert.deepEqual(result.events, [{ from_provider: from, to_provider: to, reason: 'rate' }])
    assert.deepEqual(seen, ['s', request.messages]) // le contexte suit
    assert.ok((result.states[0] as { open_until: string }).open_until)
  })
}

test('panne : une seule nouvelle tentative puis bascule, disjoncteur au troisième échec', async () => {
  let tries = 0
  const ctx = context(NAMES, { state: [{ provider: 'openai', failures: 2, open_until: null }] })
  const result = await go(ctx, { openai: async () => { tries++; throw new ProviderError('down', 'x') }, anthropic: ok })
  assert.equal(tries, 2)
  assert.ok((result.states[0] as { open_until: string }).open_until)
})

test('refus, requête invalide et délai payant : pas de bascule', async () => {
  for (const kind of ['refused', 'request', 'timeout'] as const) {
    let other = 0
    const result = await go(context(), { openai: fail(kind), anthropic: async () => (other++, ok()) })
    assert.equal(other, 0, kind)
    assert.equal(result.answer, undefined)
  }
})

test('fournisseur coupé, sans clé ou budget épuisé : écarté', () => {
  const ctx = context(NAMES, { spent: { openai: 10 }, state: [{ provider: 'anthropic', failures: 3, open_until: new Date(Date.now() + 60000).toISOString() }] })
  assert.deepEqual(plan(ctx, 'cours', 100, 100).map((c) => c.provider.name), ['gemini'])
  ctx.providers[2].key_cipher = null
  assert.deepEqual(plan(ctx, 'cours', 100, 100), [])
})

test('coût compté à partir des tokens annoncés', async () => {
  const result = await go(context(), { openai: ok })
  assert.equal((result.calls[0] as { cost: number }).cost, 0.002)
})

test('clés chiffrées, illisibles sans le secret', async () => {
  const cipher = await encrypt('secret-serveur', 'sk-exemple-de-cle')
  assert.ok(!cipher.includes('sk-exemple'))
  assert.equal(await decrypt('secret-serveur', cipher), 'sk-exemple-de-cle')
  await assert.rejects(decrypt('autre', cipher))
})

const json = (body: unknown, status = 200) => Response.json(body, { status })

test('adaptateurs : formats et erreurs normalisés', async () => {
  const replies: Record<string, unknown> = {
    openai: { choices: [{ message: { content: 'o' } }], usage: { prompt_tokens: 3, completion_tokens: 1 } },
    anthropic: { content: [{ type: 'text', text: 'a' }], usage: { input_tokens: 3, output_tokens: 1 } },
    google: { candidates: [{ content: { parts: [{ text: 'g' }] } }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 1 } },
  }
  const ask = { model: 'm', key: 'k', system: 's', messages: request.messages, maxTokens: 10 }
  globalThis.fetch = async (url) => json(replies[Object.keys(replies).find((n) => String(url).includes(n))!])
  for (const [name, text] of [['openai', 'o'], ['anthropic', 'a'], ['gemini', 'g']]) {
    const answer = await ADAPTERS[name](ask)
    assert.deepEqual([answer.text, answer.tokensIn, answer.tokensOut], [text, 3, 1])
  }
  for (const [status, message, kind] of [[429, 'slow', 'rate'], [400, 'Your credit balance is too low', 'rate'], [401, 'bad', 'auth'], [503, 'x', 'down'], [400, 'bad field', 'request']] as const) {
    globalThis.fetch = async () => json({ error: { message } }, status)
    await assert.rejects(ADAPTERS.anthropic(ask), (e: ProviderError) => e.kind === kind)
  }
})

test('serveur : plusieurs utilisateurs en même temps, et IA indisponible sans crédit compté', async () => {
  let consumed = 0
  let off = false
  globalThis.fetch = async (url, init) => {
    const u = String(url)
    if (u.includes('/auth/')) return json({ id: 'u' })
    if (u.includes('ai_context')) return json({ ...context(['gemini']), providers: off ? [] : context(['workersai']).providers.map((p) => ({ ...p, paid: false, key_cipher: null })), models: [{ provider: 'workersai', model: 'm', tier: 'eco', price_in: 0, price_out: 0 }] })
    if (u.includes('consume_question')) return json((consumed++, true))
    return json([])
  }
  const env = { SUPABASE_URL: 'https://s', SUPABASE_ANON_KEY: 'k', ALLOWED_ORIGIN: '*', DAILY_LIMIT: '5', LUCILLE_SECRET: 's', AI: { run: async (_m: string, i: any) => ({ output: [{ type: 'message', content: [{ text: i.input.at(-1).content }] }] }) } }
  const call = (content: string) => handler.fetch(new Request('https://x/', { method: 'POST', headers: { Authorization: 'Bearer t' }, body: JSON.stringify({ messages: [{ role: 'user', content }] }) }), env)
  const answers = await Promise.all(['Explique la loi', 'Explique le décret'].map(async (q) => ((await (await call(q)).json()) as { answer: string }).answer))
  assert.deepEqual(answers, ['Explique la loi', 'Explique le décret'])
  assert.equal(consumed, 2)
  assert.equal((await call('Bonjour !')).status, 200)
  off = true
  assert.equal((await call('Explique la loi')).status, 503)
  assert.equal(consumed, 2)
})
