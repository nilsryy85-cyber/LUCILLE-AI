import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Auth from './pages/Auth'
import Profile from './pages/Profile'
import Chat from './pages/Chat'

type Page = 'chat' | 'profil'

function readTheme() {
  try {
    return localStorage.getItem('theme') !== 'light'
  } catch {
    return true
  }
}

export default function App() {
  const [dark, setDark] = useState(readTheme)
  const [page, setPage] = useState<Page>('chat')
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch {
      /* stockage indisponible */
    }
  }, [dark])

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const tab = (id: Page, label: string) => (
    <button
      onClick={() => setPage(id)}
      className={page === id ? 'font-semibold text-violet-600 dark:text-cyan-400' : 'opacity-70'}
    >
      {label}
    </button>
  )

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="bg-gradient-to-r from-violet-500 to-cyan-400 bg-clip-text text-2xl font-bold text-transparent">
          LUCILLE
        </h1>
        <nav className="flex items-center gap-4 text-sm">
          {session && tab('chat', 'Conversation')}
          {session && tab('profil', 'Profil')}
          <button onClick={() => setDark(!dark)}>{dark ? 'Clair' : 'Sombre'}</button>
          {session && <button onClick={() => supabase?.auth.signOut()}>Quitter</button>}
        </nav>
      </header>

      {!supabase ? (
        <p className="card">
          Supabase n'est pas configuré : copiez <code>.env.example</code> en <code>.env</code> et
          renseignez les deux valeurs.
        </p>
      ) : loading ? (
        <p>Chargement…</p>
      ) : !session ? (
        <Auth />
      ) : page === 'profil' ? (
        <Profile key={session.user.id} userId={session.user.id} />
      ) : (
        <Chat key={session.user.id} />
      )}
    </div>
  )
}
