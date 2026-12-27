import { useEffect, useRef, useState, type FormEvent } from 'react'
import Formatted from '../Formatted'
import { documentTitle, printPdf } from '../lib/pdf'
import { supabase } from '../lib/supabase'
import { API_URL } from '../lib/api'
import { ArrowUpIcon } from '../Icons'
import type { Page } from '../Header'

type Message = { role: 'user' | 'assistant'; content: string }

const SUGGESTIONS = [
  'Explique-moi la séparation des pouvoirs avec un exemple simple.',
  'Comment réussir un commentaire d’arrêt ?',
  'Aide-moi à organiser mes révisions.',
  'Je stresse pour mes examens.',
]

class QuotaError extends Error {}
class OffError extends Error {}

/** Heure locale du renouvellement (minuit UTC). */
function renewal() {
  const d = new Date()
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1))
    .toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

async function askLucille(messages: Message[]): Promise<string> {
  const { data } = await supabase.auth.getSession()
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${data.session?.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ messages: messages.slice(-20) }),
  })
  const body = await response.json()
  if (body.code === 'quota') throw new QuotaError()
  if (body.code === 'ai_off') throw new OffError(body.error)
  if (!response.ok) throw new Error(body.error)
  return body.answer
}

type Props = {
  initialId: string | null | undefined
  onConversation: (id: string) => void
  onThinking: (thinking: boolean) => void
  onPage: (page: Page) => void
}

export default function Chat({ initialId, onConversation, onThinking, onPage }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [thinking, setThinking] = useState(false)
  const [found, setFound] = useState<string[] | null>(null)
  const [fresh, setFresh] = useState<Message | null>(null)
  const [exhausted, setExhausted] = useState(false)
  const [off, setOff] = useState('')

  const [kept, setKept] = useState<number[]>([])
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const alive = useRef(true)
  const startId = useRef(initialId)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // Ouvre la discussion choisie, ou reprend la dernière.
  useEffect(() => {
    async function load() {
      let id = startId.current
      if (id === undefined) {
        const last = await supabase
          .from('conversations')
          .select('id')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (last.error) throw last.error
        id = last.data?.id ?? null
      }
      if (!id) return
      const history = await supabase
        .from('messages')
        .select('role, content')
        .eq('conversation_id', id)
        .order('created_at')
      if (history.error) throw history.error
      if (!alive.current) return
      setConversationId(id)
      setMessages(history.data as Message[])
      onConversation(id)
    }
    load()
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false))
  }, [onConversation])

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages, thinking, found, exhausted, off])

  useEffect(() => {
    onThinking(thinking)
    return () => onThinking(false)
  }, [thinking, onThinking])

  /** Montre les articles réellement trouvés pour cette question (recherche gratuite). */
  async function lookUp(list: Message[]) {
    setFound(null)
    const question = list.filter((m) => m.role === 'user').slice(-2).map((m) => m.content).reverse().join(' ')
    const { data } = await supabase.rpc('search_articles', { question: question.slice(0, 1000), max_results: 4 })
    if (alive.current) setFound((data ?? []).map((a: { title: string; number: string }) => `${a.title}, article ${a.number}`))
  }

  async function save(id: string, message: Message) {
    const { error } = await supabase.from('messages').insert({ conversation_id: id, ...message })
    if (error) throw error
  }

  async function keep(index: number, content: string) {
    const { error } = await supabase.from('notes').insert({ title: documentTitle(content, messages[index - 1]?.content ?? 'Fiche'), body: content.slice(0, 20000) })
    if (error) setError(error.message)
    else setKept((list) => [...list, index])
  }

  // La zone de saisie grandit avec le texte collé (arrêt, cours…).
  useEffect(() => {
    const box = input.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight}px`
  }, [text])

  async function send(event: FormEvent) {
    event.preventDefault()
    const content = text.trim()
    if (!content || busy) return
    setBusy(true)
    setThinking(true)
    setExhausted(false)
    setOff('')
    setError('')
    const previous = messages
    const question: Message = { role: 'user', content }
    setMessages([...previous, question])
    setText('')
    try {
      let id = conversationId
      if (!id) {
        const created = await supabase
          .from('conversations')
          .insert({ title: content.slice(0, 60) })
          .select('id')
          .single()
        if (created.error) throw created.error
        id = created.data.id as string
        setConversationId(id)
        if (alive.current) onConversation(id)
      }
      lookUp([...previous, question])
      const answer: Message = { role: 'assistant', content: await askLucille([...previous, question]) }
      // Enregistrés après la réponse, pour ne pas garder de question orpheline en cas d'échec.
      await save(id, question)
      await save(id, answer)
      setFresh(answer)
      setMessages([...previous, question, answer])
    } catch (e) {
      setMessages(previous)
      setText(content)
      if (e instanceof QuotaError) setExhausted(true)
      else if (e instanceof OffError) setOff(e.message)
      else setError(e instanceof Error ? e.message : (e as { message: string }).message)
    } finally {
      setThinking(false)
      setBusy(false)
    }
  }

  return (
    <>
      <div className="scroll chat" aria-live="polite">
        {messages.length === 0 && !busy && (
          <div className="welcome">
            <h2 className="title">Coucou, je suis là.</h2>
            <p>Droit, science politique, méthode ou petit coup de mou : on commence par quoi ?</p>
            {SUGGESTIONS.map((suggestion) => (
              <button key={suggestion} className="chip glass"
                onClick={() => {
                  setText(suggestion)
                  input.current?.focus()
                }}>
                {suggestion}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'user' ? m.content : (
              <>
                <Formatted text={m.content} reveal={m === fresh} />
                <div className="actions">
                  <button type="button" className="link" onClick={() => printPdf(m.content)}>PDF</button>
                  <button type="button" className="link" disabled={kept.includes(i)} onClick={() => keep(i, m.content)}>
                    {kept.includes(i) ? 'Fiche gardée' : 'Garder en fiche'}
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
        {thinking && (
          <div className="thinking-card" role="status">
            <p className="lead">Laisse-moi réfléchir…</p>
            <p className="step">Je relis notre échange</p>
            <p className="step" style={{ animationDelay: '0.5s' }}>
              {found === null ? 'Je cherche dans les textes' : found.length
                ? 'Je consulte :' : 'Aucun article trouvé : je réponds avec mes connaissances, à vérifier'}
            </p>
            {found?.map((article, i) => <p key={i} className="step">{article}</p>)}
            <p className="step" style={{ animationDelay: '1.4s' }}>Je prépare ma réponse</p>
          </div>
        )}
        {busy && !thinking && <p className="hint">J’ouvre la discussion…</p>}
        {(exhausted || off) && (
          <div className="card glass" role="status">
            <h2 className="title">{off ? 'Je fais une pause' : `On reprend à ${renewal()}`}</h2>
            <p className="hint">{off || 'Mes réponses du jour sont épuisées, mais tu peux continuer à travailler. Ton historique reste ouvert.'}</p>
            <button type="button" className="btn" onClick={() => onPage('revisions')}>Réviser mes cartes et quiz</button>
            <button type="button" className="btn" onClick={() => onPage('textes')}>Lire les textes</button>
          </div>
        )}
        <div ref={end} />
      </div>
      <div className="dock">
        {error && <p role="alert" className="error">{error}</p>}
        <form onSubmit={send} className="composer glass">
          <textarea ref={input} rows={1} aria-label="Ta question" placeholder="Parle à Lucille" maxLength={12000} value={text}
            onChange={(e) => setText(e.target.value)} />
          <button className="send" aria-label="Envoyer" disabled={busy}>
            <ArrowUpIcon />
          </button>
        </form>
      </div>
    </>
  )
}
