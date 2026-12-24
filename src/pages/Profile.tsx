import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

const EMPTY = { level: '', country: '', subjects: 'Droit constitutionnel, Science politique', goals: '' }
type Field = keyof typeof EMPTY

const LABELS: Record<Field, string> = {
  level: "Niveau d'études",
  country: 'Pays',
  subjects: 'Matières',
  goals: 'Objectifs',
}

export default function Profile({ userId }: { userId: string }) {
  const [form, setForm] = useState(EMPTY)
  const [ready, setReady] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    supabase!
      .from('learner_profiles')
      .select('level, country, subjects, goals')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        // En cas d'erreur, on n'active pas l'enregistrement pour ne pas écraser le profil.
        if (error) return setMessage(error.message)
        if (data) setForm(data)
        setReady(true)
      })
  }, [userId])

  async function save(event: FormEvent) {
    event.preventDefault()
    const { error } = await supabase!
      .from('learner_profiles')
      .upsert({ user_id: userId, ...form, updated_at: new Date().toISOString() })
    setMessage(error ? error.message : 'Profil enregistré.')
  }

  return (
    <form onSubmit={save} className="card space-y-3">
      <h2 className="text-lg font-semibold">Mon profil</h2>
      {(Object.keys(LABELS) as Field[]).map((name) => (
        <label key={name} className="block text-sm">
          {LABELS[name]}
          <input className="field mt-1" value={form[name]}
            onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
        </label>
      ))}
      <button className="btn" disabled={!ready}>Enregistrer</button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </form>
  )
}
