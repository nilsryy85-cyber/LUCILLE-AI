import { useEffect, useState } from 'react'
import { addDays, today } from '../lib/plan'
import { supabase } from '../lib/supabase'

type Stats = { label: string; done: number; total: number }[]

export default function Progress() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [weak, setWeak] = useState<string[]>([])
  const [days, setDays] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      const [quiz, sessions, cards, chapters] = await Promise.all([
        supabase.from('quiz_results').select('topic, score, total, created_at'),
        supabase.from('sessions').select('day, done').eq('kind', 'seance'),
        supabase.from('flashcards').select('box'),
        supabase.from('chapters').select('mastery'),
      ])
      const failed = [quiz, sessions, cards, chapters].find((r) => r.error)
      if (failed?.error) return setError(failed.error.message)
      const q = quiz.data ?? []
      const past = (sessions.data ?? []).filter((s) => s.day <= today())
      const c = cards.data ?? []
      const ch = chapters.data ?? []
      setStats([
        { label: 'Bonnes réponses aux quiz', done: q.reduce((n, r) => n + r.score, 0), total: q.reduce((n, r) => n + r.total, 0) },
        { label: 'Séances faites', done: past.filter((s) => s.done).length, total: past.length },
        { label: 'Cartes bien ancrées', done: c.filter((x) => x.box >= 3).length, total: c.length },
        { label: 'Chapitres maîtrisés seul', done: ch.filter((x) => x.mastery === 3).length, total: ch.length },
      ])
      const themes = new Map<string, [number, number]>()
      for (const r of q) {
        const [s, t] = themes.get(r.topic) ?? [0, 0]
        themes.set(r.topic, [s + r.score, t + r.total])
      }
      setWeak([...themes].filter(([, [s, t]]) => s / t < 0.6).map(([topic]) => topic))
      const since = addDays(today(), -6)
      const active = new Set([
        ...q.map((r) => String(r.created_at).slice(0, 10)),
        ...past.filter((s) => s.done).map((s) => s.day as string),
      ].filter((d) => d >= since))
      setDays(active.size)
    }
    load()
  }, [])

  return (
    <div className="scroll">
      <section className="card glass">
        <h2 className="title">Ma progression</h2>
        {!stats && !error && <p className="hint">Chargement…</p>}
        {error && <p role="alert" className="error">{error}</p>}
        {stats?.map((s) => (
          <div key={s.label} className="rows">
            <div className="entry"><span>{s.label}</span><span className="hint">{s.total ? `${s.done} sur ${s.total}` : 'rien encore'}</span></div>
            <progress className="bar" value={s.done} max={s.total || 1} aria-label={s.label} />
          </div>
        ))}
        {stats && <p className="hint">Régularité : {days} jour(s) de travail sur les 7 derniers.</p>}
      </section>
      {weak.length > 0 && (
        <section className="card glass">
          <h2 className="title">À retravailler</h2>
          {weak.map((t) => <p key={t}>{t}</p>)}
        </section>
      )}
    </div>
  )
}
