import { useEffect, useState, type FormEvent } from 'react'
import Formatted from '../Formatted'
import { supabase } from '../lib/supabase'

type Message = { role: 'user' | 'assistant'; content: string }

const API_URL = 'https://lucille-api.lucille-edu.workers.dev'

async function askLucille(messages: Message[]): Promise<string> {
  const { data } = await supabase!.auth.getSession()
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${data.session?.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages: messages.slice(-20) }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error)
  return body.answer
}

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  // Reprend la dernière conversation.
  useEffect(() => {
    async function load() {
      const last = await supabase!
        .from('conversations')
        .select('id')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (last.error) throw last.error
      if (!last.data) return
      const history = await supabase!
        .from('messages')
        .select('role, content')
        .eq('conversation_id', last.data.id)
        .order('created_at')
      if (history.error) throw history.error
      setConversationId(last.data.id)
      setMessages(history.data as Message[])
    }
    load()
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false))
  }, [])

  async function save(id: string, message: Message) {
    const { error } = await supabase!.from('messages').insert({ conversation_id: id, ...message })
    if (error) throw error
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    const content = text.trim()
    if (!content || busy) return
    setBusy(true)
    setError('')
    const previous = messages
    const question: Message = { role: 'user', content }
    setMessages([...previous, question])
    setText('')
    try {
      let id = conversationId
      if (!id) {
        const created = await supabase!
          .from('conversations')
          .insert({ title: content.slice(0, 60) })
          .select('id')
          .single()
        if (created.error) throw created.error
        id = created.data.id as string
        setConversationId(id)
      }
      const answer: Message = { role: 'assistant', content: await askLucille([...previous, question]) }
      // Enregistrés après la réponse, pour ne pas garder de question orpheline en cas d'échec.
      await save(id, question)
      await save(id, answer)
      setMessages([...previous, question, answer])
    } catch (e) {
      setMessages(previous)
      setText(content)
      setError(e instanceof Error ? e.message : (e as { message: string }).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card flex flex-1 flex-col gap-3">
      <button
        className="self-end text-sm underline disabled:opacity-50"
        disabled={busy}
        onClick={() => {
          setConversationId(null)
          setMessages([])
          setError('')
        }}
      >
        Nouvelle conversation
      </button>
      <div className="flex-1 space-y-2" aria-live="polite">
        {messages.length === 0 && !busy && (
          <p className="opacity-70">Posez une question de droit ou de science politique.</p>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[92%] break-words rounded-2xl px-4 py-2 ${
            m.role === 'user' ? 'ml-auto whitespace-pre-wrap bg-violet-600 text-white' : 'bg-slate-200 dark:bg-white/10'
          }`}>
            {m.role === 'user' ? m.content : <Formatted text={m.content} />}
          </div>
        ))}
        {busy && <p className="opacity-70">Un instant…</p>}
      </div>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      <form onSubmit={send} className="flex gap-2">
        <input className="field" aria-label="Votre question" maxLength={4000} value={text}
          onChange={(e) => setText(e.target.value)} />
        <button className="btn" disabled={busy}>Envoyer</button>
      </form>
    </section>
  )
}
