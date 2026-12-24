import { useState, type FormEvent } from 'react'

type Message = { role: 'user' | 'assistant'; content: string }

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')

  function send(event: FormEvent) {
    event.preventDefault()
    const content = text.trim()
    if (!content) return
    setMessages((previous) => [
      ...previous,
      { role: 'user', content },
      { role: 'assistant', content: "Réponse simulée : l'IA n'est pas encore branchée." },
    ])
    setText('')
  }

  return (
    <section className="card flex flex-1 flex-col gap-3">
      <div className="flex-1 space-y-2">
        {messages.length === 0 && (
          <p className="opacity-70">Posez une question de droit ou de science politique.</p>
        )}
        {messages.map((m, i) => (
          <p key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2 ${
            m.role === 'user' ? 'ml-auto bg-violet-600 text-white' : 'bg-slate-200 dark:bg-white/10'
          }`}>
            {m.content}
          </p>
        ))}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input className="field" aria-label="Votre question" value={text}
          onChange={(e) => setText(e.target.value)} />
        <button className="btn">Envoyer</button>
      </form>
    </section>
  )
}
