import { useState } from 'react'
import { createShare, type Kind } from './lib/share'

export default function ShareButton({ kind, title, payload, label = 'Partager' }: { kind: Kind; title: string; payload: unknown; label?: string }) {
  const [state, setState] = useState('')

  async function share() {
    setState('…')
    try {
      const code = await createShare(kind, title, payload)
      navigator.clipboard?.writeText(code).catch(() => {})
      setState(`Code : ${code}`)
    } catch (e) {
      setState((e as Error).message)
    }
  }

  return (
    <span>
      <button type="button" className="link" onClick={share}>{label}</button>
      {state && <strong role="status" className="code">{state}</strong>}
    </span>
  )
}
