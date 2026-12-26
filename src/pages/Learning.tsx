import { useState, type FormEvent } from 'react'
import { useRows } from '../lib/useRows'

type Chapter = { id: number; subject: string; title: string; mastery: number }

const LEVELS = ['Découvert', 'Compris', 'Maîtrisé avec aide', 'Maîtrisé seul']

export default function Learning() {
  const { rows, loading, error, add, update, remove } = useRows<Chapter>('chapters', 'created_at')
  const [subject, setSubject] = useState('')
  const [title, setTitle] = useState('')
  const subjects = [...new Set(rows.map((r) => r.subject))]

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await add({ subject: subject.trim(), title: title.trim() })) setTitle('')
  }

  return (
    <div className="scroll">
      <form onSubmit={submit} className="card glass">
        <h2 className="title">Mes apprentissages</h2>
        <input className="field" aria-label="Discipline" placeholder="Discipline (ex. Droit civil)" required maxLength={100}
          list="subjects" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <datalist id="subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
        <input className="field" aria-label="Chapitre" placeholder="Chapitre ou objectif" required maxLength={200}
          value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="btn">Ajouter</button>
        {error && <p role="alert" className="error">{error}</p>}
      </form>
      {!loading && rows.length === 0 && <p className="hint">Ajoute ton premier chapitre.</p>}
      {subjects.map((s) => (
        <section key={s} className="card glass">
          <h2 className="title">{s}</h2>
          {rows.filter((r) => r.subject === s).map((r) => (
            <div key={r.id} className="rows">
              <div className="entry">
                <span>{r.title}</span>
                <button className="link" onClick={() => window.confirm('Supprimer ce chapitre ?') && remove(r.id)}>Retirer</button>
              </div>
              <button className="chip glass" onClick={() => update(r.id, { mastery: (r.mastery + 1) % 4 })}>
                {'●'.repeat(r.mastery + 1)}{'○'.repeat(3 - r.mastery)} {LEVELS[r.mastery]}
              </button>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
