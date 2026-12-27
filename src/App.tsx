import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Auth from './pages/Auth'
import Profile from './pages/Profile'
import Chat from './pages/Chat'
import Library from './pages/Library'
import Groups from './pages/Groups'
import Learning from './pages/Learning'
import Planning from './pages/Planning'
import Progress from './pages/Progress'
import Engine from './pages/Engine'
import Revisions from './pages/Revisions'
import Header, { type Page } from './Header'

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
  const [loading, setLoading] = useState(true)

  // undefined : reprendre la dernière discussion ; null : nouvelle discussion.
  const [conversationId, setConversationId] = useState<string | null | undefined>(undefined)
  const [chatKey, setChatKey] = useState(0)
  const [thinking, setThinking] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light')
    } catch {
      /* stockage indisponible */
    }
  }, [dark])

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) {
        setConversationId(undefined)
        setPage('chat')
      }
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  function openConversation(id: string | null) {
    setConversationId(id)
    setChatKey((k) => k + 1)
    setPage('chat')
  }

  if (loading) return <p className="hint" style={{ padding: '1rem' }}>Chargement…</p>
  if (!session) return <Auth />

  return (
    <div className="shell">
      <Header thinking={thinking} page={page} onPage={setPage} dark={dark} onToggleTheme={() => setDark(!dark)}
        conversationId={conversationId} onOpenConversation={openConversation} />
      <main className="content">
        {page === 'profil' ? (
          <Profile key={session.user.id} userId={session.user.id} />
        ) : page === 'apprentissages' ? (
          <Learning />
        ) : page === 'programme' ? (
          <Planning />
        ) : page === 'groupes' ? (
          <Groups userId={session.user.id} />
        ) : page === 'moteur' ? (
          <Engine />
        ) : page === 'progression' ? (
          <Progress />
        ) : page === 'revisions' ? (
          <Revisions userId={session.user.id} />
        ) : page === 'textes' ? (
          <Library userId={session.user.id} />
        ) : (
          <Chat key={`${session.user.id}-${chatKey}`} initialId={conversationId} onConversation={setConversationId}
            onThinking={setThinking} onPage={setPage} />
        )}
      </main>
    </div>
  )
}
