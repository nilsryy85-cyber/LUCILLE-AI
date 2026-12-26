export type Article = { number: string; content: string }

// Début d'article : « ARTICLE PREMIER.- », « Article 12 bis : », « Art. 5. » ou « Article 3 » seul sur sa ligne.
const START = /^[ \t]*(?:ARTICLE|Article|ART\.|Art\.)[ \t]*(PREMIER|Premier|premier|1er|1ER|\d+(?:-\d+)*)(?:[ \t]*(bis|ter|quater|BIS|TER|QUATER))?[ \t]*(?=[.:\-–—(]|$)/gm

const clean = (raw: string) => {
  const body = raw.split(/^## Contents\s*$/m).pop()!
  return body
    .replace(/\r/g, '')
    .replace(/^#{1,6}\s*Page \d+\s*$/gm, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/^[ \t]*\d{1,3}[ \t]*$/gm, '') // numéros de page isolés
    .replace(/\n{3,}/g, '\n\n')
}

/** Découpe un texte de loi en articles, sans en modifier la rédaction. */
export function splitArticles(raw: string, max = 6000): Article[] {
  const text = clean(raw)
  const starts = [...text.matchAll(START)]
  return starts.flatMap((match, i) => {
    const content = text.slice(match.index, starts[i + 1]?.index).trim()
    const base = /^(premier|1er)$/i.test(match[1]) ? '1' : match[1]
    const number = match[2] ? `${base} ${match[2].toLowerCase()}` : base
    // Un article très long est gardé en plusieurs morceaux portant le même numéro.
    const parts: Article[] = []
    for (let at = 0; at < content.length; at += max) parts.push({ number, content: content.slice(at, at + max) })
    return parts
  })
}
