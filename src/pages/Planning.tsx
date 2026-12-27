import { useState, type FormEvent } from 'react'
import ShareButton from '../ShareButton'
import { addDays, buildPlan, frDay, today } from '../lib/plan'
import { supabase } from '../lib/supabase'
import { useRows } from '../lib/useRows'

type Session = {
  id: number; kind: 'seance' | 'echeance'; subject: string; activity: string; day: string; minutes: number; done: boolean
}

export default function Planning() {
  const { rows, loading, error, add, update, remove } = useRows<Session>('sessions', 'day')
  const [exam, setExam] = useState('')
  const [day, setDay] = useState('')
  const [subjects, setSubjects] = useState('')
  const [minutes, setMinutes] = useState(45)
  const [busy, setBusy] = useState(false)

  const now = today()
  const exams = rows.filter((r) => r.kind === 'echeance' && r.day >= now)
  const late = rows.filter((r) => r.kind === 'seance' && !r.done && r.day < now)
  const coming = rows.filter((r) => r.kind === 'seance' && r.day >= now).slice(0, 14)

  async function create(event: FormEvent) {
    event.preventDefault()
    const list = subjects.split(',').map((s) => s.trim()).filter(Boolean)
    if (!list.length) return
    setBusy(true)
    // Les thèmes ratés aux quiz reviennent plus souvent.
    const { data } = await supabase.from('quiz_results').select('topic, score, total')
    const weak = (data ?? []).filter((r) => r.score / r.total < 0.6).map((r) => r.topic as string)
    const ok = await add([
      { kind: 'echeance', subject: exam.trim(), activity: '', day, minutes: 0 },
      ...buildPlan(list, weak, day, minutes),
    ])
    setBusy(false)
    if (ok) {
      setExam('')
      setDay('')
      setSubjects('')
    }
  }

  async function postpone() {
    setBusy(true)
    for (const [i, s] of late.entries()) await update(s.id, { day: addDays(now, i) })
    setBusy(false)
  }

  return (
    <div className="scroll">
      {late.length > 0 && (
        <section className="card glass">
          <p>{late.length} séance(s) en retard. Pas de drame : on les redistribue.</p>
          <button className="btn" disabled={busy} onClick={postpone}>Reporter à partir d’aujourd’hui</button>
        </section>
      )}
      <section className="card glass">
        <h2 className="title">Mon programme</h2>
        {rows.length > 0 && (
          <ShareButton kind="plan" title="Planning de révision" label="Partager mon planning"
            payload={{ sessions: rows.slice(0, 100).map(({ kind, subject, activity, day, minutes }) => ({ kind, subject, activity, day, minutes })) }} />
        )}
        {exams.map((e) => (
          <div key={e.id} className="entry">
            <span>{e.subject} · {frDay(e.day)}</span>
            <button className="link" onClick={() => window.confirm('Retirer cette échéance ?') && remove(e.id)}>Retirer</button>
          </div>
        ))}
        {!loading && coming.length === 0 && <p className="hint">Aucune séance prévue. Crée ton planning ci-dessous.</p>}
        {coming.map((s) => (
          <div key={s.id} className="entry">
            <label className="check">
              <input type="checkbox" checked={s.done} onChange={() => update(s.id, { done: !s.done })} />
              <span><strong>{frDay(s.day)}</strong> · {s.subject} · {s.minutes} min<br /><span className="hint">{s.activity}</span></span>
            </label>
            <button className="link" aria-label="Retirer la séance" onClick={() => remove(s.id)}>✕</button>
          </div>
        ))}
      </section>
      <form onSubmit={create} className="card glass">
        <h2 className="title">Nouveau planning</h2>
        <input className="field" aria-label="Échéance" placeholder="Échéance (ex. Partiels)" required maxLength={200}
          value={exam} onChange={(e) => setExam(e.target.value)} />
        <label className="label">Date
          <input className="field" type="date" required min={addDays(now, 1)} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <input className="field" aria-label="Matières" placeholder="Matières, séparées par des virgules" required maxLength={500}
          value={subjects} onChange={(e) => setSubjects(e.target.value)} />
        <label className="label">Minutes par jour
          <input className="field" type="number" min={10} max={600} required value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))} />
        </label>
        <button className="btn" disabled={busy}>Créer le planning</button>
        {error && <p role="alert" className="error">{error}</p>}
      </form>
    </div>
  )
}
