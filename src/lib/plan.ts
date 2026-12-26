// Règles de planification et de répétition espacée : calculs fixes, sans IA.
export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n)
  return iso(d)
}

export const today = () => iso(new Date())

export const frDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })

const ACTIVITIES = [
  'Relire le cours et le résumer en dix lignes',
  'Restituer de mémoire, puis comparer avec le cours',
  'Traiter un exercice ou un cas pratique',
  'Faire un quiz et noter les erreurs',
]

/** Une séance par jour jusqu'à la veille de l'échéance ; les matières faibles reviennent deux fois plus. */
export function buildPlan(subjects: string[], weak: string[], examDay: string, minutes: number, from = today()) {
  const isWeak = (s: string) => weak.some((w) => w.toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(w.toLowerCase()))
  const rotation = [...subjects, ...subjects.filter(isWeak)]
  const days: string[] = []
  for (let d = from; d < examDay && days.length < 60; d = addDays(d, 1)) days.push(d)
  const seen = new Map<string, number>()
  return days.map((day, i) => {
    const subject = rotation[i % rotation.length]
    const n = seen.get(subject) ?? 0
    seen.set(subject, n + 1)
    const activity = i === days.length - 1 && i > 0 ? 'Examen blanc et points fragiles' : ACTIVITIES[n % ACTIVITIES.length]
    return { kind: 'seance' as const, subject, activity, day, minutes }
  })
}

/** Jours avant de revoir une carte, selon sa boîte (0 à 5). */
export const INTERVALS = [0, 1, 3, 7, 14, 30]

export function review(box: number, knew: boolean, day = today()) {
  const next = knew ? Math.min(box + 1, 5) : 0
  return { box: next, due: addDays(day, knew ? INTERVALS[next] : 0) }
}
