import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { splitArticles, type Article } from '../lib/articles'
import { supabase } from '../lib/supabase'
import { API_URL } from '../lib/api'
import Notes from '../Notes'

type LegalText = { id: string; title: string; source: string | null }

async function readFile(file: File): Promise<string> {
  if (file.name.toLowerCase().endsWith('.txt')) return file.text()
  const { data } = await supabase.auth.getSession()
  const form = new FormData()
  form.append('file', file)
  const response = await fetch(`${API_URL}/extract`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session?.access_token}` },
    body: form,
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error)
  return body.text
}

export default function Library({ userId }: { userId: string }) {
  const [texts, setTexts] = useState<LegalText[]>([])
  const [admin, setAdmin] = useState(false)
  const [title, setTitle] = useState('')
  const [source, setSource] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [articles, setArticles] = useState<Article[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const [content, setContent] = useState<Record<string, string[]>>({})

  async function read(id: string) {
    const { data, error } = await supabase.from('legal_articles').select('content').eq('text_id', id)
      .order('position').limit(1000)
    if (error) setMessage(error.message)
    else setContent((all) => ({ ...all, [id]: data.map((a) => a.content) }))
  }

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('legal_texts').select('id, title, source').order('created_at')
    if (error) setMessage(error.message)
    else setTexts(data)
  }, [])

  useEffect(() => {
    load()
    supabase.from('app_admins').select('user_id').eq('user_id', userId).maybeSingle()
      .then(({ data }) => setAdmin(Boolean(data)))
  }, [load, userId])

  async function analyse(event: FormEvent) {
    event.preventDefault()
    if (!file) return
    setBusy(true)
    setMessage('Lecture du fichier…')
    try {
      const found = splitArticles(await readFile(file))
      setArticles(found)
      setMessage(found.length ? '' : 'Aucun article trouvé. Le PDF est peut-être un scan (des images).')
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    setBusy(true)
    setMessage('Enregistrement…')
    const created = await supabase.from('legal_texts')
      .insert({ title: title.trim(), source: source.trim() || null })
      .select('id').single()
    if (created.error) {
      setBusy(false)
      return setMessage(created.error.message)
    }
    for (let i = 0; i < articles.length; i += 100) {
      const rows = articles.slice(i, i + 100).map((a, j) => ({ ...a, text_id: created.data.id, position: i + j }))
      const { error } = await supabase.from('legal_articles').insert(rows)
      if (error) {
        await supabase.from('legal_texts').delete().eq('id', created.data.id)
        setBusy(false)
        return setMessage(error.message)
      }
    }
    setArticles([])
    setTitle('')
    setSource('')
    setFile(null)
    setMessage('Texte ajouté.')
    setBusy(false)
    load()
  }

  async function remove(text: LegalText) {
    if (!window.confirm(`Supprimer « ${text.title} » ?`)) return
    const { error } = await supabase.from('legal_texts').delete().eq('id', text.id)
    if (error) setMessage(error.message)
    else load()
  }

  return (
    <div className="scroll">
      <section className="card glass">
        <h2 className="title">Textes de référence</h2>
        {texts.length === 0 && <p className="hint">Aucun texte pour le moment.</p>}
        {texts.map((t) => (
          <div key={t.id} className="rows">
            <details className="entry-text" onToggle={(e) => e.currentTarget.open && read(t.id)}>
              <summary>{t.title}</summary>
              {content[t.id] === undefined && <p className="hint">Chargement…</p>}
              {content[t.id]?.map((a, i) => <p key={i} className="article">{a}</p>)}
            </details>
            {admin && <button className="link" onClick={() => remove(t)}>Supprimer</button>}
          </div>
        ))}
      </section>
      <Notes />
      {admin && (
        <form onSubmit={analyse} className="card glass">
          <h2 className="title">Ajouter un texte</h2>
          <input className="field" aria-label="Titre" placeholder="Titre (ex. Code pénal du Cameroun)" required
            maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className="field" aria-label="Source" placeholder="Source (adresse du site)" maxLength={500}
            value={source} onChange={(e) => setSource(e.target.value)} />
          <input type="file" aria-label="Fichier" accept=".pdf,.txt" required key={texts.length}
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setArticles([]) }} />
          <button className="btn" disabled={busy}>Analyser le fichier</button>
          {articles.length > 0 && (
            <>
              <p className="hint">
                {articles.length} passages, du n° {articles[0].number} au n° {articles[articles.length - 1].number}.
                Vérifie le début :
              </p>
              <p className="preview">{articles[0].content.slice(0, 400)}</p>
              <button type="button" className="btn" disabled={busy || !title.trim()} onClick={save}>Enregistrer</button>
            </>
          )}
          {message && <p role="status" className="hint">{message}</p>}
        </form>
      )}
    </div>
  )
}
