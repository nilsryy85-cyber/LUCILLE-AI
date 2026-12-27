// Découpe le texte de l'IA en blocs simples : titres, listes, tableaux, paragraphes.
export type Block =
  | { type: 'text' | 'item'; text: string }
  | { type: 'heading'; text: string; level: number }
  | { type: 'table'; rows: string[][] }

const clean = (s: string) => s.replace(/<br\s*\/?>/gi, ' ').replace(/`/g, '').trim()

export function parse(source: string): Block[] {
  const blocks: Block[] = []
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (!line || /^(-{3,}|\*{3,}|```\w*)$/.test(line)) continue
    if (line.startsWith('|')) {
      const cells = line.replace(/^\||\|$/g, '').split('|').map(clean)
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue
      const last = blocks[blocks.length - 1]
      if (last?.type === 'table') last.rows.push(cells)
      else blocks.push({ type: 'table', rows: [cells] })
      continue
    }
    const heading = line.match(/^(#{1,6})\s+(.*)/)
    const item = line.match(/^[-*•]\s+(.*)/)
    if (heading) blocks.push({ type: 'heading', level: heading[1].length, text: clean(heading[2]) })
    else if (item) blocks.push({ type: 'item', text: clean(item[1]) })
    else blocks.push({ type: 'text', text: clean(line.replace(/^>\s*/, '')) })
  }
  return blocks
}
