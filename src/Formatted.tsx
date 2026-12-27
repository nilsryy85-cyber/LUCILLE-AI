import { parse } from './lib/markdown'

// Les indices impairs sont les passages entre ** (gras). Aucun HTML n'est injecté.
const inline = (text: string) =>
  text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    // Tout astérisque restant (italique, gras mal fermé) est retiré.
    i % 2 ? <strong key={i}>{part.replace(/\*/g, '')}</strong> : part.replace(/\*/g, ''),
  )

export default function Formatted({ text, reveal }: { text: string; reveal?: boolean }) {
  return (
    <div className={`space-y-2 ${reveal ? 'reveal' : ''}`}>
      {parse(text).map((block, i) => {
        // Les blocs s'ouvrent l'un après l'autre.
        const style = reveal ? { animationDelay: `${Math.min(i * 90, 1500)}ms` } : undefined
        if (block.type === 'table')
          return (
            <div key={i} style={style} className="overflow-x-auto">
              <table className="border-collapse text-sm">
                <tbody>
                  {block.rows.map((row, r) => (
                    <tr key={r} className={r === 0 ? 'font-semibold' : ''}>
                      {row.map((cell, c) => (
                        <td key={c} className="min-w-[8rem] border border-slate-400/40 p-2 align-top">
                          {inline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        if (block.type === 'heading') return <p key={i} style={style} className={block.level === 1 ? 'font-semibold text-lg' : 'font-semibold'}>{inline(block.text)}</p>
        if (block.type === 'item') return <p key={i} style={style} className="pl-4 -indent-3">• {inline(block.text)}</p>
        return <p key={i} style={style}>{inline(block.text)}</p>
      })}
    </div>
  )
}
