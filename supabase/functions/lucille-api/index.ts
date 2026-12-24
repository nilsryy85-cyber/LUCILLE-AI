import handler from './handler.ts'

const get = (name: string) => Deno.env.get(name) ?? ''

Deno.serve((request: Request) => {
  const account = get('CLOUDFLARE_ACCOUNT_ID')
  return handler.fetch(request, {
    SUPABASE_URL: get('SUPABASE_URL'),
    SUPABASE_ANON_KEY: get('SUPABASE_ANON_KEY'),
    // L'accès est contrôlé par le jeton de session, pas par des cookies.
    ALLOWED_ORIGIN: '*',
    // 15 utilisateurs : 5 avec Cloudflare seul, 14 si Groq est activé
    DAILY_LIMIT: get('DAILY_LIMIT') || '5',
    CLOUDFLARE_KEY: account ? get('CLOUDFLARE_KEY') : '',
    GROQ_KEY: get('GROQ_KEY'),
    AI_PROVIDERS: JSON.stringify([
      { url: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`, model: '@cf/openai/gpt-oss-120b', key: 'CLOUDFLARE_KEY' },
      { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-120b', key: 'GROQ_KEY' },
      { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'openai/gpt-oss-20b', key: 'GROQ_KEY' },
    ]),
  })
})
