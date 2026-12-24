import handler, { type Env } from './handler'

const groq = (model: string) => ({ url: 'https://api.groq.com/openai/v1/chat/completions', model, key: 'GROQ_KEY' })

export default {
  fetch(request: Request, env: Env) {
    // Secours Groq, actif seulement si le secret GROQ_KEY est défini.
    return handler.fetch(request, {
      ...env,
      AI_PROVIDERS: JSON.stringify([groq('openai/gpt-oss-120b'), groq('openai/gpt-oss-20b')]),
    })
  },
}
