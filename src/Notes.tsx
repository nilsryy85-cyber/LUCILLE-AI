import { useState, type FormEvent } from 'react'
import Formatted from './Formatted'
import ShareButton from './ShareButton'
import { printPdf } from './lib/pdf'
import { useRows } from './lib/useRows'

type Note = { id: number; title: string; body: string }

export default function Notes() {
  const { rows, error, add, remove } = useRows<Note>('notes', 'created_at', false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (await add({ title: title.trim(), body })) {
      setTitle('')
      setBody('')
    }
  }

  return (
    <form onSubmit={submit} className="card glass">
      <h2 className="title">Mes notes et cours</h2>
      {rows.map((n) => (
        <div key={n.id} className="rows">
          <details>
            <summary>{n.title}</summary>
            <div className="article" style={{ whiteSpace: 'normal' }}><Formatted text={n.body} /></div>
            <button type="button" className="link" onClick={() => printPdf(n.body, n.title)}>PDF</button>
          </details>
          <ShareButton kind="note" title={n.title} payload={{ body: n.body }} />
          <button type="button" className="link" onClick={() => window.confirm('Supprimer cette note ?') && remove(n.id)}>Retirer</button>
        </div>
      ))}
      <input className="field" aria-label="Titre de la note" placeholder="Titre" required maxLength={200} value={title}
        onChange={(e) => setTitle(e.target.value)} />
      <textarea className="field area" aria-label="Contenu" placeholder="Écris ou colle ton cours" maxLength={20000} value={body}
        onChange={(e) => setBody(e.target.value)} />
      <button className="btn">Enregistrer la note</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}
