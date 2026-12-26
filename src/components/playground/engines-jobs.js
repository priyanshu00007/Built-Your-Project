import { nums, clamp, fnv1a } from './helpers.js'

const F = (key, label, def, extra = {}) => ({ key, label, default: def, ...extra })

const E = {}

/* 82 — Auth & Refresh Token Service */
E['auth-tokens'] = {
  title: 'Auth & Refresh Token Service',
  intro: 'Access tokens are short-lived so a stolen one expires fast. Refresh tokens are single-use: every refresh rotates the token and marks the old one used. If an already-used refresh token shows up again, the server assumes theft and revokes the whole token family.',
  tryThis: ['Login, then immediately call the API — 200 OK.', 'Click Wait 20 min then Call API — 401 token expired.', 'Refresh, then click Reuse old refresh — the entire family gets revoked.'],
  fields: [F('user', 'User email', 'alice@example.com')],
  actions: [{ label: 'Login', kind: 'primary' }, { label: 'Call API' }, { label: 'Wait 20 min' }, { label: 'Refresh' }, { label: 'Reuse old refresh' }, { label: 'Logout' }],
  init: () => ({ user: null, clock: 0, accessExp: null, refreshId: null, refreshExp: 0, lastRefresh: null, used: [], revoked: false, counter: 0, events: [] }),
  run: ({ values, action, state, setState }) => {
    const s = { ...state, used: [...(state.used || [])], events: [...(state.events || [])] }
    const email = String(values.user || '').trim() || 'alice@example.com'
    const log = (t) => s.events.push(`t+${s.clock}m ${t}`)
    const done = (headline, lines = [], cells = []) => { setState(s); return { headline, lines, cells, trace: s.events.slice(-10) } }

    if (action === 'Login') {
      s.user = email; s.counter = 1; s.accessExp = s.clock + 15; s.refreshId = 'rt_1'; s.refreshExp = s.clock + 7 * 24 * 60
      s.lastRefresh = null; s.used = []; s.revoked = false
      log('login ok → issued at_1 (15m) + rt_1 (7d)')
      return done(`Logged in as ${email}`, [`access token at_1 expires at +${s.accessExp} min`, `refresh token rt_1 valid for 7 days (stored hashed, HttpOnly cookie)`], [{ label: 'at_1', kind: 'ok' }, { label: 'rt_1', kind: 'ok' }])
    }
    if (action === 'Call API') {
      if (!s.user) { log('[warn] no session — 401'); return done('401 · not logged in', ['Call Login first to obtain a token pair.']) }
      if (s.revoked) { log('call API → 401 session revoked'); return done('401 · session revoked', ['The token family was revoked after refresh-token reuse. Log in again.']) }
      if (s.accessExp != null && s.clock < s.accessExp) {
        log(`call API with at_1 → 200 (${s.accessExp - s.clock}m left)`)
        return done(`200 OK · signed in as ${s.user}`, [`Access token still valid for ${s.accessExp - s.clock} more min`, 'Signature + exp verified locally at the gateway'])
      }
      log('call API with at_1 → 401 access token expired')
      return done('401 · access token expired', ['Access tokens expire after 15 min by design.', 'Call Refresh to rotate the refresh token and get a fresh access token.'])
    }
    if (action === 'Wait 20 min') {
      if (!s.user) { log('[warn] clock advanced without session'); return done('Waiting does nothing without a session', ['Click Login first.']) }
      s.clock += 20; log('clock advanced +20m')
      return done(`Clock is now +${s.clock} min`, [s.accessExp != null && s.clock >= s.accessExp ? 'Access token is now expired — the next API call should return 401.' : 'Access token is still valid.'])
    }
    if (action === 'Refresh') {
      if (!s.user) return done('No refresh token', ['Log in first.'])
      if (s.revoked) return done('401 · session revoked', ['Reuse was detected earlier; the family is dead. Log in again.'])
      if (!s.refreshId || s.clock >= s.refreshExp) { s.revoked = true; log('[fail] refresh expired or missing'); return done('401 · refresh token expired', ['Refresh tokens live 7 days. User must log in again.']) }
      const old = s.refreshId
      s.used.push(old); s.lastRefresh = old; s.counter += 1
      s.refreshId = `rt_${s.counter}`; s.accessExp = s.clock + 15
      log(`refresh: rotate ${old} → ${s.refreshId}, mark ${old} used`)
      return done(`Rotated ${old} → ${s.refreshId}`, [`Old token ${old} is now blacklisted in the used-token set`, `New access token expires at +${s.accessExp} min · new refresh token valid 7 days`], [{ label: old, kind: 'hot' }, { label: s.refreshId, kind: 'ok' }])
    }
    if (action === 'Reuse old refresh') {
      if (!s.lastRefresh) return done('Nothing to replay yet', ['Refresh once so there is a previous token to replay.'])
      if (!s.used.includes(s.lastRefresh)) return done('No reuse detected', ['That token was never rotated.'])
      const old = s.lastRefresh
      s.revoked = true; s.accessExp = null; s.refreshId = null; s.refreshExp = 0; s.used = []
      log(`[rejected] reuse of ${old} → revoke entire token family`)
      return done(`Reuse of ${old} detected — token family revoked`, ['Presenting an already-rotated refresh token is treated as theft.', 'Every descendant token is invalidated; user must log in again.'], [{ label: old, kind: 'hot' }, { label: 'revoked', kind: 'hot' }])
    }
    if (action === 'Logout') {
      if (!s.user) return done('Already logged out', [])
      s.revoked = true; s.accessExp = null; s.refreshId = null; s.refreshExp = 0
      log('logout → revoke session family')
      return done('Logged out', ['Refresh token family revoked server-side; cookie cleared.'])
    }
    return done('Choose an action', [])
  }
}

/* 83 — Multi-Tenant RBAC Engine */
const ROLE_PERMS = {
  Owner: ['*'],
  Admin: ['read', 'write', 'delete', 'invite'],
  Editor: ['read', 'write'],
  Viewer: ['read'],
  Guest: []
}
E.rbac = {
  title: 'Multi-Tenant RBAC Engine',
  intro: 'Every request asks one question: can this user do this action inside this workspace? Membership is resolved first (tenant isolation), then the role policy is evaluated, including wildcard grants like Owner.',
  tryThis: ['Editor in acme can write — allowed.', 'Switch action to delete — denied, Editor has no delete.', 'Switch tenant to globex — always denied, roles never cross tenants.', 'Pick Owner and action billing — the wildcard allows it.'],
  fields: [
    F('role', 'Role in acme', 'Editor', { type: 'select', options: Object.keys(ROLE_PERMS) }),
    F('tenant', 'Requested tenant', 'acme', { type: 'select', options: ['acme', 'globex'] }),
    F('action', 'Action', 'write', { type: 'select', options: ['read', 'write', 'delete', 'invite', 'billing', '*'] })
  ],
  actions: [{ label: 'Check permission', kind: 'primary' }, { label: 'Role capability matrix' }],
  run: ({ values, action }) => {
    const role = values.role || 'Editor', tenant = values.tenant || 'acme', act = values.action || 'read'
    if (action === 'Role capability matrix') {
      return {
        headline: `${Object.keys(ROLE_PERMS).length} built-in roles`,
        lines: Object.entries(ROLE_PERMS).map(([r, p]) => `${r.padEnd(7)} → ${p.length ? p.join(', ') : 'nothing'}`),
        cells: Object.keys(ROLE_PERMS).map(r => ({ label: r, kind: r === role ? 'ok' : '' })),
        trace: ['Policies are data: role → allowed actions per tenant', 'Wildcard * matches every action inside the tenant only']
      }
    }
    const perms = ROLE_PERMS[role] || []
    const trace = [
      `membership lookup: user → { acme: ${role} }`,
      `tenant check: requested "${tenant}" · user belongs to acme`
    ]
    if (tenant !== 'acme') {
      trace.push(`[blocked] tenant mismatch — ${role} of acme has no membership in ${tenant}`)
      return {
        headline: `Denied · not a member of ${tenant}`,
        lines: ['Isolation rule: roles never cross workspace boundaries.', `A ${role} in acme gets zero permissions in globex.`],
        cells: [{ label: tenant, kind: 'hot' }, { label: 'no membership', kind: 'hot' }],
        trace
      }
    }
    trace.push(`role policy: ${role} → [${perms.join(', ') || 'none'}]`)
    const wildcard = perms.includes('*')
    const allowed = wildcard || perms.includes(act)
    trace.push(wildcard ? `[ok] wildcard * grants "${act}"` : allowed ? `[ok] "${act}" found in policy` : `[rejected] "${act}" not in policy`)
    return {
      headline: allowed ? `Allowed · ${role} can ${act} in acme` : `Denied · ${role} cannot ${act} in acme`,
      lines: [
        `Subject: user with role ${role} · tenant acme`,
        wildcard ? 'Match: wildcard grant (*) covers every action.' : `Match: ${allowed ? `${act} is explicitly granted` : `${act} is missing from [${perms.join(', ') || 'empty'}]`}`
      ],
      cells: [...perms.map(p => ({ label: p, kind: 'ok' })), { label: act, kind: allowed ? 'ok' : 'hot' }],
      trace
    }
  }
}

/* 84 — WebSocket Gateway */
const parseChat = (text) => String(text || '').split('/').map(s => s.trim()).filter(Boolean).map(s => {
  const i = s.indexOf(':')
  return i > 0 ? { user: s.slice(0, i).trim(), text: s.slice(i + 1).trim() } : { user: 'guest', text: s }
}).filter(m => m.text)

E['ws-gateway'] = {
  title: 'WebSocket Gateway',
  intro: 'A room lives on exactly one gateway node so its message order has a single owner. Other nodes receive fan-out through pub/sub, presence tracks live sockets, and a per-room ring buffer lets a reconnecting client replay only what it missed.',
  tryThis: ['Deliver the default messages through the owning node.', 'Reconnect with last seen seq 1 — messages 2–4 are replayed.', 'Change to last seq 4 to see an up-to-date client replay nothing.'],
  fields: [
    F('room', 'Room', 'lobby'),
    F('nodes', 'Gateway nodes', '3', { type: 'number' }),
    F('messages', 'Messages (user:text split by /)', 'alice:hi / bob:hello / carol:anyone here? / alice:brb'),
    F('lastSeq', 'Client last seen seq', '1', { type: 'number' })
  ],
  actions: [{ label: 'Deliver messages', kind: 'primary' }, { label: 'Reconnect & replay' }],
  run: ({ values, action }) => {
    const room = String(values.room || 'lobby').trim() || 'lobby'
    const nodes = clamp(Number(values.nodes) || 3, 1, 16)
    const msgs = parseChat(values.messages)
    if (!msgs.length) return { headline: 'Enter at least one message', lines: [], trace: ['[warn] empty message list'] }
    const owner = (fnv1a(room) % nodes) + 1
    const sockets = [...new Set(msgs.map(m => m.user))]
    const seq = msgs.map((m, i) => ({ seq: i + 1, ...m }))

    if (action === 'Reconnect & replay') {
      const last = clamp(Math.floor(Number(values.lastSeq) || 0), 0, seq.length + 50)
      const missed = seq.slice(last)
      const trace = [
        `client reconnects to room "${room}" (owned by node ${owner}) with last_seq=${last}`,
        `ring buffer keeps the last 100 per room → ${seq.length} available`,
        missed.length ? `replay ${missed.length} message(s) with seq > ${last}` : `client already saw everything up to seq ${last}`
      ]
      return {
        headline: missed.length ? `Reconnected · replayed ${missed.length} missed message(s)` : 'Reconnected · client was already up to date',
        lines: missed.map(m => `#${m.seq} ${m.user}: ${m.text}`),
        cells: missed.map(m => ({ label: `#${m.seq}`, kind: 'ok' })),
        trace
      }
    }

    const trace = [`room hash("${room}") mod ${nodes} → gateway node ${owner}`]
    seq.forEach((m, i) => trace.push(`seq ${m.seq}: ${m.user}: "${m.text}" → node ${owner} → pub/sub room "${room}" → ${sockets.length} socket(s)`))
    trace.push(`presence updated: ${sockets.length} online · room state kept in ring buffer`)
    return {
      headline: `${seq.length} message(s) routed via node ${owner} · ${sockets.length} online`,
      lines: [
        `Broadcast order preserved: ${seq.map(m => `#${m.seq}`).join(' ')}`,
        `Presence set: ${sockets.join(', ')}`,
        `Other nodes stay roomless — only pub/sub fan-out crosses them`
      ],
      cells: seq.map(m => ({ label: `${m.user}: ${m.text.slice(0, 14)}`, kind: 'ok' })),
      trace
    }
  }
}

/* 85 — Observability & Tracing Pipeline */
const parseSpans = (text) => String(text || '').split('/').map(s => s.trim()).filter(Boolean).map(seg => {
  const i = seg.indexOf(':')
  const name = i > 0 ? seg.slice(0, i).trim() : seg.trim()
  const dur = i > 0 ? Number(seg.slice(i + 1)) : NaN
  return { name, dur }
}).filter(s => s.name && Number.isFinite(s.dur) && s.dur >= 0)

E.tracing = {
  title: 'Observability & Tracing Pipeline',
  intro: 'One trace ID travels with a request through every service. Spans record each hop so you can see the critical path, find the slowest hop, and decide whether p99 is burning through an SLO budget.',
  tryThis: ['Trace the default request — total latency and spans.', 'Find bottleneck — payment owns most of the latency.', 'Lower p99 to 200 with SLO 250 and see it pass.'],
  fields: [
    F('traceId', 'Trace ID', 'tr-7f3a9c'),
    F('spans', 'Spans (name:ms split by /)', 'gateway:8 / auth:5 / cart-db:42 / payment:130 / queue:14'),
    F('sloMs', 'SLO target p99 (ms)', '250', { type: 'number' }),
    F('p99Ms', 'Measured p99 (ms)', '310', { type: 'number' })
  ],
  actions: [{ label: 'Trace request', kind: 'primary' }, { label: 'Find bottleneck' }, { label: 'SLO burn check' }],
  run: ({ values, action }) => {
    const spans = parseSpans(values.spans)
    const traceId = String(values.traceId || 'tr-local').trim() || 'tr-local'
    if (!spans.length) return { headline: 'Add spans like gateway:8 / payment:130', lines: [], trace: ['[warn] no valid spans'] }
    const total = spans.reduce((a, s) => a + s.dur, 0)
    const slowest = spans.reduce((a, s) => (s.dur > a.dur ? s : a), spans[0])
    const slo = Math.max(1, Number(values.sloMs) || 250)
    const p99 = Math.max(0, Number(values.p99Ms) || 0)

    if (action === 'Find bottleneck') {
      const sorted = [...spans].sort((a, b) => b.dur - a.dur)
      return {
        headline: `${slowest.name} is the bottleneck · ${slowest.dur} ms (${Math.round(slowest.dur / total * 100)}% of request)`,
        lines: [
          `Critical path: ${spans.map(s => s.name).join(' → ')} = ${total} ms`,
          `Halving ${slowest.name} would drop the request to ${Math.round(total - slowest.dur / 2)} ms`,
          `Everything else is ${total - slowest.dur} ms combined`
        ],
        cells: sorted.map((s, i) => ({ label: `${s.name} ${s.dur}ms`, kind: i === 0 ? 'hot' : '' })),
        trace: [`span.parent chain builds one tree per trace ID (${traceId})`, `slowest span by self time: ${slowest.name} @ ${slowest.dur} ms`, 'optimize the critical path before touching parallel work']
      }
    }
    if (action === 'SLO burn check') {
      const burn = p99 / slo
      const bad = burn >= 1
      return {
        headline: `${bad ? '[alert]' : 'Within SLO'} p99 ${p99} ms vs SLO ${slo} ms · ${burn.toFixed(2)}× budget`,
        lines: [
          bad ? `At ${burn.toFixed(2)}× budget the monthly error budget burns out in about ${Math.max(1, Math.round(30 / burn))} day(s)` : `Healthy headroom: p99 is ${Math.round((1 - burn) * 100)}% under target`,
          `Page on fast burn (14.4×) and ticket on slow burn (6×)`
        ],
        cells: [{ label: `${burn.toFixed(2)}×`, kind: bad ? 'hot' : 'ok' }, { label: `p99 ${p99}ms` }, { label: `SLO ${slo}ms` }],
        trace: [`burn_rate = measured_p99 / slo = ${p99} / ${slo} = ${burn.toFixed(2)}`, bad ? '[alert] fast burn would page on-call' : '[ok] within budget']
      }
    }

    const trace = [
      `trace context propagated via traceparent header (${traceId}) across ${spans.length} services`,
      `spans form a tree: gateway is root, ${spans.length - 1} child spans`,
      `RED metrics recorded: rate 1 req, errors 0, duration p99 ${p99} ms`
    ]
    return {
      headline: `200 OK · ${total} ms · ${spans.length} spans · ${traceId}`,
      lines: [
        `[${traceId}] structured log: request completed in ${total} ms`,
        ...spans.slice(0, 6).map(s => `span ${s.name.padEnd(9)} ${String(s.dur).padStart(4)} ms`)
      ],
      cells: spans.map(s => ({ label: `${s.name} ${s.dur}ms`, kind: s.name === slowest.name ? 'hot' : '' })),
      trace
    }
  }
}

/* 86 — CI/CD Pipeline Runner */
const parseStages = (text) => String(text || '').split('/').map(s => s.trim()).filter(Boolean).map(seg => {
  const [name, dur, depStr] = seg.split(':')
  return { name: (name || '').trim(), dur: Math.max(0, Number(dur) || 0), deps: depStr && depStr !== '-' ? depStr.split(',').map(d => d.trim()).filter(Boolean) : [] }
}).filter(s => s.name)

const planPipeline = (stages, { failStage = null, cached = false } = {}) => {
  const names = stages.map(s => s.name)
  const byName = Object.fromEntries(stages.map(s => [s.name, s]))
  const unknown = stages.flatMap(s => s.deps.filter(d => !byName[d]).map(d => `${s.name}→${d}`))
  if (unknown.length) return { error: `Unknown dependency: ${unknown.join(', ')}` }
  // Kahn topological order
  const indeg = Object.fromEntries(stages.map(s => [s.name, s.deps.filter(d => names.includes(d)).length]))
  const children = Object.fromEntries(stages.map(s => [s.name, []]))
  stages.forEach(s => s.deps.forEach(d => children[d].push(s.name)))
  const queue = stages.filter(s => indeg[s.name] === 0).map(s => s.name)
  const order = []
  while (queue.length) {
    const n = queue.shift(); order.push(n)
    for (const c of children[n]) { indeg[c]--; if (indeg[c] === 0) queue.push(c) }
  }
  if (order.length !== stages.length) return { error: 'Dependency cycle detected — pipeline cannot start' }
  const descendants = new Set()
  if (failStage) {
    const stack = [failStage]
    while (stack.length) { const n = stack.pop(); for (const c of children[n]) if (!descendants.has(c)) { descendants.add(c); stack.push(c) } }
  }
  const rows = []
  for (const name of order) {
    const s = byName[name]
    const duration = cached && name === 'install' ? 2 : s.dur
    if (failStage && name === failStage) {
      const start = Math.max(0, ...s.deps.map(d => byName[d].end || 0))
      byName[name].end = start + Math.max(1, Math.round(duration * 0.6)); byName[name].start = start; byName[name].status = 'failed'
      rows.push({ name, start, end: byName[name].end, status: 'failed', cached: cached && name === 'install' })
      continue
    }
    if (descendants.has(name)) {
      rows.push({ name, start: null, end: null, status: 'skipped', cached: false })
      continue
    }
    const start = Math.max(0, ...s.deps.map(d => byName[d].end || 0))
    const end = start + duration
    byName[name].start = start; byName[name].end = end; byName[name].status = 'ok'
    rows.push({ name, start, end, status: 'ok', cached: cached && name === 'install' })
  }
  const executed = rows.filter(r => r.status !== 'skipped')
  const total = Math.max(...executed.map(r => r.end || 0))
  return { rows, order, total, error: null }
}

E.pipeline = {
  title: 'CI/CD Pipeline Runner',
  intro: 'A pipeline is a DAG: each stage starts the moment all of its dependencies pass, so lint and test run in parallel after install. Topological sort gives a valid order, earliest-start scheduling gives total wall time, and a failed stage blocks everything downstream.',
  tryThis: ['Run the default pipeline — install → (lint ∥ test) → build → deploy.', 'Click Cached install — install drops to 2s from the cache.', 'Click Simulate test failure — deploy is blocked and never runs.'],
  fields: [F('stages', 'Stages (name:seconds:deps split by /)', 'install:20:- / lint:15:install / test:30:install / build:25:lint,test / deploy:10:build')],
  actions: [{ label: 'Run pipeline', kind: 'primary' }, { label: 'Cached install' }, { label: 'Simulate test failure' }],
  run: ({ values, action }) => {
    const stages = parseStages(values.stages)
    if (!stages.length) return { headline: 'Enter stages like install:20:- / build:25:install', lines: [], trace: ['[warn] no stages'] }
    const failStage = action === 'Simulate test failure' ? (stages.find(s => s.name === 'test')?.name || stages[Math.min(1, stages.length - 1)].name) : null
    const cached = action === 'Cached install'
    const plan = planPipeline(stages, { failStage, cached })
    if (plan.error) return { headline: plan.error, lines: ['Each stage needs at least one root (no dependencies).'], trace: ['[warn] invalid DAG'] }
    const label = (r) => `${r.name} ${r.start}–${r.end}s${r.cached ? ' (cache ✓)' : ''}`
    const lines = plan.rows.map(r => r.status === 'skipped'
      ? `${r.name.padEnd(8)} [skip] blocked by ${failStage}`
      : `${r.name.padEnd(8)} ${r.status === 'failed' ? '[fail]' : cached && r.cached ? '[cache]' : '[ok]  '} ${r.start}–${r.end}s${cached && r.cached ? ` (was ${stages.find(s => s.name === r.name).dur}s)` : ''}`)
    const trace = [
      `topological order: ${plan.order.join(' → ')}`,
      failStage ? `failure at "${failStage}" marks descendants skipped: ${plan.rows.filter(r => r.status === 'skipped').map(r => r.name).join(', ') || 'none'}` : 'all stages passed; each stage started at the max end time of its deps',
      `wall time = critical path = ${plan.total}s`
    ]
    if (failStage) {
      return {
        headline: `Pipeline failed at ${failStage} · blocked: ${plan.rows.filter(r => r.status === 'skipped').map(r => r.name).join(', ') || 'nothing downstream'}`,
        lines: [...lines, 'Artifacts from earlier stages are kept for debugging; deploy never runs.'],
        cells: plan.rows.map(r => ({ label: `${r.name}:${r.status}`, kind: r.status === 'failed' ? 'hot' : r.status === 'skipped' ? '' : 'ok' })),
        trace
      }
    }
    return {
      headline: `${cached ? 'Cache hit · ' : ''}Deployed in ${plan.total}s · ${plan.rows.length} stages`,
      lines,
      cells: plan.rows.map(r => ({ label: `${r.name} ${r.start}-${r.end}s`, kind: r.cached ? 'hot' : 'ok' })),
      trace
    }
  }
}

/* 87 — Cursor-Paginated Feed API */
const parsePosts = (text) => String(text || '').split('/').map(s => s.trim()).filter(Boolean).map(seg => {
  const [id, score] = seg.split(':')
  return { id: (id || '').trim(), score: Number(score) }
}).filter(p => p.id && Number.isFinite(p.score)).sort((a, b) => b.score - a.score || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))

const parseCursor = (c) => {
  const m = /^cur_(-?\d+(?:\.\d+)?)_(.+)$/.exec(String(c || ''))
  return m ? { score: Number(m[1]), id: m[2] } : null
}

E['cursor-feed'] = {
  title: 'Cursor-Paginated Feed API',
  intro: 'OFFSET gets slower and less stable as the page number grows: one new post at the top shifts every later page. Keyset (cursor) pagination remembers the last (score, id) pair and seeks straight to the next row using a composite index — O(log n + page size) and no duplicates.',
  tryThis: ['Fetch page 1, then keep clicking Fetch page to walk the feed with cursors.', 'Click Simulate new post + OFFSET to see p3 appear twice.', 'Click Reset cursor to start from the top again.'],
  fields: [
    F('posts', 'Posts (id:score split by /)', 'p1:90 / p2:85 / p3:85 / p4:80 / p5:75 / p6:70 / p7:65'),
    F('pageSize', 'Page size', '3', { type: 'number' })
  ],
  actions: [{ label: 'Fetch page', kind: 'primary' }, { label: 'Simulate new post + OFFSET' }, { label: 'Reset cursor' }],
  init: () => ({ cursor: null, page: 0 }),
  run: ({ values, action, state, setState }) => {
    const posts = parsePosts(values.posts)
    const size = clamp(Math.floor(Number(values.pageSize) || 3), 1, 20)
    if (!posts.length) return { headline: 'Enter posts like p1:90 / p2:85', lines: [], trace: ['[warn] empty feed'] }

    if (action === 'Reset cursor') {
      setState({ cursor: null, page: 0 })
      return { headline: 'Cursor reset · next fetch starts at page 1', lines: ['No OFFSET is stored server-side — the client simply sends null.'], trace: ['state: cursor=null, page=0'] }
    }

    if (action === 'Simulate new post + OFFSET') {
      const base = posts
      const offsetPage1 = base.slice(0, size)
      const inserted = { id: 'p0', score: Math.max(...base.map(p => p.score)) + 2 }
      const after = [...base, inserted].sort((a, b) => b.score - a.score || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
      const offsetPage2 = after.slice(size, size * 2)
      const seen = new Set(offsetPage1.map(p => p.id))
      const dups = offsetPage2.filter(p => seen.has(p.id)).map(p => p.id)
      const last = offsetPage1[offsetPage1.length - 1]
      const keysetPage2 = last ? after.filter(p => p.score < last.score || (p.score === last.score && p.id < last.id)).slice(0, size) : []
      return {
        headline: `New post inserted · OFFSET repeats ${dups.length} item(s); keyset repeats 0`,
        lines: [
          `OFFSET page 1: ${offsetPage1.map(p => p.id).join(', ')}`,
          `New post ${inserted.id}:${inserted.score} arrives at the top`,
          `OFFSET page 2 (offset ${size}): ${offsetPage2.map(p => p.id).join(', ')}${dups.length ? ` ← duplicate ${dups.join(', ')}` : ''}`,
          `Keyset page 2 after ${last ? `${last.score}:${last.id}` : '-'}: ${keysetPage2.map(p => p.id).join(', ')}`,
          'OFFSET also scans and discards every skipped row, so deep pages get slower.'
        ],
        cells: [...offsetPage2.map(p => ({ label: p.id, kind: dups.includes(p.id) ? 'hot' : '' }))],
        trace: [
          `OFFSET ${size} LIMIT ${size} after insert → shifted window`,
          `WHERE (score, id) < (${last?.score}, '${last?.id}') ORDER BY score DESC, id DESC LIMIT ${size} → stable page`,
          'composite index (score DESC, id DESC) turns the seek into a single B-tree range scan'
        ]
      }
    }

    const cur = parseCursor(state.cursor)
    const after = cur ? posts.filter(p => p.score < cur.score || (p.score === cur.score && p.id < cur.id)) : posts
    const page = after.slice(0, size)
    if (!page.length) {
      setState({ cursor: null, page: state.page })
      return { headline: 'End of feed', lines: ['next_cursor is null — the client stops paginating.'], trace: ['keyset seek returned 0 rows'] }
    }
    const last = page[page.length - 1]
    const nextCursor = after.length > size ? `cur_${last.score}_${last.id}` : null
    setState({ cursor: nextCursor, page: (state.page || 0) + 1 })
    return {
      headline: `Page ${(state.page || 0) + 1} · ${page.length} post(s)${nextCursor ? '' : ' · end of feed'}`,
      lines: [
        ...page.map(p => `${p.id} · score ${p.score}`),
        nextCursor ? `next_cursor: ${nextCursor}` : 'next_cursor: null',
        `Rows before this page: ${posts.length - after.length}`
      ],
      cells: page.map(p => ({ label: `${p.id} (${p.score})`, kind: 'ok' })),
      trace: [
        cur ? `WHERE (score, id) < (${cur.score}, '${cur.id}') ORDER BY score DESC, id DESC LIMIT ${size}` : `WHERE true ORDER BY score DESC, id DESC LIMIT ${size}`,
        'keyset seek via index (score DESC, id DESC) — O(log n + pageSize), independent of page depth',
        nextCursor ? `encode cursor ${nextCursor} (opaque to clients)` : 'no more rows — next_cursor = null'
      ]
    }
  }
}

/* 88 — Resumable Upload Service */
E['upload-chunks'] = {
  title: 'Resumable Upload Service',
  intro: 'Big files are split into fixed-size chunks that are uploaded independently. If a chunk fails, the client resumes by uploading only the missing chunks, then the server merges them, verifies the checksum and queues post-processing.',
  tryThis: ['Upload default 120 MB with chunks 3 and 4 dropping — 6/8 succeed.', 'Click Resume & merge — only the 2 failed chunks are retried.', 'Clear dropped to "": everything succeeds on the first pass.'],
  fields: [
    F('fileMB', 'File size (MB)', '120', { type: 'number' }),
    F('chunkMB', 'Chunk size (MB)', '16', { type: 'number' }),
    F('dropped', 'Chunks that fail first (indices)', '3, 4')
  ],
  actions: [{ label: 'Upload (with drop)', kind: 'primary' }, { label: 'Resume & merge' }],
  init: () => ({ uploaded: [], failed: [], merged: false, started: false }),
  run: ({ values, action, state, setState }) => {
    const fileMB = clamp(Math.round(Number(values.fileMB) || 0), 1, 10000)
    const chunkMB = clamp(Math.round(Number(values.chunkMB) || 0), 1, 1024)
    const total = Math.ceil(fileMB / chunkMB)
    const dropSet = new Set(nums(values.dropped).map(n => Math.floor(n)).filter(n => n >= 0 && n < total))
    const dropped = [...dropSet].sort((a, b) => a - b)
    const chunkSize = (i) => (i === total - 1 ? fileMB - chunkMB * (total - 1) : Math.min(chunkMB, fileMB))

    if (action === 'Resume & merge') {
      if (!state.started) return { headline: 'No upload in progress', lines: ['Click Upload (with drop) first.'], trace: ['[warn] uploadId missing'] }
      if (state.merged) return { headline: 'Upload already merged', lines: [`${total} chunk(s) verified · checksum matches`], trace: ['nothing left to resume'] }
      const recovered = state.failed || []
      const trace = [`GET /uploads/{id}/parts → missing indices [${recovered.join(', ') || 'none'}]`]
      recovered.forEach(i => trace.push(`PUT chunk ${i} (${chunkSize(i)} MB) → 200 etag matches`))
      trace.push(`POST /uploads/{id}/complete → merged ${total} chunks → ${fileMB} MB, sha256 verified`)
      trace.push('enqueued jobs: virus-scan → thumbnail → CDN purge')
      setState({ uploaded: Array.from({ length: total }, (_, i) => i), failed: [], merged: true, started: true })
      return {
        headline: `Resumed ${recovered.length} chunk(s) · merged ${total} chunks → ${fileMB} MB`,
        lines: [
          `Recovered: ${recovered.length ? recovered.map(i => `chunk ${i}`).join(', ') : 'none — upload was already complete'}`,
          'Checksum sha256 verified · file moved to object storage',
          'Post-processing queued: virus scan → thumbnail → CDN'
        ],
        cells: [{ label: `${total} chunks`, kind: 'ok' }, { label: `${fileMB} MB`, kind: 'ok' }, { label: 'queued', kind: 'hot' }],
        trace
      }
    }

    const uploaded = Array.from({ length: total }, (_, i) => i).filter(i => !dropSet.has(i))
    const trace = [`POST /uploads → uploadId=up_1 · partCount=${total} · chunkSize=${chunkMB} MB`]
    Array.from({ length: total }, (_, i) => i).slice(0, 12).forEach(i => trace.push(dropSet.has(i) ? `PUT chunk ${i} (${chunkSize(i)} MB) → [fail] 503 retry later` : `PUT chunk ${i} (${chunkSize(i)} MB) → [ok] 200 etag received`))
    if (total > 12) trace.push(`… ${total - 12} more chunks processed`)
    if (!dropped.length) {
      setState({ uploaded, failed: [], merged: true, started: true })
      trace.push(`POST /uploads/up_1/complete → merged ${total} chunks · sha256 verified`)
      return {
        headline: `All ${total} chunks uploaded · merged ${fileMB} MB`,
        lines: [`Every chunk part succeeded on the first attempt.`, 'Post-processing queued: virus scan → thumbnail → CDN'],
        cells: [{ label: `${total} chunks`, kind: 'ok' }, { label: 'merged', kind: 'ok' }],
        trace: trace.slice(-10)
      }
    }
    setState({ uploaded, failed: dropped, merged: false, started: true })
    trace.push(`upload paused: ${uploaded.length}/${total} chunks stored, retry indices [${dropped.join(', ')}]`)
    return {
      headline: `${uploaded.length}/${total} chunks stored · ${dropped.length} failed`,
      lines: [
        `Failed chunks: ${dropped.map(i => `#${i} (${chunkSize(i)} MB)`).join(', ')}`,
        `Resume needs to re-upload only ${dropped.length} of ${total} chunks (${Math.round(dropped.length / total * 100)}% of the work)`,
        'Client stores uploadId and resumes with the missing part list.'
      ],
      cells: Array.from({ length: Math.min(total, 14) }, (_, i) => ({ label: `#${i}`, kind: dropSet.has(i) ? 'hot' : 'ok' })),
      trace: trace.slice(-10)
    }
  }
}

/* 89 — Search Relevance Engine (BM25) */
const tokenize = (s) => String(s || '').toLowerCase().match(/[a-z0-9]+/g) || []

const bm25 = (docs, query, k1 = 1.2, b = 0.75) => {
  const terms = [...new Set(tokenize(query))]
  const tokenized = docs.map(d => tokenize(d))
  const N = docs.length
  const avgdl = tokenized.reduce((a, d) => a + d.length, 0) / Math.max(1, N)
  const df = {}
  for (const t of terms) df[t] = tokenized.filter(d => d.includes(t)).length
  const idf = {}
  for (const t of terms) idf[t] = Math.log(1 + (N - df[t] + 0.5) / (df[t] + 0.5))
  const rows = docs.map((doc, i) => {
    const d = tokenized[i], dl = d.length
    const parts = {}
    let score = 0
    for (const t of terms) {
      const tf = d.filter(w => w === t).length
      parts[t] = idf[t] * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / Math.max(1, avgdl)))
      score += parts[t]
    }
    const title = (doc.split(':')[0] || doc).trim()
    return { doc, title, score, parts, tf: Object.fromEntries(terms.map(t => [t, d.filter(w => w === t).length])), dl }
  }).sort((a, b2) => b2.score - a.score || a.title.localeCompare(b2.title))
  return { rows, terms, df, idf, avgdl, N }
}

E['search-rank'] = {
  title: 'Search Relevance Engine',
  intro: 'An inverted index maps each term to the documents that contain it. BM25 scores each match using term frequency, inverse document frequency and document length — rare terms count more, and stuffing a keyword cannot beat relevance forever.',
  tryThis: ['Rank "rate limit" across the default docs — rate-limiter content wins.', 'Explain the top match to see per-term BM25 contributions.', 'Search "redis cache" and see the caching doc rise.'],
  fields: [
    F('query', 'Search query', 'rate limit'),
    F('docs', 'Documents (title: body split by /)', 'Rate limiter design: rate limit per user with a token bucket / Rate limiting vs throttling: limit requests per key with sliding window / Caching patterns: cache aside, TTL and eviction / Rate my dinner: a recipe app for quick meals / Distributed rate limiting with Redis and Lua')
  ],
  actions: [{ label: 'Rank results', kind: 'primary' }, { label: 'Explain top match' }],
  run: ({ values, action }) => {
    const docs = String(values.docs || '').split('/').map(s => s.trim()).filter(Boolean)
    const query = String(values.query || '').trim()
    if (!docs.length || !query) return { headline: 'Enter a query and at least one document', lines: [], trace: ['[warn] empty search'] }
    const { rows, terms, df, idf, avgdl, N } = bm25(docs, query)
    if (action === 'Explain top match') {
      const top = rows[0]
      const contributions = terms.map(t => `${t}: idf ${idf[t].toFixed(2)} × tf ${top.tf[t]} → ${top.parts[t].toFixed(2)}`)
      return {
        headline: `Top match: ${top.title} · score ${top.score.toFixed(2)}`,
        lines: [
          ...contributions,
          `Doc length ${top.dl} tokens vs corpus average ${avgdl.toFixed(1)}`,
          `BM25: idf × (tf·(k1+1)) / (tf + k1·(1−b+b·dl/avgdl)) with k1=1.2, b=0.75`
        ],
        cells: terms.map(t => ({ label: `${t} ${top.tf[t]}×`, kind: top.tf[t] ? 'ok' : '' })),
        trace: [`df: ${terms.map(t => `"${t}" in ${df[t]}/${N} docs`).join(' · ')}`, `idf = ln(1 + (N − df + 0.5)/(df + 0.5))`, 'sum of per-term BM25 contributions = final score']
      }
    }
    const hits = rows.filter(r => r.score > 0).slice(0, 5)
    return {
      headline: hits.length ? `${hits.length} result(s) for "${query}"` : `No documents match "${query}"`,
      lines: [
        ...hits.map((r, i) => `${i + 1}. ${r.title} — ${r.score.toFixed(2)}`),
        !hits.length ? 'Try a broader query or add the term to a document.' : `Scored ${docs.length} docs with BM25 · k1=1.2, b=0.75`,
        hits.length ? `Top doc matched terms: ${terms.filter(t => rows[0].tf[t] > 0).join(', ') || 'none'}` : ''
      ].filter(Boolean),
      cells: hits.map(r => ({ label: `${r.title.slice(0, 16)} ${r.score.toFixed(1)}`, kind: 'ok' })),
      trace: [
        `tokenize query → [${terms.join(', ')}] · N=${N} docs · avgdl=${avgdl.toFixed(1)}`,
        ...terms.slice(0, 6).map(t => `idf("${t}") = ln(1 + (${N} − ${df[t]} + 0.5)/(${df[t]} + 0.5)) = ${idf[t].toFixed(2)}`),
        'rank descending by BM25 score; only score > 0 returned'
      ]
    }
  }
}

/* 90 — Agent Tool Router & Guardrails */
const SYNONYMS = {
  lookup: ['lookup', 'find', 'check', 'status', 'where', 'search', 'get', 'order'],
  order: ['order', 'purchase', 'item', 'receipt', 'package'],
  refund: ['refund', 'money', 'chargeback', 'reimburse', 'return', 'damaged', 'broken'],
  send: ['send', 'email', 'notify', 'message', 'reply', 'mail'],
  email: ['email', 'mail', 'message', 'receipt', 'confirm'],
  delete: ['delete', 'remove', 'erase', 'close', 'cancel', 'wipe'],
  account: ['account', 'user', 'profile', 'login'],
  cancel: ['cancel', 'stop', 'abort', 'void']
}

const parseTools = (text) => String(text || '').split('/').map(s => s.trim()).filter(Boolean).map(seg => {
  const [name, risk] = seg.split(':')
  return { name: (name || '').trim(), risk: (risk || 'read').trim().toLowerCase() }
}).filter(t => t.name)

const scoreTool = (tool, tokens) => {
  const words = tool.name.split('_').filter(Boolean)
  let score = 0
  for (const w of words) {
    const syn = SYNONYMS[w] || [w]
    for (const tok of tokens) if (syn.includes(tok)) score += w === tok ? 2 : 1
  }
  return score
}

E['tool-router'] = {
  title: 'Agent Tool Router & Guardrails',
  intro: 'Before an LLM can act, a router picks the right tool from the user request, then guardrails check the allowlist, validate arguments and require confirmation for write actions. Dangerous tools are blocked outright — no side effects without human approval.',
  tryThis: ['Route the default refund request → refund_order with guarded args.', 'Try "check status of order 77" → lookup_order (read-only, no confirmation).', 'Click Block dangerous tool — delete_account is refused by policy.'],
  fields: [
    F('request', 'User request', 'Refund order 1042 for a damaged item'),
    F('tools', 'Tools (name:risk split by /)', 'lookup_order:read / refund_order:write / send_email:write / delete_account:danger'),
    F('allowlist', 'Allowed tools (comma separated)', 'lookup_order, refund_order, send_email')
  ],
  actions: [{ label: 'Route request', kind: 'primary' }, { label: 'Block dangerous tool' }],
  run: ({ values, action }) => {
    const tools = parseTools(values.tools)
    const request = String(values.request || '').trim()
    const allow = String(values.allowlist || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
    if (!tools.length) return { headline: 'Define at least one tool', lines: [], trace: ['[warn] no tools available'] }

    if (action === 'Block dangerous tool') {
      const danger = tools.find(t => t.risk === 'danger') || tools.find(t => !allow.includes(t.name.toLowerCase()))
      const name = danger ? danger.name : 'delete_account'
      const safe = tools.find(t => t.risk === 'read' && allow.includes(t.name.toLowerCase()))
      return {
        headline: `[blocked] ${name} blocked by guardrail`,
        lines: [
          `Agent proposed tool: ${name} (risk tier: ${danger ? danger.risk : 'danger'})`,
          'Danger-tier tools can never run autonomously; non-allowlisted tools are rejected before schema validation.',
          safe ? `Safe fallback: route through ${safe.name} (read-only) or ask the user to confirm in the admin console.` : 'Safe fallback: return a refusal asking the user to contact support.'
        ],
        cells: [{ label: name, kind: 'hot' }, { label: 'no side effect', kind: 'hot' }],
        trace: [`proposed: ${name}`, 'policy: risk tier = danger / allowlist miss → deny', 'audit log written · 0 mutations executed']
      }
    }

    const tokens = tokenize(request)
    if (!tokens.length) return { headline: 'Enter a request for the agent', lines: [], trace: ['[warn] empty request'] }
    const scored = tools.map((t, i) => ({ ...t, score: scoreTool(t, tokens), i })).sort((a, b) => b.score - a.score || a.i - b.i)
    const best = scored[0]
    const scoreLine = scored.map(t => `${t.name}:${t.score}`).join(' · ')
    const trace = [`tokenize request → [${tokens.join(', ')}]`, `tool scores → ${scoreLine}`]
    if (!best || best.score === 0) {
      return {
        headline: 'No tool matched · ask a clarifying question',
        lines: [`None of the available tools fit this request.`, `Available: ${tools.map(t => `${t.name} (${t.risk})`).join(', ')}`],
        trace: [...trace, 'fallback: respond with a clarifying question instead of guessing a tool']
      }
    }
    const allowed = allow.includes(best.name.toLowerCase())
    trace.push(`selected ${best.name} (score ${best.score}, risk ${best.risk})`)
    trace.push(`policy: allowlist ${allowed ? '✓' : '✗'} · risk tier ${best.risk}`)
    if (!allowed) {
      return {
        headline: `[blocked] ${best.name} is not on the allowlist`,
        lines: [
          `Best match ${best.name} (${best.risk}) is outside allowed tools: ${allow.join(', ') || 'none'}`,
          'The agent must refuse or propose an allowed alternative instead of executing.'
        ],
        cells: scored.map(t => ({ label: `${t.name} ${t.score}`, kind: t === best ? 'hot' : '' })),
        trace
      }
    }
    if (best.risk === 'danger') {
      return {
        headline: `[blocked] ${best.name} needs human approval`,
        lines: ['Danger-tier tools are never executed autonomously.', 'Escalate to a human with the proposed arguments and an audit entry.'],
        cells: [{ label: best.name, kind: 'hot' }],
        trace: [...trace, 'approval required — execution paused']
      }
    }

    const orderMatch = /\b(?:order|#)\s*#?(\d{2,})\b/i.exec(request)
    const args = {}
    if (best.name.includes('order')) args.order_id = orderMatch ? orderMatch[1] : '1042'
    if (best.name.includes('refund')) args.reason = /damaged|broken|defect/i.test(request) ? 'damaged' : 'customer_request'
    if (best.name.includes('email')) args.template = /refund/i.test(request) ? 'refund_confirmation' : 'status_update'
    if (!Object.keys(args).length) args.query = request.slice(0, 40)
    const valid = !best.name.includes('order') || orderMatch || best.name.includes('lookup')
    trace.push(valid ? 'schema validation ✓ · required args present' : 'schema validation ✗ · missing order id')
    trace.push(best.risk === 'write' ? 'guardrail: write action requires explicit user confirmation' : 'guardrail: read-only action executes immediately')
    trace.push(`audit log: request → ${best.name} · risk ${best.risk}`)
    if (!valid) {
      return {
        headline: `[need-args] ${best.name} needs an order id`,
        lines: ['Ask the user for the order number before calling the tool.', `Parsed so far: ${JSON.stringify(args)}`],
        trace
      }
    }
    return {
      headline: `Routed to ${best.name} (${best.risk})${best.risk === 'write' ? ' · awaiting confirmation' : ' · executed'}`,
      lines: [
        `Arguments: ${JSON.stringify(args)}`,
        best.risk === 'write' ? 'Guardrail: show a confirmation summary before executing the write.' : 'Guardrail: read-only tool executed immediately.',
        `Audit log: request → ${best.name} · risk ${best.risk} · allowlisted`,
        `Runners-up: ${scored.slice(1, 3).map(t => `${t.name} ${t.score}`).join(', ')}`
      ],
      cells: [{ label: best.name, kind: best.risk === 'write' ? 'hot' : 'ok' }, { label: best.risk }, { label: 'audited', kind: 'ok' }],
      trace
    }
  }
}

export const JOB_ENGINES = E
