/** Répartit la durée entre les participants : à qui le tour, et combien de secondes il lui reste. */
export function turn(startedAt: string, minutes: number, people: number, now = Date.now()) {
  const total = minutes * 60
  const elapsed = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000))
  if (people < 1 || elapsed >= total) return { over: true, index: 0, left: 0 }
  const slice = total / people
  const index = Math.min(people - 1, Math.floor(elapsed / slice))
  return { over: false, index, left: Math.ceil((index + 1) * slice - elapsed) }
}
