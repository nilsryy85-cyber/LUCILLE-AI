import { useState, type FormEvent } from 'react'
import { supabase, url } from '../lib/supabase'

export default function Auth() {
  const [signUp, setSignUp] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [adult, setAdult] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) return
    if (signUp && !adult) {
      setMessage('LUCILLE est pour le moment réservée aux 18 ans et plus.')
      return
    }
    setBusy(true)
    setMessage('')
    const { data, error } = signUp
      ? await supabase.auth.signUp({ email, password, options: { data: { is_adult: true } } })
      : await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setMessage(`${error.message} (serveur : ${new URL(url).host})`)
    else if (signUp && !data.session) setMessage('Vérifiez votre boîte e-mail pour confirmer.')
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-8 w-full max-w-sm space-y-3">
      <h2 className="text-lg font-semibold">{signUp ? 'Créer un compte' : 'Connexion'}</h2>
      <input className="field" type="email" placeholder="E-mail" required value={email}
        onChange={(e) => setEmail(e.target.value)} />
      <input className="field" type="password" placeholder="Mot de passe" required minLength={8}
        value={password} onChange={(e) => setPassword(e.target.value)} />
      {signUp && (
        <label className="flex gap-2 text-sm">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
          Je certifie avoir 18 ans ou plus.
        </label>
      )}
      <button className="btn w-full" disabled={busy}>{signUp ? "S'inscrire" : 'Se connecter'}</button>
      {message && <p role="alert" className="text-sm">{message}</p>}
      <button type="button" className="text-sm underline" onClick={() => { setSignUp(!signUp); setMessage('') }}>
        {signUp ? "J'ai déjà un compte" : 'Créer un compte'}
      </button>
    </form>
  )
}
