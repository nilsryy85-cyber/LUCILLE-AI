import { useCallback, useEffect, useState, type FormEvent } from 'react'
import Formatted from '../Formatted'
import { API_URL } from '../lib/api'
import { createShare, importShare, type Kind } from '../lib/share'
import { supabase } from '../lib/supabase'
import { turn } from '../lib/turns'

type Info = { id: string; code: string; host: string; title: string; minutes: number; capacity: number; started_at: string | null }
type Member = { user_id: string; name: string; subject: string; chapters: string; removed: boolean }
type Post = { id: number; user_id: string; author: string; topic: string; chapter: string; kind: string; body: string; share_code: string | null }
type Item = { key: string; kind: Kind; title: string; payload: unknown }

/** Ce que l'étudiant peut partager dans la séance. */
async function myItems(): Promise<Item[]> {
  const [notes, cards, quizzes, plan] = await Promise.all([
    supabase.from('notes').select('id, title, body').limit(50),
    supabase.from('flashcards').select('id, front, back, subject').limit(200),
    supabase.from('quiz_results').select('topic, questions').order('created_at', { ascending: false }).limit(50),
    supabase.from('sessions').select('kind, subject, activity, day, minutes').order('day').limit(100),
  ])
  const items: Item[] = (notes.data ?? []).map((n) => ({ key: `n${n.id}`, kind: 'note', title: n.title, payload: { body: n.body } }))
  for (const c of cards.data ?? []) items.push({ key: `c${c.id}`, kind: 'cards', title: `Fiche : ${c.front}`.slice(0, 200), payload: { cards: [c] } })
  if ((cards.data?.length ?? 0) > 1) items.push({ key: 'all', kind: 'cards', title: 'Toutes mes fiches', payload: { cards: cards.data } })
  const seen = new Set<string>()
  for (const q of quizzes.data ?? []) {
    if (!q.questions || seen.has(q.topic)) continue
    seen.add(q.topic)
    items.push({ key: `q${q.topic}`, kind: 'quiz', title: q.topic, payload: { questions: q.questions } })
  }
  if (plan.data?.length) items.push({ key: 'plan', kind: 'plan', title: 'Mon planning de révision', payload: { sessions: plan.data } })
  return items
}

export default function Room({ id, userId, onLeave }: { id: string; userId: string; onLeave: () => void }) {
  const [room, setRoom] = useState<Info | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [posts, setPosts] = useState<Post[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [now, setNow] = useState(Date.now())
  const [subject, setSubject] = useState('')
  const [chapters, setChapters] = useState('')
  const [chapter, setChapter] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const [r, m, p] = await Promise.all([
      supabase.from('rooms').select('*').eq('id', id).maybeSingle(),
      supabase.from('room_members').select('user_id, name, subject, chapters, removed').eq('room_id', id).order('joined_at'),
      supabase.from('room_posts').select('*').eq('room_id', id).order('id').limit(500),
    ])
    const error = r.error ?? m.error ?? p.error
    if (error) return setMessage(error.message)
    if (!r.data) return setMessage('Tu n’as plus accès à cette séance.')
    setRoom(r.data)
    setMembers(m.data ?? [])
    setPosts(p.data ?? [])
  }, [id])

  // La séance se met à jour toute seule.
  useEffect(() => {
    load()
    const refresh = setInterval(load, 4000)
    const clock = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      clearInterval(refresh)
      clearInterval(clock)
    }
  }, [load])

  const present = members.filter((m) => !m.removed)
  const me = present.find((m) => m.user_id === userId)
  const host = room?.host === userId
  const current = room?.started_at ? turn(room.started_at, room.minutes, present.length, now) : null
  const speaker = current && !current.over ? present[current.index] : undefined
  const over = current?.over ?? false
  const topic = speaker?.subject || me?.subject || ''

  async function check(query: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await query
    setMessage(error?.message ?? '')
    await load()
    return !error
  }

  const post = (values: object) =>
    check(supabase.from('room_posts').insert({ room_id: id, author: me!.name, topic, chapter: chapter.trim(), ...values }))

  async function send(event: FormEvent) {
    event.preventDefault()
    if (text.trim() && (await post({ body: text.trim() }))) setText('')
  }

  async function askLucille() {
    const question = text.trim()
    if (!question) return setMessage('Écris d’abord ta question, puis touche « Demander à Lucille ».')
    setBusy(true)
    setMessage('')
    try {
      const { data } = await supabase.auth.getSession()
      const response = await fetch(`${API_URL}/room`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: id, topic, messages: [{ role: 'user', content: question }] }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error)
      setText('')
      await load()
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function shareItem(key: string) {
    const item = items.find((i) => i.key === key)
    if (!item) return
    try {
      const code = await createShare(item.kind, item.title, item.payload)
      await post({ kind: 'partage', body: item.title, share_code: code })
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  async function keep(code: string) {
    try {
      setMessage(`« ${await importShare(code)} » est copié chez toi.`)
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  async function keepSummary() {
    const body = posts.map((p) => `${p.topic || 'Général'}${p.chapter ? ` · ${p.chapter}` : ''}\n${p.author} : ${p.body}`).join('\n\n')
    const { error } = await supabase.from('notes').insert({ title: `Récap : ${room!.title}`, body: body.slice(0, 20000) })
    setMessage(error?.message ?? 'Récapitulatif gardé dans ta bibliothèque.')
  }

  if (!room || !me) {
    return (
      <div className="scroll">
        <p className="hint">{message || 'Chargement…'}</p>
        <button className="btn" onClick={onLeave}>Retour</button>
      </div>
    )
  }

  const clock = current ? `${Math.floor(current.left / 60)}:${String(current.left % 60).padStart(2, '0')}` : ''

  return (
    <div className="scroll">
      <button className="link" onClick={onLeave}>← Mes séances</button>
      <section className="card glass">
        <h2 className="title">{room.title}</h2>
        <p className="hint">Code : <strong className="code">{room.code}</strong> · {present.length} sur {room.capacity} · {room.minutes} min</p>
        {speaker && <p role="status"><strong>Au tour de {speaker.name}</strong> : {speaker.subject || 'sujet libre'} · {clock}</p>}
        {over && (
          <>
            <p>La séance est terminée. Bravo à tous.</p>
            <button className="btn" onClick={keepSummary}>Garder le récapitulatif</button>
          </>
        )}
        {present.map((m) => (
          <div key={m.user_id} className="entry">
            <span><strong>{m.name}</strong> : {m.subject || 'pas encore de sujet'}{m.chapters && <><br /><span className="hint">{m.chapters}</span></>}</span>
            {host && m.user_id !== userId && (
              <button className="link" onClick={() => window.confirm(`Retirer ${m.name} ?`) && check(supabase.rpc('remove_member', { room: id, member: m.user_id }))}>Retirer</button>
            )}
          </div>
        ))}
        {!room.started_at && host && (
          <button className="btn" onClick={() => check(supabase.from('rooms').update({ started_at: new Date().toISOString() }).eq('id', id))}>
            Démarrer la séance
          </button>
        )}
        {!room.started_at && !host && <p className="hint">La séance démarre quand son créateur la lance.</p>}
      </section>

      {!over && (
        <form className="card glass" onSubmit={(e) => { e.preventDefault(); check(supabase.rpc('set_subject', { room: id, subject: subject.trim(), chapters: chapters.trim() })) }}>
          <h2 className="title">Mon sujet</h2>
          <input className="field" aria-label="Mon sujet" placeholder={me.subject || 'Ce que je veux travailler'} required maxLength={150}
            value={subject} onChange={(e) => setSubject(e.target.value)} />
          <input className="field" aria-label="Chapitres" placeholder={me.chapters || 'Chapitres concernés'} maxLength={300}
            value={chapters} onChange={(e) => setChapters(e.target.value)} />
          <button className="btn">Annoncer mon sujet</button>
        </form>
      )}

      {posts.map((p) => (
        <article key={p.id} className="card glass post">
          <p className="hint">{p.author}{p.topic && ` · ${p.topic}`}{p.chapter && ` · ${p.chapter}`}</p>
          {p.kind === 'lucille' ? <Formatted text={p.body} /> : <p className="article">{p.body}</p>}
          {p.share_code && p.user_id !== userId && <button className="btn" onClick={() => keep(p.share_code!)}>Copier chez moi</button>}
          {(host || p.user_id === userId) && !over && (
            <button className="link" onClick={() => check(supabase.from('room_posts').delete().eq('id', p.id))}>Retirer</button>
          )}
        </article>
      ))}

      {message && <p role="status" className="error">{message}</p>}
      {!over && (
        <form onSubmit={send} className="card glass">
          <input className="field" aria-label="Chapitre" placeholder="Chapitre (facultatif)" maxLength={100} value={chapter}
            onChange={(e) => setChapter(e.target.value)} />
          <textarea className="field area" aria-label="Contribution" placeholder="Explique, complète, ou pose une question" maxLength={3000}
            value={text} onChange={(e) => setText(e.target.value)} />
          <button className="btn">Envoyer au groupe</button>
          <button type="button" className="btn" disabled={busy} onClick={askLucille}>
            {busy ? 'Lucille réfléchit…' : 'Demander à Lucille (1 crédit)'}
          </button>
          <select className="field" aria-label="Partager un de mes éléments" value="" onFocus={() => myItems().then(setItems)}
            onChange={(e) => shareItem(e.target.value)}>
            <option value="">Partager une fiche, une note, un quiz…</option>
            {items.map((i) => <option key={i.key} value={i.key}>{i.title}</option>)}
          </select>
        </form>
      )}
    </div>
  )
}
