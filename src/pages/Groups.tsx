import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { importShare } from '../lib/share'
import { supabase } from '../lib/supabase'
import Room from './Room'

type Summary = { id: string; title: string; minutes: number; capacity: number; started_at: string | null }

export default function Groups({ userId }: { userId: string }) {
  const [rooms, setRooms] = useState<Summary[]>([])
  const [open, setOpen] = useState<string | null>(null)
  const [name, setName] = useState(() => {
    try { return localStorage.getItem('pseudo') ?? '' } catch { return '' }
  })
  const [title, setTitle] = useState('')
  const [minutes, setMinutes] = useState(60)
  const [capacity, setCapacity] = useState(4)
  const [code, setCode] = useState('')
  const [shareCode, setShareCode] = useState('')
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('rooms').select('id, title, minutes, capacity, started_at')
      .order('created_at', { ascending: false }).limit(30)
    if (error) setMessage(error.message)
    else setRooms(data)
  }, [])

  useEffect(() => {
    if (!open) load()
  }, [open, load])

  async function enter(event: FormEvent, rpc: 'create_room' | 'join_room') {
    event.preventDefault()
    setMessage('')
    try { localStorage.setItem('pseudo', name.trim()) } catch { /* facultatif */ }
    const args = rpc === 'create_room'
      ? { title: title.trim(), minutes, capacity, name: name.trim() }
      : { room_code: code, name: name.trim() }
    const { data, error } = await supabase.rpc(rpc, args)
    if (error) setMessage(error.message)
    else setOpen(data as string)
  }

  async function receive(event: FormEvent) {
    event.preventDefault()
    try {
      setMessage(`« ${await importShare(shareCode)} » est copié chez toi.`)
      setShareCode('')
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  if (open) return <Room id={open} userId={userId} onLeave={() => setOpen(null)} />

  const pseudo = (
    <input className="field" aria-label="Ton prénom dans la séance" placeholder="Ton prénom" required maxLength={30}
      value={name} onChange={(e) => setName(e.target.value)} />
  )

  return (
    <div className="scroll">
      {message && <p role="status" className="card glass">{message}</p>}
      <form onSubmit={(e) => enter(e, 'join_room')} className="card glass">
        <h2 className="title">Rejoindre une séance</h2>
        {pseudo}
        <input className="field" aria-label="Code de la séance" placeholder="Code de la séance" required maxLength={12}
          value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn">Rejoindre</button>
      </form>
      <form onSubmit={(e) => enter(e, 'create_room')} className="card glass">
        <h2 className="title">Créer une séance</h2>
        {pseudo}
        <input className="field" aria-label="Nom de la séance" placeholder="Nom (ex. Partiels de pénal)" required maxLength={100}
          value={title} onChange={(e) => setTitle(e.target.value)} />
        <label className="label">Durée
          <select className="field" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {[30, 60, 90].map((n) => <option key={n} value={n}>{n} minutes</option>)}
          </select>
        </label>
        <label className="label">Places
          <select className="field" value={capacity} onChange={(e) => setCapacity(Number(e.target.value))}>
            {[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} personnes</option>)}
          </select>
        </label>
        <button className="btn">Créer</button>
      </form>
      {rooms.length > 0 && (
        <section className="card glass">
          <h2 className="title">Mes séances</h2>
          {rooms.map((r) => (
            <button key={r.id} className="chip glass" onClick={() => setOpen(r.id)}>{r.title} · {r.minutes} min</button>
          ))}
        </section>
      )}
      <form onSubmit={receive} className="card glass">
        <h2 className="title">Recevoir un partage</h2>
        <input className="field" aria-label="Code de partage" placeholder="Code reçu d’un camarade" required maxLength={12}
          value={shareCode} onChange={(e) => setShareCode(e.target.value)} />
        <button className="btn">Copier chez moi</button>
      </form>
    </div>
  )
}
