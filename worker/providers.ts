// Un adaptateur par fournisseur. Même entrée, même sortie, mêmes catégories d'erreur.
export type Message = { role: 'user' | 'assistant'; content: string }
export type Ask = { model: string; key: string; system: string; messages: Message[]; maxTokens: number; timeout?: number }
export type Answer = { text: string; tokensIn: number; tokensOut: number; limits?: Record<string, string> }
export type Kind = 'rate' | 'down' | 'auth' | 'timeout' | 'request' | 'refused'
export type AiBinding = { run(model: string, input: object): Promise<unknown> }

export class ProviderError extends Error {
  constructor(public kind: Kind, message: string, public retryAfter?: number) {
    super(message)
  }
}

async function post(url: string, headers: Record<string, string>, body: object, timeout = 60_000) {
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    })
  } catch (e) {
    const late = (e as Error).name === 'TimeoutError'
    throw new ProviderError(late ? 'timeout' : 'down', late ? 'délai dépassé' : 'injoignable')
  }
  // Les limites annoncées par le fournisseur lui-même.
  const limits: Record<string, string> = {}
  res.headers.forEach((value, name) => {
    if (name.includes('ratelimit')) limits[name] = value
  })
  const data: any = await res.json().catch(() => null)
  if (res.ok && data) return { data, limits }
  const detail = String(data?.error?.message ?? data?.error ?? res.status).slice(0, 200)
  const wait = Number(res.headers.get('retry-after')) || undefined
  if (res.status === 429 || res.status === 402 || /credit balance|insufficient_quota|billing/i.test(detail))
    throw new ProviderError('rate', detail, /credit|quota|billing|per day|daily/i.test(detail) ? (wait ?? 3600) : wait)
  if ([401, 403, 404].includes(res.status) || /api key/i.test(detail)) throw new ProviderError('auth', detail)
  if (res.status >= 500 || res.ok) throw new ProviderError('down', detail)
  throw new ProviderError('request', detail)
}

function done(text: string | undefined, tokensIn = 0, tokensOut = 0, limits?: Record<string, string>): Answer {
  if (!text) throw new ProviderError('down', 'réponse vide')
  return { text, tokensIn, tokensOut, limits }
}

/** OpenAI et Groq parlent le même format. */
const chat = (url: string) => async (a: Ask) => {
  const { data, limits } = await post(url, { Authorization: `Bearer ${a.key}` },
    { model: a.model, max_completion_tokens: a.maxTokens, messages: [{ role: 'system', content: a.system }, ...a.messages] }, a.timeout)
  const choice = data.choices?.[0]
  if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw new ProviderError('refused', 'demande refusée')
  return done(choice?.message?.content, data.usage?.prompt_tokens, data.usage?.completion_tokens, limits)
}

async function anthropic(a: Ask) {
  // La discussion doit commencer par l'étudiant.
  const messages = a.messages.slice(Math.max(0, a.messages.findIndex((m) => m.role === 'user')))
  const { data, limits } = await post('https://api.anthropic.com/v1/messages',
    { 'x-api-key': a.key, 'anthropic-version': '2023-06-01' },
    { model: a.model, max_tokens: a.maxTokens, system: a.system, messages }, a.timeout)
  if (data.stop_reason === 'refusal') throw new ProviderError('refused', 'demande refusée')
  const text = data.content?.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
  return done(text, data.usage?.input_tokens, data.usage?.output_tokens, limits)
}

async function gemini(a: Ask) {
  const { data, limits } = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(a.model)}:generateContent`,
    { 'x-goog-api-key': a.key },
    {
      system_instruction: { parts: [{ text: a.system }] },
      contents: a.messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: a.maxTokens },
    }, a.timeout)
  const candidate = data.candidates?.[0]
  if (data.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY') throw new ProviderError('refused', 'demande refusée')
  const text = candidate?.content?.parts?.filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('')
  const usage = data.usageMetadata
  return done(text, usage?.promptTokenCount, (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0), limits)
}

async function workersai(a: Ask, ai?: AiBinding) {
  if (!ai) throw new ProviderError('auth', 'Workers AI non configuré')
  let result: any
  try {
    result = await ai.run(a.model, { input: [{ role: 'system', content: a.system }, ...a.messages], max_output_tokens: a.maxTokens })
  } catch (e) {
    const detail = String((e as Error).message).slice(0, 200)
    throw new ProviderError(/neuron|limit|capacity/i.test(detail) ? 'rate' : 'down', detail, /neuron|daily/i.test(detail) ? 3600 : undefined)
  }
  const text = result.output?.filter((o: any) => o.type === 'message').flatMap((o: any) => o.content ?? []).map((c: any) => c.text).join('')
  return done(text, result.usage?.input_tokens ?? result.usage?.prompt_tokens, result.usage?.output_tokens ?? result.usage?.completion_tokens)
}

export const ADAPTERS: Record<string, (a: Ask, ai?: AiBinding) => Promise<Answer>> = {
  openai: chat('https://api.openai.com/v1/chat/completions'),
  groq: chat('https://api.groq.com/openai/v1/chat/completions'),
  anthropic,
  gemini,
  workersai,
}
