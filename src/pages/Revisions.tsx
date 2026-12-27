import { useState, type FormEvent } from 'react'
import { review, today } from '../lib/plan'
import { useRows } from '../lib/useRows'
import ShareButton from '../ShareButton'
import Quiz from './Quiz'

type Card = { id: number; subject: string; front: string; back: string; box: number; due: string }

export default function Revisions({ userId }: { userId: string }) {
  const [tab, setTab] = useState<'cartes' | 'quiz'>('cartes')
  const { rows, loading, error, add, update, remove } = useRows<Card>('flashcards', 'due')
  const [shown, setShown] = useState(false)
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [busy, setBusy] = useState(false)
  const due = rows.filter((c) => c.due <= today())
  // Une carte ratée reste due aujourd'hui : elle passe après les autres.
  const card = [...due].sort((a, b) => b.box - a.box)[0]

  const tabs = (
    <div className="tabs">
      {(['cartes', 'quiz'] as const).map((id) => (
        <button key={id} className={`chip glass ${tab === id ? 'selected' : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>
          {id === 'cartes' ? 'Flashcards' : 'Quiz et examens blancs'}
        </button>
      ))}
    </div>
  )

  if (tab === 'quiz') return <Quiz userId={userId} top={tabs} />

  async function answer(knew: boolean) {
    setBusy(true)
    await update(card.id, review(card.box, knew))
    setShown(false)
    setBusy(false)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await add({ front: front.trim(), back: back.trim(), due: today() })) {
      setFront('')
      setBack('')
    }
  }

  return (
    <div className="scroll">
      {tabs}
      <section className="card glass">
        <h2 className="title">Mes révisions</h2>
        {card ? (
          <>
            <p className="hint">{due.length} carte(s) à revoir</p>
            <p className="question">{card.front}</p>
            {shown ? (
              <>
                <p className="preview">{card.back}</p>
                <button className="btn" disabled={busy} onClick={() => answer(true)}>Je savais</button>
                <button className="btn" disabled={busy} onClick={() => answer(false)}>À revoir</button>
              </>
            ) : (
              <button className="btn" onClick={() => setShown(true)}>Voir la réponse</button>
            )}
          </>
        ) : (
          !loading && <p className="hint">{rows.length ? 'Tout est revu pour aujourd’hui.' : 'Crée ta première carte ci-dessous.'}</p>
        )}
      </section>
      <form onSubmit={submit} className="card glass">
        <h2 className="title">Nouvelle carte</h2>
        <input className="field" aria-label="Question" placeholder="Question" required maxLength={500} value={front}
          onChange={(e) => setFront(e.target.value)} />
        <textarea className="field area" aria-label="Réponse" placeholder="Réponse" required maxLength={2000} value={back}
          onChange={(e) => setBack(e.target.value)} />
        <button className="btn">Ajouter la carte</button>
        {error && <p role="alert" className="error">{error}</p>}
      </form>
      {rows.length > 0 && (
        <section className="card glass">
          <h2 className="title">Toutes mes cartes</h2>
          <ShareButton kind="cards" title="Fiches partagées" label="Partager tout le paquet"
            payload={{ cards: rows.map(({ front, back, subject }) => ({ front, back, subject })) }} />
          {rows.map((c) => (
            <div key={c.id} className="entry">
              <span>{c.front}</span>
              <button className="link" onClick={() => window.confirm('Supprimer cette carte ?') && remove(c.id)}>Retirer</button>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
