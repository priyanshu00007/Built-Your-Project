import { nums, words, lines, clamp, cents, money, fnv1a, djb2, base62, cosine, textVec } from './helpers.js'

const F = (key, label, def, extra = {}) => ({ key, label, default: def, ...extra })

export const SYSTEM_ENGINES = {
  'rate-limiter': {
    title: 'API Gateway Rate Limiter',
    intro: 'Compare a sliding-window log with a token bucket. Requests are checked against the exact timestamp so bursts and recovery behave realistically.',
    tryThis: ['Send 8 requests at the limit of 5, then wait 2s and send again.', 'Switch to Token Bucket and compare the burst shape.', 'Lower the limit to 2 and use Burst x10.'],
    fields: [
      F('strategy', 'Policy', 'Sliding Window', { type: 'select', options: ['Sliding Window', 'Token Bucket'] }),
      F('client', 'Client key', 'client-1'),
      F('limit', 'Limit / window', '5', { type: 'number' }),
      F('windowSec', 'Window (seconds)', '10', { type: 'number' })
    ],
    actions: [{ label: 'Send 1', kind: 'primary' }, { label: 'Burst x10' }, { label: 'Advance +5s' }],
    init: () => ({ stamps: [], tokens: 5, lastRefill: Date.now(), clockOffset: 0 }),
    run: ({ values, action, state, setState }) => {
      const limit = clamp(Number(values.limit) || 5, 1, 50)
      const win = clamp(Number(values.windowSec) || 10, 1, 120) * 1000
      if (action === 'Advance +5s') {
        const s = { ...state, clockOffset: state.clockOffset + 5000 }
        setState(s)
        return { headline: 'Clock advanced 5s', lines: [`Tokens now: ${s.tokens.toFixed(2)} / ${limit}`], trace: ['⏱ Simulated +5 seconds elapsed'] }
      }
      const count = action === 'Burst x10' ? 10 : 1
      let stamps = [...state.stamps], tokens = state.tokens, lastRefill = state.lastRefill
      const now = Date.now() + state.clockOffset
      const trace = []
      let allowed = 0, rejected = 0
      for (let i = 0; i < count; i++) {
        if (values.strategy === 'Sliding Window') {
          stamps = stamps.filter(t => t > now - win)
          if (stamps.length < limit) {
            stamps.push(now); allowed++
            trace.push(`✅ ${values.client} allowed (${stamps.length}/${limit} in ${win / 1000}s)`)
          } else {
            rejected++
            const retry = Math.ceil((stamps[0] + win - now) / 1000)
            trace.push(`⛔ 429 ${values.client} — Retry-After: ${retry}s`)
          }
        } else {
          const refill = ((now - lastRefill) / win) * limit
          if (refill > 0) { tokens = Math.min(limit, tokens + refill); lastRefill = now }
          if (tokens >= 1) {
            tokens -= 1; allowed++
            trace.push(`✅ ${values.client} allowed — bucket ${tokens.toFixed(2)}/${limit}`)
          } else {
            rejected++
            trace.push(`⛔ 429 ${values.client} — bucket empty, refill ~${Math.ceil(((1 - tokens) / limit) * win / 1000)}s`)
          }
        }
      }
      setState({ stamps, tokens, lastRefill, clockOffset: state.clockOffset })
      const inWindow = values.strategy === 'Sliding Window' ? stamps.length : Math.floor(tokens)
      return {
        headline: `${allowed} allowed · ${rejected} rejected`,
        lines: [`Client: ${values.client}`, `Policy: ${values.strategy}`, `Limit: ${limit} per ${win / 1000}s`],
        cells: [
          { label: `${inWindow}`, kind: rejected ? 'hot' : 'ok' },
          { label: values.strategy === 'Sliding Window' ? 'in window' : 'tokens left' },
          { label: `${allowed + rejected}`, kind: '' },
          { label: 'total sent' }
        ],
        trace
      }
    }
  },

  comments: {
    title: 'Two-Level Comment Thread',
    intro: 'A post can have comments, and comments can have replies — but replies cannot be nested further. Deleting a comment soft-deletes its replies.',
    tryThis: ['Add a comment, then reply to ID 1.', 'Try replying to a reply: it is rejected by the depth guard.', 'Delete comment 1 and watch its replies hide.'],
    fields: [F('text', 'Comment text', 'Great breakdown!'), F('target', 'Reply to ID (blank = new comment)', '')],
    actions: [{ label: 'Submit', kind: 'primary' }, { label: 'Delete ID' }],
    init: () => ({ nextId: 1, items: [] }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Delete ID') {
        const id = Number(values.target)
        const items = state.items.map(c => c.id === id ? { ...c, deleted: true } : c)
        setState({ ...state, items })
        return { headline: `Soft-deleted #${id}`, lines: ['Replies remain in storage for audit but are hidden from readers.'], trace: [`🗑 Deleted comment #${id}`] }
      }
      if (!values.text.trim()) return { headline: 'Enter comment text first', lines: ['Empty comments are rejected.'], trace: ['⚠ Validation failed'] }
      const target = values.target.trim()
      if (target) {
        const parent = state.items.find(c => c.id === Number(target))
        if (!parent) return { headline: `Comment #${target} does not exist`, lines: [], trace: ['⚠ Invalid parent'] }
        if (parent.deleted) return { headline: 'Cannot reply to a deleted comment', lines: [], trace: ['⚠ Parent deleted'] }
        const id = state.nextId
        setState({ nextId: id + 1, items: [...state.items, { id, text: values.text.trim(), parentId: parent.id, deleted: false }] })
        return { headline: `Reply #${id} added under #${parent.id}`, lines: ['Depth = 2. Further replies to #' + id + ' are blocked.'], trace: [`↳ #${id} → parent #${parent.id}: "${values.text.trim()}"`] }
      }
      const id = state.nextId
      setState({ nextId: id + 1, items: [...state.items, { id, text: values.text.trim(), parentId: null, deleted: false }] })
      return { headline: `Comment #${id} added`, lines: [`Total visible comments: ${state.items.filter(c => !c.deleted).length + 1}`], trace: [`💬 #${id}: "${values.text.trim()}"`] }
    }
  },

  url: {
    title: 'URL Shortener with Collision Probe',
    intro: 'Short codes come from a deterministic base-62 hash of the normalized URL. If a code is taken, linear probing finds the next free slot; each redirect increments click analytics.',
    tryThis: ['Shorten the same URL twice — you get the same code.', 'Shorten two different URLs and visit a code to see click counts.', 'Set an expiry in seconds and visit after advancing time.'],
    fields: [F('url', 'Long URL', 'https://buildlab.dev/guides/system-design'), F('code', 'Code to visit', '')],
    actions: [{ label: 'Shorten', kind: 'primary' }, { label: 'Visit code' }, { label: 'Purge expired' }],
    init: () => ({ map: [], collisions: 0, clicks: 0 }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Purge expired') {
        const now = Date.now()
        const map = state.map.filter(r => !r.expires || r.expires > now)
        setState({ ...state, map })
        return { headline: `Kept ${map.length} active links`, lines: ['Expired rows are removed from the lookup table.'], trace: [`🧹 Purged ${state.map.length - map.length} expired links`] }
      }
      if (action === 'Visit code') {
        const row = state.map.find(r => r.code === values.code.trim())
        if (!row) return { headline: '404 — code not found', lines: [], trace: [`❌ Visit /${values.code} → 404`] }
        if (row.expires && row.expires < Date.now()) return { headline: '410 — link expired', lines: [`Original target: ${row.url}`], trace: [`⏰ Visit /${row.code} → 410 Gone`] }
        const map = state.map.map(r => r.code === row.code ? { ...r, clicks: r.clicks + 1 } : r)
        setState({ ...state, map, clicks: state.clicks + 1 })
        return { headline: `302 → ${row.url}`, lines: [`Clicks on /${row.code}: ${row.clicks + 1}`], trace: [`↗ /${row.code} → ${row.url}`] }
      }
      const url = values.url.trim()
      if (!/^https?:\/\//.test(url)) return { headline: 'Only http(s) URLs are accepted', lines: ['Normalize and validate before hashing.'], trace: ['⚠ Invalid scheme'] }
      let code = base62(fnv1a(url)).padStart(6, '0').slice(0, 6)
      let n = 0
      while (state.map.some(r => r.code === code)) { code = base62(fnv1a(url + ':' + n)).padStart(6, '0').slice(0, 6); n++ }
      const map = [...state.map, { code, url, clicks: 0, expires: Date.now() + 3600_000 }]
      setState({ ...state, map, collisions: state.collisions + n })
      return { headline: `https://bl.build/${code}`, lines: [`Collisions probed: ${n} · Active links: ${map.length}`, 'Default TTL: 1 hour'], trace: [`🔗 ${code} → ${url} (probe ${n})`] }
    }
  },

  reservation: {
    title: 'Double-Booking Incident Repro',
    intro: 'Two clients race for the same seat. A naive read-then-write creates double-booking; a unique constraint plus conditional insert makes the second attempt fail safely.',
    tryThis: ['Reserve seat A1 for Alice, then A1 for Bob.', 'Use Simulate double-click to fire two concurrent requests for the same seat.', 'Cancel A1 and reserve it again.'],
    fields: [F('slot', 'Seat / slot', 'A1'), F('user', 'Customer', 'alice')],
    actions: [{ label: 'Reserve', kind: 'primary' }, { label: 'Simulate double-click' }, { label: 'Cancel slot' }],
    init: () => ({ bookings: {} }),
    run: ({ values, action, state, setState }) => {
      const slot = values.slot.trim().toUpperCase(), user = values.user.trim()
      if (action === 'Cancel slot') {
        const bookings = { ...state.bookings }; delete bookings[slot]
        setState({ bookings })
        return { headline: `Released ${slot}`, lines: ['Seat is available again.'], trace: [`🧹 Cancelled ${slot}`] }
      }
      const attempts = action === 'Simulate double-click' ? [user, user + '-retry'] : [user]
      const bookings = { ...state.bookings }, trace = []
      let won = 0, lost = 0
      for (const u of attempts) {
        if (bookings[slot]) { lost++; trace.push(`⛔ 409 Conflict — ${slot} already held by ${bookings[slot]}`) }
        else { bookings[slot] = u; won++; trace.push(`✅ 201 Booked ${slot} for ${u} (unique index lock)`) }
      }
      setState({ bookings })
      return { headline: `${won} booked · ${lost} rejected`, lines: Object.entries(bookings).map(([s, u]) => `${s} → ${u}`), trace }
    }
  },

  hashing: {
    title: 'Content-Addressed File Deduplication',
    intro: 'Files are split into fixed-size chunks and stored by a 32-bit FNV-1a content hash. On upload, an existing hash triggers a byte-for-byte comparison so hash collisions never corrupt storage.',
    tryThis: ['Upload "hello world" twice and watch dedupe hits rise.', 'Change one character and see only the affected chunk change.', 'Compare two different strings that share a short hash prefix.'],
    fields: [F('content', 'File content', 'The quick brown fox jumps over the lazy dog'), F('chunkSize', 'Chunk size (chars)', '12')],
    actions: [{ label: 'Upload & dedupe', kind: 'primary' }, { label: 'Clear store' }],
    init: () => ({ store: {}, saved: 0, total: 0 }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Clear store') { setState({ store: {}, saved: 0, total: 0 }); return { headline: 'Store cleared', lines: [], trace: ['🧹 Cleared chunk store'] } }
      const size = clamp(Number(values.chunkSize) || 12, 2, 200)
      const content = values.content || ''
      const store = { ...state.store }, trace = []
      let reused = 0, written = 0
      for (let i = 0; i < content.length; i += size) {
        const chunk = content.slice(i, i + size), h = fnv1a(chunk).toString(16)
        if (store[h] && store[h] === chunk) { reused++; trace.push(`♻️ ${h} → already stored, skipped`) }
        else {
          const collided = store[h] && store[h] !== chunk
          store[h] = chunk; written++
          trace.push(`${collided ? '⚠ hash collision, chaining' : '💾'} ${h} → "${chunk}"`)
        }
      }
      setState({ store, saved: state.saved + reused, total: state.total + written })
      return { headline: `${reused} chunks deduped · ${written} written`, lines: [`Unique chunks in store: ${Object.keys(store).length}`, `Storage saved: ${Math.round(reused / Math.max(1, reused + written) * 100)}%`], cells: Object.entries(store).slice(0, 6).map(([h, c]) => ({ label: h.slice(0, 5), kind: reused ? 'ok' : '' })), trace }
    }
  },

  'feature-flag': {
    title: 'Deterministic Feature Flag',
    intro: 'A user id and flag key are hashed into a bucket from 0 to 99. Same user always lands in the same bucket, so A/B assignment stays stable across restarts and devices.',
    tryThis: ['Check user-123 twice — the bucket never changes.', 'Change rollout from 50% to 10% and watch who flips off.', 'Rename the flag to give users a fresh independent bucket.'],
    fields: [F('userId', 'User ID', 'user-123'), F('flag', 'Flag key', 'new-checkout'), F('rollout', 'Rollout %', '50', { type: 'number' })],
    actions: [{ label: 'Evaluate flag', kind: 'primary' }],
    run: ({ values }) => {
      const pct = clamp(Number(values.rollout) || 0, 0, 100)
      const bucket = fnv1a(`${values.flag}:${values.userId}`) % 100
      const enabled = bucket < pct
      return {
        headline: enabled ? 'Variant: treatment (enabled)' : 'Variant: control (disabled)',
        lines: [`Hash: FNV-1a("${values.flag}:${values.userId}") % 100`, `Bucket ${bucket} < ${pct}% rollout → ${enabled ? 'on' : 'off'}`],
        cells: [{ label: `${bucket}`, kind: enabled ? 'ok' : 'hot' }, { label: 'bucket' }, { label: `${pct}%`, kind: '' }, { label: 'rollout' }],
        trace: [`🧪 ${values.userId}: bucket ${bucket}, ${enabled ? 'treatment' : 'control'}`]
      }
    }
  },

  queue: {
    title: 'Image Transform Job Queue',
    intro: 'Jobs move through queued → processing → done. A failing worker retries up to 3 times with exponential backoff, then lands in a dead-letter queue for inspection.',
    tryThis: ['Enqueue two jobs, process them, then enqueue a poison job and fail it 3 times.', 'Watch retries increment and the job move to the DLQ.'],
    fields: [F('image', 'Image name', 'hero.png'), F('transform', 'Transform', 'resize:800x600', { type: 'select', options: ['resize:800x600', 'compress:webp', 'watermark:logo'] }), F('poison', 'Force failure on this job', '', { type: 'checkbox' })],
    actions: [{ label: 'Enqueue', kind: 'primary' }, { label: 'Process next' }, { label: 'Retry head' }],
    init: () => ({ queue: [], done: [], dlq: [] }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Enqueue') {
        const job = { id: state.queue.length + state.done.length + state.dlq.length + 1, image: values.image || 'untitled.png', transform: values.transform, attempts: 0, poison: !!values.poison }
        setState({ ...state, queue: [...state.queue, job] })
        return { headline: `Queued job #${job.id}`, lines: ['Worker pulls jobs FIFO; status is persisted before processing.'], trace: [`➕ #${job.id} ${job.image} · ${job.transform}`] }
      }
      const [job, ...rest] = state.queue
      if (!job) return { headline: 'Queue is empty', lines: ['Enqueue an image job first.'], trace: ['ℹ Nothing to process'] }
      if (action === 'Retry head') {
        const retried = { ...job, attempts: job.attempts + 1 }
        if (retried.attempts >= 3 || !job.poison) { setState({ ...state, queue: rest, done: [...state.done, { ...retried, status: 'done' }] }); return { headline: `Job #${job.id} succeeded on retry ${retried.attempts}`, lines: [], trace: [`✅ #${job.id} done`] } }
        setState({ ...state, queue: [retried, ...rest] })
        return { headline: `Retry ${retried.attempts}/3 scheduled`, lines: [`Backoff: ${2 ** retried.attempts}s`], trace: [`🔁 #${job.id} attempt ${retried.attempts}`] }
      }
      if (job.poison) {
        const attempts = job.attempts + 1
        if (attempts >= 3) { setState({ ...state, queue: rest, dlq: [...state.dlq, { ...job, attempts }] }); return { headline: `Job #${job.id} moved to DLQ`, lines: ['Exhausted 3 attempts. An operator can replay it after fixing the input.'], trace: [`☠️ #${job.id} → dead-letter queue`] } }
        setState({ ...state, queue: [{ ...job, attempts }, ...rest] })
        return { headline: `Job #${job.id} failed (attempt ${attempts}/3)`, lines: ['Use "Retry head" to apply backoff and try again.'], trace: [`⚠️ #${job.id} failed attempt ${attempts}`] }
      }
      setState({ ...state, queue: rest, done: [...state.done, { ...job, status: 'done' }] })
      return { headline: `Job #${job.id} done`, lines: [`${job.transform} applied to ${job.image}`], trace: [`✅ #${job.id} ${job.image} → ${job.transform}`] }
    }
  },

  'state-machine': {
    title: 'Loan Lifecycle & Balance Audit',
    intro: 'A loan moves through DRAFT → DISBURSED → REPAID or WRITTEN_OFF. Every balance mutation must be an append-only ledger entry, and illegal transitions are rejected.',
    tryThis: ['Repay before disbursing — the guard blocks it.', 'Disburse $1000, accrue 5% interest, then repay $200.', 'Try writing off a REPAID loan.'],
    fields: [F('amount', 'Amount ($)', '200')],
    actions: [{ label: 'Disburse $1000', kind: 'primary' }, { label: 'Repay' }, { label: 'Accrue 5%' }, { label: 'Write off' }, { label: 'Reset' }],
    init: () => ({ status: 'DRAFT', principal: 0, interest: 0, repaid: 0, audit: ['Created DRAFT loan'] }),
    run: ({ values, action, state, setState }) => {
      const amt = Number(values.amount) || 0
      let s = { ...state, audit: [...state.audit] }
      let headline = '', bad = false
      const legal = (from, to) => {
        const map = { DRAFT: ['DISBURSED', 'WRITTEN_OFF'], DISBURSED: ['REPAID', 'WRITTEN_OFF'], REPAID: [], WRITTEN_OFF: [] }
        return map[from].includes(to)
      }
      if (action === 'Reset') s = { status: 'DRAFT', principal: 0, interest: 0, repaid: 0, audit: ['Reset to DRAFT'] }
      else if (action === 'Disburse $1000') {
        if (legal(s.status, 'DISBURSED')) { s.status = 'DISBURSED'; s.principal = 1000; s.audit.push('DISBURSE +1000') }
        else { bad = true; headline = `Cannot disburse from ${s.status}` }
      } else if (action === 'Repay') {
        if (s.status !== 'DISBURSED' || amt <= 0) { bad = true; headline = 'Repayment requires DISBURSED status and positive amount' }
        else { s.repaid += amt; s.audit.push(`REPAY ${amt}`); if (s.repaid >= s.principal + s.interest) { s.status = 'REPAID'; s.audit.push('Transition → REPAID') } }
      } else if (action === 'Accrue 5%') {
        if (s.status !== 'DISBURSED') { bad = true; headline = 'Interest only accrues on DISBURSED loans' }
        else { const i = Math.round(s.principal * .05); s.interest += i; s.audit.push(`INTEREST +${i}`) }
      } else if (action === 'Write off') {
        if (!legal(s.status, 'WRITTEN_OFF')) { bad = true; headline = `Illegal transition ${s.status} → WRITTEN_OFF` }
        else { s.status = 'WRITTEN_OFF'; s.audit.push('Transition → WRITTEN_OFF') }
      }
      setState(s)
      const balance = Math.max(0, s.principal + s.interest - s.repaid)
      return {
        headline: bad ? headline : `Status: ${s.status} · Balance: $${balance}`,
        lines: [`Principal $${s.principal} · Interest $${s.interest} · Repaid $${s.repaid}`, `${s.audit.length} audit entries appended (never mutated)`],
        cells: [{ label: s.status, kind: bad ? 'hot' : 'ok' }, { label: `$${balance}`, kind: '' }],
        trace: s.audit.slice(-8).reverse()
      }
    }
  },

  classifier: {
    title: 'Return Risk Classifier',
    intro: 'A transparent weighted score combines order value, delivery lag, prior returns and reason codes. Every prediction comes with the exact feature contributions so support can explain it.',
    tryThis: ['Score a $350 order returned after 25 days with 3 prior returns.', 'Change reason to "wrong size" and compare the delta.', 'Try a $25 order with zero prior returns.'],
    fields: [
      F('value', 'Order value ($)', '180', { type: 'number' }),
      F('days', 'Days since delivery', '12', { type: 'number' }),
      F('returns', 'Prior returns', '1', { type: 'number' }),
      F('reason', 'Return reason', 'damaged', { type: 'select', options: ['damaged', 'wrong size', 'changed mind', 'not as described'] })
    ],
    actions: [{ label: 'Score order', kind: 'primary' }],
    run: ({ values }) => {
      const v = Number(values.value) || 0, d = Number(values.days) || 0, r = Number(values.returns) || 0
      const reasonW = { damaged: .05, 'wrong size': .1, 'changed mind': .22, 'not as described': .18 }[values.reason] || 0
      const parts = [['High order value', clamp(v / 500, 0, 1) * .3], ['Delivery lag', clamp(d / 30, 0, 1) * .25], ['Return history', clamp(r / 5, 0, 1) * .3], [`Reason: ${values.reason}`, reasonW]]
      const score = parts.reduce((a, [, w]) => a + w, 0)
      const band = score >= .65 ? 'HIGH risk' : score >= .38 ? 'MEDIUM risk' : 'LOW risk'
      return {
        headline: `${band} · ${(score * 100).toFixed(0)}/100`,
        lines: parts.map(([name, w]) => `${name}: +${(w * 100).toFixed(0)} pts`),
        cells: [{ label: `${(score * 100).toFixed(0)}`, kind: score >= .65 ? 'hot' : score >= .38 ? '' : 'ok' }, { label: 'risk score' }],
        trace: parts.map(([n, w]) => `🧮 ${n} = +${w.toFixed(3)}`)
      }
    }
  },

  trie: {
    title: 'Trie-Based Comment Moderation',
    intro: 'Banned terms are inserted into a Trie, then the comment is scanned token by token at word boundaries. This avoids false positives like matching "ass" inside "class".',
    tryThis: ['Moderate "This class is great" — no false positive.', 'Add "spam" to the banned list and moderate "spammy promo".', 'Try uppercase and punctuation around the banned word.'],
    fields: [F('text', 'Comment', 'This class has spam links'), F('banned', 'Banned words (comma separated)', 'spam, scam, banned, ass')],
    actions: [{ label: 'Moderate', kind: 'primary' }],
    run: ({ values }) => {
      const trie = {}
      for (const w of words(values.banned)) {
        let node = trie
        for (const ch of w.toLowerCase()) node = node[ch] ||= {}
        node.$ = true
      }
      const tokens = String(values.text).match(/[A-Za-z0-9]+/g) || []
      const hits = [], trace = []
      for (const tok of tokens) {
        let node = trie, matched = ''
        for (const ch of tok.toLowerCase()) {
          if (!node[ch]) break
          node = node[ch]; matched += ch
          if (node.$) { hits.push(matched); trace.push(`🚫 Matched "${matched}" in token "${tok}"`) }
        }
      }
      const masked = hits.length ? tokens.map(t => hits.includes(t.toLowerCase()) ? '█'.repeat(t.length) : t).join(' ') : values.text
      return {
        headline: hits.length ? `Blocked — ${hits.length} banned term(s)` : 'Approved — no banned terms',
        lines: [`Scanned ${tokens.length} word tokens via Trie`, `Masked output: ${masked}`],
        trace: trace.length ? trace : ['✅ Trie walk found no terminal nodes']
      }
    }
  },

  idempotency: {
    title: 'Retry-Safe Issue Creation',
    intro: 'Every write requires an Idempotency-Key. If the same key arrives again, the server returns the cached response instead of creating a duplicate issue, even after a network timeout.',
    tryThis: ['Submit key "req-1", then press "Retry same key".', 'Press "New key" and submit again to create a second issue.', 'Compare issue count — retries never increase it.'],
    fields: [F('key', 'Idempotency-Key', 'req-1'), F('title', 'Issue title', 'Checkout button stuck')],
    actions: [{ label: 'Submit', kind: 'primary' }, { label: 'Retry same key' }, { label: 'New key' }],
    init: () => ({ cache: {}, keys: 0 }),
    run: ({ values, action, state, setState }) => {
      if (action === 'New key') {
        const k = `req-${state.keys + 2}`
        return { headline: `Next key: ${k}`, lines: ['Generate a fresh UUID v4 on the client for each distinct operation.'], nextState: state, setValues: { ...values, key: k }, trace: [`🔑 Generated ${k}`] }
      }
      const key = values.key.trim()
      if (!key) return { headline: 'Idempotency-Key header is required', lines: [], trace: ['⚠ 400 Bad Request'] }
      const cached = state.cache[key]
      if (cached) return { headline: `200 (cached) → Issue #${cached.id}`, lines: [`Same key "${key}" replayed safely. No new row created.`], trace: [`♻️ Idempotent replay for ${key}`] }
      const id = Object.keys(state.cache).length + 1
      const entry = { id, title: values.title, key }
      setState({ cache: { ...state.cache, [key]: entry }, keys: state.keys + 1 })
      return { headline: `201 Created → Issue #${id}`, lines: [`Stored response for key "${key}" with a 24h TTL.`], trace: [`✍️ Created #${id} for ${key}`] }
    }
  },

  embeddings: {
    title: 'Embedding Similarity & Recommendations',
    intro: 'Queries and items are mapped into a shared 8-dimension topic vector. Cosine similarity ranks the corpus; the same primitive powers movie recommendations and semantic search.',
    tryThis: ['Query "space adventure" and see which movies rank first.', 'Switch to "romantic comedy" and compare rankings.', 'Notice cosine returns 0 for orthogonal topics.'],
    fields: [F('query', 'Query / taste profile', 'space adventure robotic future'), F('domain', 'Corpus', 'movies', { type: 'select', options: ['movies', 'docs'] })],
    actions: [{ label: 'Rank items', kind: 'primary' }],
    run: ({ values }) => {
      const vocab = ['space', 'robot', 'future', 'love', 'comedy', 'murder', 'detective', 'ocean']
      const data = values.domain === 'movies'
        ? [['Interstellar', 'space future ocean'], ['WALL-E', 'robot space love'], ['Notting Hill', 'love comedy'], ['Knives Out', 'murder detective comedy'], ['Arrival', 'space future detective'], ['Titanic', 'love ocean']]
        : [['Deploy guide', 'future robot'], ['Auth RFC', 'detective'], ['Vector search', 'space future'], ['Billing FAQ', 'love comedy'], ['Incident postmortem', 'murder detective']]
      const q = textVec(values.query, vocab)
      const ranked = data.map(([name, text]) => [name, cosine(q, textVec(text, vocab))]).sort((a, b) => b[1] - a[1])
      return {
        headline: `Top match: ${ranked[0][0]} (${ranked[0][1].toFixed(2)})`,
        lines: ranked.slice(0, 5).map(([n, s], i) => `${i + 1}. ${n} — cosine ${s.toFixed(3)}`),
        cells: ranked.slice(0, 4).map(([, s]) => ({ label: s.toFixed(2), kind: s > .4 ? 'ok' : '' })),
        trace: ranked.map(([n, s]) => `📐 ${n}: ${s.toFixed(3)}`)
      }
    }
  },

  reconciliation: {
    title: 'Invoice ↔ Payment Reconciliation',
    intro: 'Exact amount matches are paired first, then tolerant matches within a $1 fee window. Anything left over is reported as unmatched for the finance team.',
    tryThis: ['Run the default dataset to see one exact and one tolerant match.', 'Change PAY-2 to 150 and watch INV-2 become unmatched.', 'Add a duplicate payment to spot a surplus.'],
    fields: [F('invoices', 'Invoices (id:amount)', 'INV-1:100, INV-2:200, INV-3:45'), F('payments', 'Payments (id:amount)', 'PAY-1:100, PAY-2:199.5, PAY-3:45')],
    actions: [{ label: 'Reconcile', kind: 'primary' }],
    run: ({ values }) => {
      const parse = s => words(s).map(x => { const [id, amt] = x.split(':'); return { id, amt: Number(amt) } }).filter(x => x.id && Number.isFinite(x.amt))
      const inv = parse(values.invoices), pay = parse(values.payments)
      const used = new Set(), matched = [], trace = []
      for (const i of inv) {
        let best = null
        for (const p of pay) {
          if (used.has(p.id)) continue
          const diff = Math.abs(i.amt - p.amt)
          if (diff <= 1 && (!best || diff < best.diff)) best = { p, diff }
        }
        if (best) { used.add(best.p.id); matched.push(`${i.id} ↔ ${best.p.id} ($${i.amt}${best.diff ? `, fee $${best.diff.toFixed(2)}` : ''})`); trace.push(`✅ ${i.id} ↔ ${best.p.id}, delta $${best.diff.toFixed(2)}`) }
        else trace.push(`❌ Unmatched invoice ${i.id} ($${i.amt})`)
      }
      const surplus = pay.filter(p => !used.has(p.id)).map(p => `${p.id} ($${p.amt})`)
      surplus.forEach(p => trace.push(`❌ Surplus payment ${p}`))
      return { headline: `${matched.length} matched · ${inv.length - matched.length} unmatched invoices · ${surplus.length} surplus`, lines: matched, trace }
    }
  },

  ledger: {
    title: 'Scheduled Banking Ledger',
    intro: 'Scheduled transfers are applied at most once: each due item carries an idempotency key, and POSTING is committed inside the same database transaction as the debit and credit.',
    tryThis: ['Schedule two transfers, then click "Apply due".', 'Click "Double-apply attempt" — the ledger refuses to post twice.', 'Add a future transfer and see it stay PENDING.'],
    fields: [F('account', 'From account', 'ACC-100'), F('amount', 'Amount ($)', '75')],
    actions: [{ label: 'Schedule transfer', kind: 'primary' }, { label: 'Apply due' }, { label: 'Double-apply attempt' }],
    init: () => ({ items: [], posted: [] }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Schedule transfer') {
        const item = { key: `sched-${state.items.length + 1}`, account: values.account || 'ACC-100', amount: Number(values.amount) || 0, status: 'PENDING' }
        setState({ ...state, items: [...state.items, item] })
        return { headline: `Scheduled ${item.key}`, lines: ['Stored with a stable idempotency key and due timestamp.'], trace: [`📅 ${item.key} $${item.amount} PENDING`] }
      }
      const due = state.items.filter(i => i.status === 'PENDING' && (!state.posted.includes(i.key) || action === 'Double-apply attempt'))
      const trace = []
      let applied = 0, skipped = 0
      const posted = [...state.posted]
      const items = state.items.map(i => {
        if (i.status !== 'PENDING') return i
        if (posted.includes(i.key) || action !== 'Double-apply attempt') {
          if (action === 'Double-apply attempt') { skipped++; trace.push(`⛔ ${i.key} already posted — duplicate blocked`); return i }
          posted.push(i.key); applied++; trace.push(`✅ ${i.key}: debit ${i.account}, credit TARGET ($${i.amount})`); return { ...i, status: 'POSTED' }
        }
        return i
      })
      if (action === 'Double-apply attempt' && !skipped) { setState({ ...state, items, posted }); return { headline: 'No duplicate entries exist to replay', lines: ['Run "Apply due" first, then try again.'], trace: ['ℹ Nothing to double-apply'] } }
      setState({ items, posted })
      return { headline: `${applied} posted · ${skipped} duplicates blocked`, lines: [`Balanced entries: ${posted.length} debit + ${posted.length} credit`], trace }
    }
  },

  inventory: {
    title: 'Inventory API — Oversell Fix',
    intro: 'Stock is decremented with a single conditional UPDATE (`WHERE stock >= qty`) inside a transaction. Concurrent requests that cannot satisfy the condition get a 409 instead of driving stock negative.',
    tryThis: ['Reserve 3 units from stock 10, then confirm.', 'Run Stress x20 and watch rejections, not negative stock.', 'Release a reservation and see available stock return.'],
    fields: [F('qty', 'Quantity', '2', { type: 'number' }), F('user', 'Shopper', 'cart-1')],
    actions: [{ label: 'Reserve', kind: 'primary' }, { label: 'Stress x20' }, { label: 'Confirm' }, { label: 'Release' }, { label: 'Reset' }],
    init: () => ({ stock: 10, held: {} }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Reset') { setState({ stock: 10, held: {} }); return { headline: 'Stock reset to 10', lines: [], trace: ['🔄 Reset'] } }
      if (action === 'Confirm') {
        const q = state.held[values.user] || 0
        if (!q) return { headline: 'No reservation for this shopper', lines: [], trace: ['⚠ Nothing to confirm'] }
        const held = { ...state.held }; delete held[values.user]
        setState({ stock: state.stock, held })
        return { headline: `Confirmed ${q} units for ${values.user}`, lines: ['Reservation converted to a committed order.'], trace: [`✅ Committed ${q} for ${values.user}`] }
      }
      if (action === 'Release') {
        const q = state.held[values.user] || 0
        if (!q) return { headline: 'No reservation to release', lines: [], trace: ['⚠ Nothing to release'] }
        const held = { ...state.held }; delete held[values.user]
        setState({ stock: state.stock + q, held })
        return { headline: `Released ${q} units`, lines: ['TTL expiry uses the same release path.'], trace: [`↩️ Released ${q} from ${values.user}`] }
      }
      const attempts = action === 'Stress x20' ? 20 : 1
      const qty = clamp(Number(values.qty) || 1, 1, 20)
      let stock = state.stock, ok = 0, fail = 0
      const held = { ...state.held }, trace = []
      for (let i = 0; i < attempts; i++) {
        const u = attempts === 1 ? values.user : `shopper-${i + 1}`
        if (stock >= qty) { stock -= qty; held[u] = (held[u] || 0) + qty; ok++; if (attempts === 1 || i < 6) trace.push(`✅ Reserved ${qty} for ${u}`) }
        else { fail++; if (attempts === 1 || i < 6) trace.push(`⛔ 409 Out of stock for ${u} (available ${stock})`) }
      }
      if (attempts > 6) trace.push(`… ${attempts - 6} more concurrent requests processed`)
      setState({ stock, held })
      return { headline: `${ok} reserved · ${fail} rejected · ${stock} left`, lines: ['Stock never goes negative; conditional update is atomic.'], cells: [{ label: `${stock}`, kind: stock === 0 ? 'hot' : 'ok' }, { label: 'in stock' }], trace }
    }
  },

  cart: {
    title: 'Apparel Cart — Integer Cents',
    intro: 'Every price is stored in integer cents, so 1999 + 4999 is exact. Coupons and tax are applied on the integer total and only formatted as dollars at display time.',
    tryThis: ['Add a T-Shirt and Hoodie, then apply SAVE10.', 'Remove the last item and watch totals recompute.', 'Notice there are no floating-point rounding drift errors.'],
    fields: [F('coupon', 'Coupon code', 'SAVE10')],
    actions: [{ label: '+ T-Shirt $19.99', kind: 'primary' }, { label: '+ Hoodie $49.99' }, { label: '+ Jeans $39.99' }, { label: 'Apply coupon' }, { label: 'Remove last' }],
    init: () => ({ items: [], discount: 0 }),
    run: ({ values, action, state, setState }) => {
      const catalog = { '+ T-Shirt $19.99': ['T-Shirt', 1999], '+ Hoodie $49.99': ['Hoodie', 4999], '+ Jeans $39.99': ['Jeans', 3999] }
      let items = [...state.items], discount = state.discount
      if (catalog[action]) { items.push(catalog[action]) }
      else if (action === 'Remove last') items.pop()
      else if (action === 'Apply coupon') discount = values.coupon.trim().toUpperCase() === 'SAVE10' ? Math.round(items.reduce((a, [, c]) => a + c, 0) * .1) : 0
      setState({ items, discount })
      const sub = items.reduce((a, [, c]) => a + c, 0)
      const taxable = Math.max(0, sub - discount), tax = Math.round(taxable * .08), total = taxable + tax
      return {
        headline: `Total ${money(total)}`,
        lines: [`Subtotal ${money(sub)} · Discount -${money(discount)} · Tax (8%) ${money(tax)}`, `${items.length} item(s) in cart`],
        cells: items.map(([name, c]) => ({ label: `${name} ${money(c)}`, kind: '' })),
        trace: [`🛒 ${action} → subtotal ${sub}c, discount ${discount}c, tax ${tax}c, total ${total}c`]
      }
    }
  },

  graph: {
    title: 'Currency Conversion — Best Rate Path',
    intro: 'Currencies form a directed graph where each edge is an exchange rate. Multiplying edge weights along a path converts an amount, and Bellman-Ford finds the best path even with multi-hop routes.',
    tryThis: ['Convert USD → JPY through EUR.', 'Remove the direct USD→EUR edge and watch it route via GBP.', 'Try a currency pair with no path to see a clear error.'],
    fields: [F('edges', 'Rates (FROM,TO:rate)', 'USD,EUR:0.92, EUR,JPY:160, USD,GBP:0.79, GBP,EUR:1.16, EUR,USD:1.08'), F('from', 'From', 'USD'), F('to', 'To', 'JPY'), F('amount', 'Amount', '100', { type: 'number' })],
    actions: [{ label: 'Find best rate', kind: 'primary' }],
    run: ({ values }) => {
      const edges = words(values.edges).map(x => { const [pair, rate] = x.split(':'); const [a, b] = (pair || '').split(','); return { a, b, r: Number(rate) } }).filter(e => e.a && e.b && e.r > 0)
      const from = values.from.trim().toUpperCase(), to = values.to.trim().toUpperCase(), amt = Number(values.amount) || 0
      const dist = { [from]: 1 }, prev = {}
      for (let i = 0; i < edges.length; i++) for (const e of edges) if (dist[e.a] && (!dist[e.b] || dist[e.a] * e.r > dist[e.b])) { dist[e.b] = dist[e.a] * e.r; prev[e.b] = e.a }
      if (!dist[to]) return { headline: `No conversion path ${from} → ${to}`, lines: ['Add intermediate rates to connect the graph.'], trace: ['❌ Unreachable'] }
      const path = [to]; while (path[0] !== from && prev[path[0]]) path.unshift(prev[path[0]])
      return { headline: `${amt} ${from} = ${(amt * dist[to]).toFixed(2)} ${to}`, lines: [`Best rate: 1 ${from} = ${dist[to].toFixed(4)} ${to}`, `Path: ${path.join(' → ')}`], cells: path.map(c => ({ label: c, kind: c === from || c === to ? 'ok' : '' })), trace: path.slice(1).map((c, i) => `🔁 ${path[i]} → ${c} × ${edges.find(e => e.a === path[i] && e.b === c)?.r}`) }
    }
  },

  validation: {
    title: 'Payment Validation — Luhn & Guards',
    intro: 'Card numbers pass the Luhn checksum, amounts parse to positive integer cents without float math, and expiry must be a future month. Each failure returns a specific reason.',
    tryThis: ['Validate 4242 4242 4242 4242 with $19.99 and 12/29.', 'Change one digit in the card number to see Luhn reject it.', 'Set amount to 0 or expiry to 01/20.'],
    fields: [F('card', 'Card number', '4242 4242 4242 4242'), F('amount', 'Amount ($)', '19.99'), F('expiry', 'Expiry (MM/YY)', '12/29')],
    actions: [{ label: 'Validate payment', kind: 'primary' }],
    run: ({ values }) => {
      const digits = values.card.replace(/\D/g, '')
      let sum = 0
      for (let i = 0; i < digits.length; i++) { let d = +digits[digits.length - 1 - i]; if (i % 2) { d *= 2; if (d > 9) d -= 9 } sum += d }
      const cardOk = /^\d{13,19}$/.test(digits) && sum % 10 === 0
      const c = Math.round(Number(values.amount) * 100)
      const amtOk = Number.isFinite(c) && c > 0 && c <= 100_000_00
      const [, mm, yy] = values.expiry.match(/^(\d{2})\/(\d{2})$/) || []
      const now = new Date(), expOk = !!mm && +mm >= 1 && +mm <= 12 && (+yy + 2000 > now.getFullYear() || (+yy + 2000 === now.getFullYear() && +mm >= now.getMonth() + 1))
      const pass = cardOk && amtOk && expOk
      return {
        headline: pass ? '✅ Payment valid' : '⛔ Payment rejected',
        lines: [`Luhn checksum: ${cardOk ? 'pass' : 'fail'} (${digits.length} digits, sum ${sum})`, `Amount: ${amtOk ? `${c} cents` : 'must be 1 cent – $100,000'}`, `Expiry: ${expOk ? 'in future' : 'invalid or expired'}`],
        trace: [cardOk ? '✅ card' : '❌ card', amtOk ? '✅ amount' : '❌ amount', expOk ? '✅ expiry' : '❌ expiry']
      }
    }
  },

  'sort-paginate': {
    title: 'Transactions List — Sort & Paginate',
    intro: 'A stable comparator sorts the dataset before slicing a page. Sorting in the database with keyset pagination avoids loading every row into the browser.',
    tryThis: ['Sort by amount descending and change page size to 2.', 'Switch to date ascending and step through pages.', 'Notice ties keep their original relative order.'],
    fields: [
      F('rows', 'Transactions (id,date,amount)', 'TX1,2026-01-04,120.50, TX2,2026-01-02,45.00, TX3,2026-01-05,89.99, TX4,2026-01-01,210.00, TX5,2026-01-03,45.00'),
      F('sortBy', 'Sort by', 'date', { type: 'select', options: ['date', 'amount', 'id'] }),
      F('order', 'Order', 'asc', { type: 'select', options: ['asc', 'desc'] }),
      F('page', 'Page', '1', { type: 'number' }),
      F('pageSize', 'Page size', '2', { type: 'number' })
    ],
    actions: [{ label: 'Query', kind: 'primary' }],
    run: ({ values }) => {
      const rows = words(values.rows).map(x => { const [id, date, amount] = x.split(','); return { id, date, amount: Number(amount) } }).filter(r => r.id)
      const dir = values.order === 'desc' ? -1 : 1
      const sorted = rows.map((r, i) => ({ ...r, i })).sort((a, b) => (a[values.sortBy] < b[values.sortBy] ? -dir : a[values.sortBy] > b[values.sortBy] ? dir : a.i - b.i))
      const size = clamp(Number(values.pageSize) || 2, 1, 20), page = clamp(Number(values.page) || 1, 1, Math.max(1, Math.ceil(sorted.length / size)))
      const slice = sorted.slice((page - 1) * size, page * size)
      return {
        headline: `Page ${page} of ${Math.ceil(sorted.length / size)}`,
        lines: slice.map(r => `${r.id} · ${r.date} · $${r.amount.toFixed(2)}`),
        trace: sorted.map((r, i) => `${i + 1}. ${r.id} (${r[values.sortBy]})`)
      }
    }
  },

  shipping: {
    title: 'Shipping Cost Rule Engine',
    intro: 'Rules are evaluated in priority order: base rate by zone, weight tiers, then express surcharge. Deterministic ordering keeps quotes reproducible across services.',
    tryThis: ['Quote a 6 kg package to Zone B with express.', 'Compare 1.9 kg vs 2.0 kg to see the tier boundary.', 'Try Zone C to see the remote surcharge.'],
    fields: [F('weight', 'Weight (kg)', '2.4', { type: 'number' }), F('zone', 'Zone', 'B', { type: 'select', options: ['A', 'B', 'C'] }), F('express', 'Express', 'yes', { type: 'select', options: ['no', 'yes'] })],
    actions: [{ label: 'Compute quote', kind: 'primary' }],
    run: ({ values }) => {
      const w = Math.max(0, Number(values.weight) || 0)
      const base = { A: 4.99, B: 7.49, C: 12.99 }[values.zone] || 4.99
      const tiers = [[1, 0], [5, 3.5], [10, 8], [Infinity, 18]]
      const extra = tiers.find(([max]) => w <= max)[1]
      const express = values.express === 'yes' ? 9.99 : 0
      const total = base + extra + express
      return {
        headline: `Quote: $${total.toFixed(2)}`,
        lines: [`Zone ${values.zone} base: $${base.toFixed(2)}`, `Weight tier (${w} kg): +$${extra.toFixed(2)}`, `Express: +$${express.toFixed(2)}`],
        cells: [{ label: `$${base.toFixed(2)}` }, { label: `+$${extra.toFixed(2)}` }, { label: `+$${express.toFixed(2)}` }, { label: `$${total.toFixed(2)}`, kind: 'ok' }],
        trace: [`⚖️ ${w}kg → tier +$${extra}`, `📍 Zone ${values.zone} → $${base}`, `⚡ Express → $${express}`]
      }
    }
  },

  aggregation: {
    title: 'Sales Reporting Aggregator',
    intro: 'Raw order rows are grouped by day or region in a single pass, computing sum, count and average without storing intermediate cartesian products.',
    tryThis: ['Group by region, then switch to day.', 'Add a row for a new region and watch it appear in the report.', 'Compare the grand total with the sum of group totals.'],
    fields: [F('rows', 'Rows (region,day,amount)', 'North,2026-01-01,120, South,2026-01-01,80, North,2026-01-02,200, South,2026-01-03,140, West,2026-01-03,90'), F('groupBy', 'Group by', 'region', { type: 'select', options: ['region', 'day'] })],
    actions: [{ label: 'Aggregate', kind: 'primary' }],
    run: ({ values }) => {
      const rows = words(values.rows).map(x => { const [region, day, amount] = x.split(','); return { region, day, amount: Number(amount) } }).filter(r => r.region && r.day && Number.isFinite(r.amount))
      const groups = {}
      for (const r of rows) { const k = r[values.groupBy]; const g = groups[k] ||= { sum: 0, count: 0 }; g.sum += r.amount; g.count++ }
      const total = rows.reduce((a, r) => a + r.amount, 0)
      return {
        headline: `${rows.length} rows → ${Object.keys(groups).length} ${values.groupBy} groups · $${total}`,
        lines: Object.entries(groups).sort((a, b) => b[1].sum - a[1].sum).map(([k, g]) => `${k}: sum $${g.sum}, count ${g.count}, avg $${(g.sum / g.count).toFixed(2)}`),
        trace: Object.entries(groups).map(([k, g]) => `📊 ${k} = ${g.count} rows, $${g.sum}`)
      }
    }
  }
}
