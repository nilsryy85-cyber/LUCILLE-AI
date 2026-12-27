import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import {
  BookIcon, CalendarIcon, CapIcon, CardsIcon, ChartIcon, GroupIcon, ChatIcon, CloseIcon, HistoryIcon, LogoutIcon, MenuIcon, PlusIcon, SettingsIcon, ThemeIcon, UserIcon,
} from './Icons'

export type Page = 'chat' | 'apprentissages' | 'programme' | 'revisions' | 'progression' | 'groupes' | 'textes' | 'profil' | 'moteur'

const PAGES = [
  { id: 'chat', label: 'Conversation', Icon: ChatIcon },
  { id: 'apprentissages', label: 'Mes apprentissages', Icon: CapIcon },
  { id: 'programme', label: 'Mon programme', Icon: CalendarIcon },
  { id: 'revisions', label: 'Mes révisions', Icon: CardsIcon },
  { id: 'groupes', label: 'Réviser à plusieurs', Icon: GroupIcon },
  { id: 'progression', label: 'Ma progression', Icon: ChartIcon },
  { id: 'textes', label: 'Ma bibliothèque', Icon: BookIcon },
  { id: 'profil', label: 'Mon profil', Icon: UserIcon },
] as const

type Conversation = { id: string; title: string | null }
type Section = 'history' | 'settings'

type Props = {
  thinking: boolean
  page: Page
  onPage: (page: Page) => void
  dark: boolean
  onToggleTheme: () => void
  conversationId: string | null | undefined
  /** null ouvre une nouvelle conversation */
  onOpenConversation: (id: string | null) => void
}

export default function Header({ thinking, page, onPage, dark, onToggleTheme, conversationId, onOpenConversation }: Props) {
  const [open, setOpen] = useState<'menu' | 'nav' | null>(null)
  const [section, setSection] = useState<Section | null>(null)
  const [history, setHistory] = useState<Conversation[] | null>(null)
  const [error, setError] = useState('')
  const Current = PAGES.find((p) => p.id === page)?.Icon ?? SettingsIcon
  const [admin, setAdmin] = useState(false)

  useEffect(() => {
    supabase.rpc('is_admin').then(({ data }) => setAdmin(data === true))
  }, [])

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null)
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  useEffect(() => {
    if (open !== 'menu' || section !== 'history') return
    supabase
      .from('conversations')
      .select('id, title')
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        setError(error?.message ?? '')
        setHistory(data ?? [])
      })
  }, [open, section])

  function openConversation(id: string | null) {
    onOpenConversation(id)
    setOpen(null)
  }

  const heading = (id: Section, label: string, Icon: () => JSX.Element) => (
    <button className="row" aria-expanded={section === id} onClick={() => setSection(section === id ? null : id)}>
      <Icon />
      {label}
    </button>
  )

  return (
    <>
      {open && <button className="backdrop" aria-label="Fermer le menu" onClick={() => setOpen(null)} />}
      <header className="topbar">
        <div className="anchor">
          <button className="bubble glass" aria-label="Menu" aria-expanded={open === 'menu'}
            onClick={() => setOpen(open === 'menu' ? null : 'menu')}>
            {open === 'menu' ? <CloseIcon /> : <MenuIcon />}
          </button>
          <div className={`island glass ${open === 'menu' ? 'open' : ''}`}>
            <div className="island-inner">
              {heading('history', 'Historique', HistoryIcon)}
              {section === 'history' && (
                <div className="sub">
                  <button className="row" onClick={() => openConversation(null)}>
                    <PlusIcon />
                    Nouvelle conversation
                  </button>
                  {history === null && <p>Chargement…</p>}
                  {history?.length === 0 && <p>{error || 'Aucune discussion pour le moment.'}</p>}
                  {history?.map((c) => (
                    <button key={c.id} className={`row ${c.id === conversationId ? 'active' : ''}`}
                      onClick={() => openConversation(c.id)}>
                      <span className="ellipsis">{c.title || 'Sans titre'}</span>
                    </button>
                  ))}
                </div>
              )}
              <button className="row" onClick={() => { onPage('textes'); setOpen(null) }}>
                <BookIcon />
                Cours ajoutés
              </button>
              {heading('settings', 'Paramètres', SettingsIcon)}
              {section === 'settings' && (
                <div className="sub">
                  <button className="row" onClick={onToggleTheme}>
                    <ThemeIcon />
                    {dark ? 'Passer au thème clair' : 'Passer au thème sombre'}
                  </button>
                  {admin && (
                    <button className="row" onClick={() => { onPage('moteur'); setOpen(null) }}>
                      <SettingsIcon />
                      Moteur IA
                    </button>
                  )}
                </div>
              )}
              <button className="row" onClick={() => supabase.auth.signOut()}>
                <LogoutIcon />
                Déconnexion
              </button>
            </div>
          </div>
        </div>

        <h1 className={`brand ${thinking ? 'thinking' : ''}`}>Lucille</h1>

        <div className="anchor">
          <button className="bubble glass" aria-label="Navigation" aria-expanded={open === 'nav'}
            onClick={() => setOpen(open === 'nav' ? null : 'nav')}>
            <Current />
          </button>
          <nav className={`rail glass ${open === 'nav' ? 'open' : ''}`}>
            {PAGES.map(({ id, label, Icon }) => (
              <button key={id} className={page === id ? 'active' : ''} aria-label={label} title={label}
                onClick={() => {
                  onPage(id)
                  setOpen(null)
                }}>
                <Icon />
              </button>
            ))}
          </nav>
        </div>
      </header>
    </>
  )
}
