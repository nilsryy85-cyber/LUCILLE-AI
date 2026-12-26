import { parse } from './lib/markdown'

// Les indices impairs sont les passages entre ** (gras). Aucun HTML n'est injecté.
const inline = (text: string) =>
  text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 ? <strong key={i}>{part}</strong> : part.replace(/\*(\S[^*]*?)\*/g, '$1'),
  )

export default function Formatted({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      {parse(text).map((block, i) => {
        if (block.type === 'table')
          return (
            <div key={i} className="overflow-x-auto">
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
        if (block.type === 'heading') return <p key={i} className="font-semibold">{inline(block.text)}</p>
        if (block.type === 'item') return <p key={i} className="pl-4 -indent-3">• {inline(block.text)}</p>
        return <p key={i}>{inline(block.text)}</p>
      })}
    </div>
  )
}
