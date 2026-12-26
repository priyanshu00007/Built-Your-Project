export const dateKey = (d = new Date()) => {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate()
  return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export const dayNumber = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000)

export function dailyProject(problems, offset = 0) {
  if (!problems?.length) return null
  const day = dayNumber() + offset
  const idx = ((day * 31 + 17) % problems.length + problems.length) % problems.length
  return problems[idx]
}

export function computeStreak(activity = []) {
  const set = new Set(activity)
  const cursor = new Date()
  if (!set.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (set.has(dateKey(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export function lastDays(activity = [], count = 14) {
  const set = new Set(activity)
  const out = []
  const cursor = new Date()
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(cursor)
    d.setDate(cursor.getDate() - i)
    const key = dateKey(d)
    out.push({ key, active: set.has(key), label: d.toLocaleDateString(undefined, { weekday: 'short' }), day: d.getDate(), isToday: i === 0 })
  }
  return out
}
