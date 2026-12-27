import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import ShareButton from '../ShareButton'
import { API_URL } from '../lib/api'
import { supabase } from '../lib/supabase'

type Question = { question: string; choix: string[]; bonne: number; explication: string }
type Saved = { topic: string; questions: Question[] | null }
type Result = Saved & { score: number; total: number }

const plain = (text: string) => text.replace(/\*/g, '')

/** Mélange les choix pour que la bonne réponse ne soit pas toujours à la même place. */
function shuffle(q: Question): Question {
  const order = q.choix.map((_, i) => i).sort(() => Math.random() - 0.5)
  return { ...q, choix: order.map((i) => q.choix[i]), bonne: order.indexOf(q.bonne) }
}

export default function Quiz({ userId, top }: { userId: string; top?: ReactNode }) {
  const [topic, setTopic] = useState('')
  const [questions, setQuestions] = useState<Question[]>([])
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const [results, setResults] = useState<Result[]>([])
  const [received, setReceived] = useState<Saved[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('quiz_results').select('topic, score, total, questions')
      .order('created_at', { ascending: false }).limit(100)
    if (error) return setMessage(error.message)
    // Les quiz reçus d'un camarade, pas encore joués, se rejouent aussi.
    const received = await supabase.from('saved_quizzes').select('topic, questions').order('created_at', { ascending: false }).limit(50)
    setResults(data)
    setReceived(received.data ?? [])
  }, [])

  useEffect(() => {
    load()
  }, [load])

  function play(list: Question[]) {
    setQuestions(list.map(shuffle))
    setIndex(0)
    setScore(0)
    setPicked(null)
    setMessage('')
  }

  async function start(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const profile = await supabase.from('learner_profiles').select('level').eq('user_id', userId).maybeSingle()
      const { data } = await supabase.auth.getSession()
      const content = `Thème : ${topic.trim()}. Niveau : ${profile.data?.level || 'non précisé'}.`
      const response = await fetch(`${API_URL}/quiz`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'user', content }] }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error)
      if (body.refus) return setMessage(body.refus)
      play(body.questions)
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function answer(choice: number) {
    setPicked(choice)
    if (choice === questions[index].bonne) setScore((s) => s + 1)
  }

  async function next() {
    setPicked(null)
    setIndex(index + 1)
    if (index + 1 < questions.length) return
    const { error } = await supabase.from('quiz_results')
      .insert({ topic: topic.trim(), score, total: questions.length, questions })
    if (error) setMessage(error.message)
    else load()
  }

  // Diagnostic : moyenne par thème, les plus faibles d'abord.
  const themes = new Map<string, { label: string; score: number; total: number }>()
  for (const r of results) {
    const key = r.topic.toLowerCase()
    const t = themes.get(key) ?? { label: r.topic, score: 0, total: 0 }
    themes.set(key, { ...t, score: t.score + r.score, total: t.total + r.total })
  }
  const diagnostic = [...themes.values()]
    .map((t) => ({ label: t.label, percent: Math.round((100 * t.score) / t.total) }))
    .sort((a, b) => a.percent - b.percent)

  // Dernier quiz enregistré par thème, rejouable sans crédit.
  const saved = new Map<string, Saved>()
  for (const r of [...results, ...received]) if (r.questions && !saved.has(r.topic.toLowerCase())) saved.set(r.topic.toLowerCase(), r)

  const current = questions[index]
  const done = questions.length > 0 && !current

  return (
    <div className="scroll">
      {top}
      {current ? (
        <section className="card glass">
          <p className="hint">Question {index + 1} sur {questions.length}</p>
          <p className="question">{plain(current.question)}</p>
          {current.choix.map((choice, i) => (
            <button key={i} disabled={picked !== null}
              className={`chip glass ${picked !== null && i === current.bonne ? 'good' : ''} ${picked === i && i !== current.bonne ? 'bad' : ''}`}
              onClick={() => answer(i)}>
              {picked !== null && i === current.bonne ? '✓ ' : picked === i ? '✗ ' : ''}
              {plain(choice)}
            </button>
          ))}
          {picked !== null && (
            <>
              <p role="status" className="preview">{plain(current.explication)}</p>
              <button className="btn" onClick={next}>{index + 1 < questions.length ? 'Suivante' : 'Voir mon résultat'}</button>
            </>
          )}
        </section>
      ) : (
        <form onSubmit={start} className="card glass">
          <h2 className="title">{done ? `Ton score : ${score} sur ${questions.length}` : 'Teste-toi'}</h2>
          <input className="field" aria-label="Thème du quiz" placeholder="Thème (ex. la séparation des pouvoirs)"
            required maxLength={150} value={topic} onChange={(e) => setTopic(e.target.value)} />
          <button className="btn" disabled={busy || !topic.trim()}>{busy ? 'Je prépare…' : 'Lancer 5 questions'}</button>
          <p className="hint">Un quiz compte comme une question du jour. Réponses à vérifier avec ton cours.</p>
          {message && <p role="status" className="error">{message}</p>}
        </form>
      )}
      {!current && saved.size > 0 && (
        <section className="card glass">
          <h2 className="title">Refaire sans crédit</h2>
          {[...saved.values()].map((r) => (
            <div key={r.topic} className="rows">
              <button className="chip glass" onClick={() => { setTopic(r.topic); play(r.questions!) }}>
                {r.topic}
              </button>
              <ShareButton kind="quiz" title={r.topic} payload={{ questions: r.questions }} />
            </div>
          ))}
        </section>
      )}
      {!current && diagnostic.length > 0 && (
        <section className="card glass">
          <h2 className="title">Ton diagnostic</h2>
          {diagnostic.map((t) => (
            <button key={t.label} className="chip glass entry" onClick={() => setTopic(t.label)}>
              <span>{t.label}</span>
              <span className="hint">{t.percent} % · {t.percent < 60 ? 'à retravailler' : t.percent < 80 ? 'en progrès' : 'acquis'}</span>
            </button>
          ))}
        </section>
      )}
    </div>
  )
}
