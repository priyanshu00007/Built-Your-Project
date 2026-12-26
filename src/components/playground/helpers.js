// Shared helpers for the interactive playground engines.
export const nums = (s) => String(s || '').split(/[\s,]+/).map(x => x.trim()).filter(x => x !== '').map(Number).filter(Number.isFinite)
export const words = (s) => String(s || '').split(/[\s,]+/).map(x => x.trim()).filter(Boolean)
export const lines = (s) => String(s || '').split('\n').map(x => x.trim()).filter(Boolean)
export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
export const cents = (dollars) => Math.round(Number(dollars || 0) * 100)
export const money = (c) => `$${(c / 100).toFixed(2)}`

export function fnv1a(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export function djb2(str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0
  return h >>> 0
}

export function base62(n) {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let out = ''
  do { out = chars[n % 62] + out; n = Math.floor(n / 62) } while (n > 0)
  return out
}

export function cosine(a, b) {
  let dot = 0, na = 0, nb = 0
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0
    dot += x * y; na += x * x; nb += y * y
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0
}

export const textVec = (text, vocab) => {
  const t = new Set(String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean))
  return vocab.map(v => (t.has(v) ? 1 : 0))
}

export function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) dp[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return dp[a.length][b.length]
}

export function minHeapPush(h, item, key = x => x) {
  h.push(item)
  let i = h.length - 1
  while (i > 0) {
    const p = (i - 1) >> 1
    if (key(h[p]) <= key(h[i])) break
    ;[h[p], h[i]] = [h[i], h[p]]; i = p
  }
}
export function minHeapPop(h, key = x => x) {
  if (!h.length) return undefined
  const top = h[0], last = h.pop()
  if (h.length) {
    h[0] = last
    let i = 0
    while (true) {
      const l = 2 * i + 1, r = l + 1
      let s = i
      if (l < h.length && key(h[l]) < key(h[s])) s = l
      if (r < h.length && key(h[r]) < key(h[s])) s = r
      if (s === i) break
      ;[h[s], h[i]] = [h[i], h[s]]; i = s
    }
  }
  return top
}

// Build an engine from a pure evaluate(values, action) function.
export const pure = (config) => ({
  init: () => ({}),
  ...config,
  run: (ctx) => config.evaluate(ctx.values, ctx.action, ctx.state, ctx.setState, ctx.setValues)
})

export const ok = (headline, lines = [], cells, trace) => ({ headline, lines, cells, trace })
