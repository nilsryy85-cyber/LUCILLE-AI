// PDF sans bibliothèque : on met le document en page, puis le téléphone l'imprime ou l'enregistre en PDF.
import { parse } from './markdown'

/** Écrit le texte avec ses passages en gras. Aucun HTML n'est injecté. */
function write<T extends HTMLElement>(node: T, text: string) {
  text.split(/\*\*(.+?)\*\*/g).forEach((part, i) => {
    const clean = part.replace(/\*/g, '')
    if (i % 2) node.appendChild(document.createElement('strong')).textContent = clean
    else node.appendChild(document.createTextNode(clean))
  })
  return node
}

export function documentTitle(text: string, fallback = 'Document Lucille') {
  const heading = parse(text).find((b) => b.type === 'heading' && b.level === 1)
  return (heading?.type === 'heading' ? heading.text.replace(/\*/g, '') : fallback).slice(0, 80)
}

export function printPdf(text: string, title = documentTitle(text)) {
  document.getElementById('print')?.remove()
  const page = document.createElement('article')
  page.id = 'print'
  // Les fiches ont leur mise en page colorée ; les devoirs restent conventionnels.
  page.className = /^\s*#*\s*fiche/i.test(text) ? 'fiche' : 'devoir'
  const blocks = parse(text)
  if (!(blocks[0]?.type === 'heading' && blocks[0].level === 1)) write(page.appendChild(document.createElement('h1')), title)
  let list: HTMLElement | null = null
  for (const block of blocks) {
    if (block.type === 'item') {
      list ??= page.appendChild(document.createElement('ul'))
      write(list.appendChild(document.createElement('li')), block.text)
      continue
    }
    list = null
    if (block.type === 'table') {
      const table = page.appendChild(document.createElement('table'))
      block.rows.forEach((row, r) => {
        const tr = table.appendChild(document.createElement('tr'))
        row.forEach((cell) => write(tr.appendChild(document.createElement(r ? 'td' : 'th')), cell))
      })
    } else {
      const tag = block.type === 'heading' ? `h${Math.min(block.level, 3)}` : 'p'
      write(page.appendChild(document.createElement(tag)), block.text)
    }
  }
  document.body.appendChild(page)
  // Le nom du fichier PDF reprend le titre de la page.
  const previous = document.title
  document.title = title
  // Pas de nettoyage sur « afterprint » : l'iPhone le déclenche avant d'avoir fini l'aperçu (PDF blanc).
  // La page reste cachée à l'écran ; le titre revient au prochain toucher.
  window.addEventListener('pointerdown', () => { document.title = previous }, { once: true })
  window.print()
}
