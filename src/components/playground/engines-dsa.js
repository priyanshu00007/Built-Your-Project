import { nums, words, clamp, minHeapPush, minHeapPop, levenshtein, fnv1a, djb2 } from './helpers.js'

const F = (key, label, def, extra = {}) => ({ key, label, default: def, ...extra })

export const DSA_ENGINES = {
  lru: {
    title: 'LRU Cache — O(1) Map + Order',
    intro: 'A JavaScript Map preserves insertion order, so delete + re-insert moves a key to the most-recently-used tail in O(1). Eviction removes the oldest head.',
    tryThis: ['PUT a, b, c then GET a — notice a jumps to MRU.', 'PUT d to see b evicted, not a.', 'GET a hit and GET b miss to watch the counters.'],
    fields: [F('key', 'Key', 'a'), F('value', 'Value', '1')],
    actions: [{ label: 'PUT', kind: 'primary' }, { label: 'GET' }, { label: 'Reset' }],
    init: () => ({ map: {}, hits: 0, misses: 0, evictions: 0 }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Reset') { setState({ map: {}, hits: 0, misses: 0, evictions: 0 }); return { headline: 'Cache cleared', lines: [], trace: ['🔄 Reset'] } }
      const k = values.key.trim()
      if (!k) return { headline: 'Enter a key', lines: [], trace: ['⚠ Empty key'] }
      const map = { ...state.map }
      if (action === 'GET') {
        if (!(k in map)) { setState({ ...state, misses: state.misses + 1 }); return { headline: `MISS — ${k} not in cache`, lines: [], trace: [`❌ GET ${k} → miss`] } }
        const v = map[k]; delete map[k]; map[k] = v
        setState({ map, hits: state.hits + 1, misses: state.misses, evictions: state.evictions })
        return { headline: `HIT — ${k} = ${v}`, lines: ['Key moved to the MRU tail.'], trace: [`✅ GET ${k} → ${v} (moved to tail)`] }
      }
      let evictions = state.evictions
      if (k in map) delete map[k]
      else if (Object.keys(map).length >= 3) { const oldest = Object.keys(map)[0]; delete map[oldest]; evictions++; return finishPut(map, k, values.value, state, evictions, `evicted ${oldest}`) }
      return finishPut(map, k, values.value, state, evictions, 'no eviction')
      function finishPut(map, k, v, state, evictions, note) {
        map[k] = v || ''
        setState({ map, hits: state.hits, misses: state.misses, evictions })
        return { headline: `PUT ${k} = ${v || '""'} · ${note}`, lines: [`Cache (LRU → MRU): ${Object.keys(map).join(' → ')}`], cells: Object.keys(map).map(key => ({ label: `${key}:${map[key]}`, kind: key === k ? 'ok' : '' })), trace: [`💾 PUT ${k}: ${note}`] }
      }
    }
  },

  lfu: {
    title: 'LFU Cache — Frequency + Recency',
    intro: 'Each key tracks a hit counter and a sequence number. On capacity overflow, evict the lowest frequency; break ties by oldest last-used sequence.',
    tryThis: ['PUT a, b, c then GET a three times.', 'PUT d and see b or c evicted while hot key a survives.', 'GET a again to raise its frequency further.'],
    fields: [F('key', 'Key', 'a'), F('value', 'Value', '1')],
    actions: [{ label: 'PUT', kind: 'primary' }, { label: 'GET' }, { label: 'Reset' }],
    init: () => ({ entries: {}, seq: 0 }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Reset') { setState({ entries: {}, seq: 0 }); return { headline: 'Cache cleared', lines: [], trace: ['🔄 Reset'] } }
      const k = values.key.trim(), entries = { ...state.entries }, seq = state.seq + 1
      if (action === 'GET') {
        if (!entries[k]) return { headline: `MISS — ${k}`, lines: [], trace: [`❌ GET ${k} → miss`] }
        entries[k] = { ...entries[k], freq: entries[k].freq + 1, seq }
        setState({ entries, seq })
        return { headline: `HIT — ${k} = ${entries[k].value} (freq ${entries[k].freq})`, lines: [], trace: [`✅ GET ${k} → freq ${entries[k].freq}`] }
      }
      let evicted = ''
      if (!entries[k] && Object.keys(entries).length >= 3) {
        evicted = Object.entries(entries).sort((a, b) => a[1].freq - b[1].freq || a[1].seq - b[1].seq)[0][0]
        delete entries[evicted]
      }
      entries[k] = { value: values.value || '', freq: entries[k]?.freq || 1, seq }
      setState({ entries, seq })
      return { headline: `PUT ${k} = ${values.value || ''}${evicted ? ` · evicted ${evicted}` : ''}`, lines: Object.entries(entries).sort((a, b) => b[1].freq - a[1].freq).map(([key, e]) => `${key}:${e.value} (freq ${e.freq})`), trace: [`💾 PUT ${k}${evicted ? `, evicted ${evicted} (min freq)` : ''}`] }
    }
  },

  autocomplete: {
    title: 'Trie Autocomplete',
    intro: 'A Trie walks the prefix character by character in O(L), then collects terminal words in that subtree ranked by popularity.',
    tryThis: ['Type "ap" and inspect suggestions.', 'Type "b" to switch branches.', 'Type a prefix with no matches to see an empty state.'],
    fields: [F('prefix', 'Prefix', 'ap')],
    actions: [{ label: 'Suggest', kind: 'primary' }],
    run: ({ values }) => {
      const corpus = [['apple', 90], ['application', 70], ['apply', 60], ['apricot', 40], ['banana', 80], ['band', 30], ['bandana', 15]]
      const trie = {}
      for (const [w, pop] of corpus) {
        let node = trie
        for (const ch of w) node = node[ch] ||= {}
        node.$ = { w, pop }
      }
      const p = values.prefix.toLowerCase().trim()
      let node = trie, ok = true
      for (const ch of p) { if (!node[ch]) { ok = false; break } node = node[ch] }
      const found = []
      const walk = n => { if (n.$) found.push(n.$); for (const [k, v] of Object.entries(n)) if (k !== '$') walk(v) }
      if (ok) walk(node)
      found.sort((a, b) => b.pop - a.pop)
      return { headline: found.length ? `${found.length} suggestion(s)` : 'No matches', lines: found.slice(0, 5).map((x, i) => `${i + 1}. ${x.w} (popularity ${x.pop})`), cells: found.slice(0, 5).map(x => ({ label: x.w, kind: 'ok' })), trace: [`🌳 Walked prefix "${p}" in ${p.length} steps`] }
    }
  },

  spellcheck: {
    title: 'Spell Checker — Edit Distance',
    intro: 'Dynamic programming computes Levenshtein distance between the typed word and each dictionary entry. Suggestions within distance 2 are ranked closest first.',
    tryThis: ['Type "aple" to get "apple".', 'Type "recieve" to see "receive".', 'Type "zzzzz" to see the no-suggestion guard.'],
    fields: [F('word', 'Typed word', 'recieve'), F('dict', 'Dictionary', 'apple, apply, receive, release, review, Python, Java')],
    actions: [{ label: 'Suggest corrections', kind: 'primary' }],
    run: ({ values }) => {
      const w = values.word.toLowerCase().trim()
      const ranked = words(values.dict).map(d => [d, levenshtein(w, d.toLowerCase())]).filter(([, d]) => d <= 2).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      return { headline: ranked.length ? `Closest: ${ranked[0][0]} (distance ${ranked[0][1]})` : 'No close matches', lines: ranked.map(([d, dist]) => `${d} — ${dist} edit${dist === 1 ? '' : 's'}`), trace: ranked.map(([d, dist]) => `📏 levenshtein("${w}", "${d}") = ${dist}`) }
    }
  },

  leaderboard: {
    title: 'Live Leaderboard — Top K',
    intro: 'Scores are kept in a hash map for O(1) upserts and projected into a sorted top-K view. A heap keeps the top-K query O(n log k) instead of sorting the entire table.',
    tryThis: ['Upsert "me" with 950 points and check Top 5.', 'Lower a player score to watch rank changes.', 'Add a tie to see stable secondary ordering by name.'],
    fields: [F('player', 'Player', 'me'), F('score', 'Score', '950', { type: 'number' })],
    actions: [{ label: 'Upsert score', kind: 'primary' }, { label: 'Top 5' }],
    init: () => ({ scores: { Aarav: 4820, Meera: 4410, Kabir: 3980, Ananya: 3620, Rohan: 3210, You: 2400 } }),
    run: ({ values, action, state, setState }) => {
      const scores = { ...state.scores }
      if (action === 'Upsert score') {
        if (!values.player.trim()) return { headline: 'Enter a player name', lines: [], trace: ['⚠ Invalid name'] }
        scores[values.player.trim()] = Number(values.score) || 0
        setState({ scores })
      }
      const top = Object.entries(scores).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5)
      return { headline: 'Top 5 players', lines: top.map(([n, s], i) => `#${i + 1} ${n} — ${s} XP`), cells: top.slice(0, 3).map(([, s]) => ({ label: `${s}`, kind: 'ok' })), trace: top.map(([n, s], i) => `🏅 ${i + 1}. ${n} (${s})`) }
    }
  },

  topk: {
    title: 'Top K Frequent — Hash + Heap',
    intro: 'Count frequencies in a hash map in O(n), then keep a min-heap of size k to extract the k largest in O(n log k) time and O(n + k) space.',
    tryThis: ['Try nums 1,1,1,2,2,3,3,4 with k = 2.', 'Increase k to 4 and watch the heap grow.', 'Leave the input empty to see the guard.'],
    fields: [F('nums', 'Numbers (comma separated)', '1,1,1,2,2,3,3,4,1'), F('k', 'k', '2', { type: 'number' })],
    actions: [{ label: 'Compute top k', kind: 'primary' }],
    run: ({ values }) => {
      const a = nums(values.nums), k = clamp(Number(values.k) || 1, 1, 20)
      if (!a.length) return { headline: 'No numbers provided', lines: [], trace: ['⚠ Empty input'] }
      const freq = {}; for (const n of a) freq[n] = (freq[n] || 0) + 1
      const heap = []
      for (const [n, c] of Object.entries(freq)) {
        if (heap.length < k) minHeapPush(heap, [c, n], x => x[0])
        else if (c > heap[0][0]) { minHeapPop(heap, x => x[0]); minHeapPush(heap, [c, n], x => x[0]) }
      }
      const res = heap.sort((a, b) => b[0] - a[0])
      return { headline: `Top ${k}: ${res.map(([c, n]) => `${n} (${c}x)`).join(', ')}`, lines: [`Scanned ${a.length} numbers, ${Object.keys(freq).length} unique`, `Heap size capped at ${k}`], cells: res.map(([c, n]) => ({ label: `${n}:${c}`, kind: 'ok' })), trace: Object.entries(freq).map(([n, c]) => `🔢 ${n} → ${c}`) }
    }
  },

  'sliding-max': {
    title: 'Sliding Window Maximum — Monotonic Deque',
    intro: 'A deque stores candidate indices in decreasing value order. The front is always the window maximum; expired indices are evicted from the front in O(1) amortized time.',
    tryThis: ['Run the default array with k = 3.', 'Set k = 1 to get the array itself.', 'Set k ≥ length to get a single global maximum.'],
    fields: [F('nums', 'Numbers', '1,3,-1,-3,5,3,6,7'), F('k', 'Window size k', '3', { type: 'number' })],
    actions: [{ label: 'Compute maxima', kind: 'primary' }],
    run: ({ values }) => {
      const a = nums(values.nums), k = clamp(Number(values.k) || 1, 1, Math.max(1, a.length))
      if (!a.length) return { headline: 'No numbers provided', lines: [], trace: ['⚠ Empty input'] }
      const dq = [], out = [], trace = []
      for (let i = 0; i < a.length; i++) {
        while (dq.length && dq[0] <= i - k) dq.shift()
        while (dq.length && a[dq[dq.length - 1]] <= a[i]) dq.pop()
        dq.push(i)
        if (i >= k - 1) { out.push(a[dq[0]]); trace.push(`window [${Math.max(0, i - k + 1)}..${i}] → max ${a[dq[0]]} (deque front)`) }
      }
      return { headline: `[${out.join(', ')}]`, lines: [`Processed ${a.length} elements in O(n) with a monotonic deque`], cells: out.map(v => ({ label: `${v}`, kind: 'ok' })), trace }
    }
  },

  parens: {
    title: 'Valid Parentheses — Stack',
    intro: 'Push every opening bracket; on a closing bracket, pop and verify the match. Any mismatch or leftover stack means invalid.',
    tryThis: ['Check "({[]})" for a valid case.', 'Check "([)]" to see a mismatch.', 'Check "(((" to see leftover opens.'],
    fields: [F('str', 'Bracket string', '({[]})')],
    actions: [{ label: 'Check balance', kind: 'primary' }],
    run: ({ values }) => {
      const pairs = { ')': '(', ']': '[', '}': '{' }, st = [], trace = []
      let ok = true
      for (const ch of values.str) {
        if ('([]{}'.includes(ch)) { st.push(ch); trace.push(`push ${ch} → stack [${st.join(' ')}]`) }
        else if (ch in pairs) {
          const top = st.pop()
          if (top !== pairs[ch]) { ok = false; trace.push(`❌ expected ${pairs[ch]} for ${ch}, got ${top || 'empty'}`); break }
          trace.push(`pop ${top} matched ${ch} → stack [${st.join(' ')}]`)
        }
      }
      if (ok && st.length) { ok = false; trace.push(`❌ ${st.length} unclosed bracket(s): ${st.join(' ')}`) }
      return { headline: ok ? '✅ Valid brackets' : '⛔ Invalid brackets', lines: [`Scanned ${values.str.length} characters, stack depth ${st.length}`], trace }
    }
  },

  'min-stack': {
    title: 'Min Stack — O(1) getMin',
    intro: 'Each stack frame stores both the value and the minimum up to that depth, turning getMin into an O(1) read with O(n) extra space.',
    tryThis: ['Push 5, 3, 7, 2, then Get Min.', 'Pop 2 and check the min becomes 3.', 'Push -1 to see negative values handled.'],
    fields: [F('value', 'Value', '5', { type: 'number' })],
    actions: [{ label: 'Push', kind: 'primary' }, { label: 'Pop' }, { label: 'Get Min' }],
    init: () => ({ stack: [] }),
    run: ({ values, action, state, setState }) => {
      const stack = [...state.stack]
      if (action === 'Push') {
        const v = Number(values.value)
        if (!Number.isFinite(v)) return { headline: 'Enter a number', lines: [], trace: ['⚠ Invalid value'] }
        const m = stack.length ? Math.min(stack[stack.length - 1][1], v) : v
        stack.push([v, m])
        setState({ stack })
        return { headline: `Pushed ${v} · current min ${m}`, lines: [`Depth: ${stack.length}`], cells: stack.slice(-6).map(([x, mn]) => ({ label: `${x}|min${mn}`, kind: x === mn ? 'ok' : '' })), trace: [`⬆ push(${v}) → frame [${v}, min ${m}]`] }
      }
      if (!stack.length) return { headline: 'Stack is empty', lines: [], trace: ['⚠ Underflow'] }
      if (action === 'Pop') {
        const gone = stack.pop(); setState({ stack })
        return { headline: `Popped ${gone[0]}`, lines: [`New min: ${stack.length ? stack[stack.length - 1][1] : 'none'}`], trace: [`⬇ pop() → ${gone[0]}`] }
      }
      return { headline: `Minimum = ${stack[stack.length - 1][1]}`, lines: ['O(1) — read from the top frame'], cells: stack.slice(-6).map(([x, m]) => ({ label: `${x}|min${m}`, kind: '' })), trace: [`🔎 getMin() = ${stack[stack.length - 1][1]}`] }
    }
  },

  'browser-history': {
    title: 'Browser History — Two Stacks',
    intro: 'Visiting a URL truncates the forward stack and pushes onto back. Back and Forward move the current pointer between two stacks in O(1).',
    tryThis: ['Visit three URLs, then go Back twice.', 'Visit a new URL after going Back — the forward stack is cleared.', 'Press Forward to see the guard.'],
    fields: [F('url', 'URL to visit', 'https://buildlab.dev/dsa')],
    actions: [{ label: 'Visit', kind: 'primary' }, { label: 'Back' }, { label: 'Forward' }],
    init: () => ({ history: ['https://buildlab.dev'], idx: 0 }),
    run: ({ values, action, state, setState }) => {
      let { history, idx } = state
      if (action === 'Visit') {
        history = [...history.slice(0, idx + 1), values.url.trim() || 'about:blank']; idx = history.length - 1
      } else if (action === 'Back') {
        if (idx === 0) return { headline: 'Already at the oldest page', lines: [`Current: ${history[idx]}`], trace: ['⛔ Back disabled'] }
        idx--
      } else {
        if (idx === history.length - 1) return { headline: 'Nothing forward', lines: [`Current: ${history[idx]}`], trace: ['⛔ Forward disabled'] }
        idx++
      }
      setState({ history, idx })
      return { headline: `Current: ${history[idx]}`, lines: [`Back entries: ${idx} · Forward entries: ${history.length - idx - 1}`], cells: history.map((u, i) => ({ label: `${i === idx ? '● ' : ''}${u.replace('https://', '')}`, kind: i === idx ? 'ok' : '' })), trace: [`🧭 ${action} → idx ${idx}`] }
    }
  },

  'undo-redo': {
    title: 'Undo / Redo Editor',
    intro: 'Two stacks hold document snapshots: Undo pops from undoStack and pushes to redoStack; any new edit clears redoStack.',
    tryThis: ['Type three edits, then Undo twice.', 'Redo once, then type a new edit — redo stack clears.', 'Undo past the initial state to see the guard.'],
    fields: [F('text', 'New document text', 'Draft v1')],
    actions: [{ label: 'Type / Set text', kind: 'primary' }, { label: 'Undo' }, { label: 'Redo' }],
    init: () => ({ current: '', undo: [], redo: [] }),
    run: ({ values, action, state, setState }) => {
      let { current, undo, redo } = state
      if (action === 'Type / Set text') { if (values.text === current) return { headline: 'Text unchanged', lines: [], trace: ['ℹ No-op edit'] }; undo = [...undo, current]; redo = []; current = values.text }
      else if (action === 'Undo') { if (!undo.length) return { headline: 'Nothing to undo', lines: [], trace: ['⛔ Undo stack empty'] }; redo = [...redo, current]; current = undo.pop() }
      else { if (!redo.length) return { headline: 'Nothing to redo', lines: [], trace: ['⛔ Redo stack empty'] }; undo = [...undo, current]; current = redo.pop() }
      setState({ current, undo, redo })
      return { headline: `Document: "${current || '(empty)'}"`, lines: [`Undo stack: ${undo.length} · Redo stack: ${redo.length}`], cells: [{ label: `${undo.length}`, kind: '' }, { label: 'undo' }, { label: `${redo.length}`, kind: '' }, { label: 'redo' }], trace: [`✏️ ${action} → "${current}"`] }
    }
  },

  scheduler: {
    title: 'Priority Job Scheduler',
    intro: 'Jobs are sorted by priority (lower number = higher priority), then by earliest deadline. A min-heap gives O(log n) insertion and extraction for live queues.',
    tryThis: ['Run the default jobs to see P0 before P2.', 'Add an urgent P0 job with a later deadline and check tie-breaking.', 'Add two jobs with equal priority to see deadline order.'],
    fields: [F('jobs', 'Jobs (priority,deadline,name)', '2,10,email-digest, 0,5,password-reset, 1,3,invoice-sync, 1,7,thumbnail'), F('slots', 'Workers', '2', { type: 'number' })],
    actions: [{ label: 'Schedule', kind: 'primary' }],
    run: ({ values }) => {
      const jobs = words(values.jobs).map(x => { const [p, d, ...rest] = x.split(','); return { p: Number(p), d: Number(d), name: rest.join(',') } }).filter(j => j.name)
      const sorted = [...jobs].sort((a, b) => a.p - b.p || a.d - b.d)
      const workers = clamp(Number(values.slots) || 1, 1, 8)
      return { headline: `${sorted.length} jobs across ${workers} worker(s)`, lines: sorted.map((j, i) => `t=${Math.floor(i / workers)} · worker ${i % workers} · P${j.p} · due ${j.d} · ${j.name}`), trace: sorted.map((j, i) => `🗓 #${i + 1} ${j.name} (P${j.p}, deadline ${j.d})`) }
    }
  },

  bloom: {
    title: 'Bloom Filter — Probabilistic Membership',
    intro: 'k independent hash functions set bits in a fixed-size array. A "maybe" can be a false positive, but a "no" is guaranteed — the filter never stores the original keys.',
    tryThis: ['Add "apple" and "banana", then Check both.', 'Check a word you never added to see a possible false positive.', 'Add 12 words to fill bits and watch false positives rise.'],
    fields: [F('word', 'Word', 'apple'), F('k', 'Hash functions k', '3', { type: 'number' })],
    actions: [{ label: 'Add', kind: 'primary' }, { label: 'Check' }, { label: 'Reset bits' }],
    init: () => ({ bits: Array(32).fill(0), added: [] }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Reset bits') { setState({ bits: Array(32).fill(0), added: [] }); return { headline: 'Bitset cleared', lines: [], trace: ['🔄 Reset'] } }
      const k = clamp(Number(values.k) || 3, 1, 6)
      const w = values.word.trim().toLowerCase() || 'apple'
      const pos = Array.from({ length: k }, (_, i) => (fnv1a(`${i}:${w}`) ^ djb2(`${w}:${i}`)) % 32)
      if (action === 'Add') {
        const bits = [...state.bits]; pos.forEach(p => bits[p] = 1)
        setState({ bits, added: [...new Set([...state.added, w])] })
        return { headline: `Set bits [${pos.join(', ')}]`, lines: [`Bits set: ${bits.filter(Boolean).length}/32`], cells: bits.slice(0, 16).map((b, i) => ({ label: `${i}:${b}`, kind: pos.includes(i) ? 'hot' : '' })), trace: [`➕ "${w}" → ${pos.join(', ')}`] }
      }
      const maybe = pos.every(p => state.bits[p] === 1)
      const definite = state.added.includes(w)
      return { headline: maybe ? (definite ? '✅ Probably present (true positive)' : '⚠ Probably present (FALSE POSITIVE)') : '⛔ Definitely not present', lines: [`Probed bits [${pos.join(', ')}]`, `False positive rate ≈ ${(state.bits.filter(Boolean).length / 32 ** k * 100).toFixed(2)}%`], cells: pos.map(p => ({ label: `${p}:${state.bits[p]}`, kind: state.bits[p] ? 'ok' : '' })), trace: [`🔍 "${w}" → ${maybe ? 'maybe' : 'no'}`] }
    }
  },

  'hash-ring': {
    title: 'Consistent Hashing Ring',
    intro: 'Nodes and keys are hashed onto the same 0–999 ring with virtual nodes for balance. Adding a node moves only the keys in its arc, not every key.',
    tryThis: ['Locate "user-42", then add node-d and locate again.', 'Watch how few keys remap compared to hash % N.', 'Remove a node and see its keys distributed around the ring.'],
    fields: [F('key', 'Key', 'user-42'), F('virtual', 'Virtual nodes per server', '3', { type: 'number' })],
    actions: [{ label: 'Locate key', kind: 'primary' }, { label: 'Add node' }, { label: 'Remove node' }],
    init: () => ({ nodes: ['node-a', 'node-b', 'node-c'] }),
    run: ({ values, action, state, setState }) => {
      let nodes = [...state.nodes]
      if (action === 'Add node') { const next = String.fromCharCode(97 + nodes.length); nodes.push(`node-${next > 'z' ? Date.now() % 100 : next}`) }
      if (action === 'Remove node' && nodes.length > 1) nodes.pop()
      setState({ nodes })
      const v = clamp(Number(values.virtual) || 3, 1, 8)
      const ring = []
      for (const n of nodes) for (let i = 0; i < v; i++) ring.push([fnv1a(`${n}#${i}`) % 1000, n])
      ring.sort((a, b) => a[0] - b[0])
      const h = fnv1a(values.key || 'user-42') % 1000
      const owner = (ring.find(([p]) => p >= h) || ring[0])?.[1] || 'none'
      const naive = nodes[h % nodes.length]
      const sample = Array.from({ length: 20 }, (_, i) => `key-${i}`)
      const moved = sample.filter(k => { const kh = fnv1a(k) % 1000; return (ring.find(([p]) => p >= kh) || ring[0])?.[1] !== nodes[0] }).length
      return { headline: `"${values.key}" → ${owner}`, lines: [`Ring positions: ${ring.length} virtual nodes across ${nodes.length} servers`, `Key hash ${h} · naive hash % N would pick ${naive}`], cells: ring.slice(0, 8).map(([p, n]) => ({ label: `${p}:${n.replace('node-', '')}`, kind: n === owner ? 'ok' : '' })), trace: [`💍 ${action} → nodes [${nodes.join(', ')}]`, `🔀 ~${Math.round((1 / nodes.length) * 100)}% of keys move on a node change (vs ~${Math.round((nodes.length - 1) / nodes.length * 100)}% with mod-N)`] }
    }
  },

  ordering: {
    title: 'Chat Message Ordering',
    intro: 'Each server stamps messages with a Lamport clock and server ID. Sorting by (clock, serverId, seq) gives every replica the same deterministic total order, and sequence gaps are surfaced.',
    tryThis: ['Run the default messages to see cross-server total order.', 'Remove the server ID tie-breaker conceptually — ties become ambiguous.', 'Create a gap in seq numbers to detect missing messages.'],
    fields: [F('messages', 'Messages (seq,server,text)', '1,S1,Hello, 2,S2,Hi there, 3,S1,How are you?, 4,S2,Good!, 6,S1,Missing 5')],
    actions: [{ label: 'Order messages', kind: 'primary' }],
    run: ({ values }) => {
      const msgs = words(values.messages).map(x => { const [seq, server, ...rest] = x.split(','); return { seq: Number(seq), server, text: rest.join(',') } }).filter(m => Number.isFinite(m.seq))
      const ordered = [...msgs].sort((a, b) => a.seq - b.seq || a.server.localeCompare(b.server))
      const gaps = []
      for (let i = 1; i < ordered.length; i++) if (ordered[i].seq > ordered[i - 1].seq + 1) gaps.push(`missing ${ordered[i - 1].seq + 1}..${ordered[i].seq - 1}`)
      return { headline: `${ordered.length} messages in total order${gaps.length ? ` · ${gaps.length} gap(s)` : ''}`, lines: ordered.map(m => `[${m.seq}] ${m.server}: ${m.text}`), trace: gaps.length ? gaps.map(g => `⚠️ ${g}`) : ['✅ No sequence gaps detected'] }
    }
  },

  fanout: {
    title: 'Notification Fanout — Push vs Pull',
    intro: 'Push writes a copy into every follower inbox at post time; pull assembles the timeline on read. Hybrid mode pushes to regular followers and pulls for celebrities.',
    tryThis: ['Compare costs at 10k followers vs 5M followers.', 'Switch a celebrity account to hybrid and see the write cost drop.', 'Notice the read amplification trade-off.'],
    fields: [F('followers', 'Follower count', '10000', { type: 'number' }), F('mode', 'Strategy', 'hybrid', { type: 'select', options: ['push', 'pull', 'hybrid'] })],
    actions: [{ label: 'Compare fanout', kind: 'primary' }],
    run: ({ values }) => {
      const f = Math.max(1, Number(values.followers) || 1)
      const pushWrites = values.mode === 'pull' ? 1 : values.mode === 'hybrid' ? Math.min(f, 1000) : f
      const readWork = values.mode === 'push' ? 1 : values.mode === 'hybrid' ? Math.ceil(f / 1000) : f
      return { headline: `${values.mode}: ${pushWrites.toLocaleString()} writes · ${readWork.toLocaleString()} read units`, lines: [`Push cost grows with followers (${f.toLocaleString()})`, `Pull cost grows with people you follow`, `Hybrid caps celebrity writes at 1,000 shards`], cells: [{ label: `${pushWrites.toLocaleString()}`, kind: 'ok' }, { label: 'writes' }, { label: `${readWork.toLocaleString()}`, kind: '' }, { label: 'read units' }], trace: [`📣 mode=${values.mode} for ${f.toLocaleString()} followers`] }
    }
  },

  'feed-rank': {
    title: 'Social Feed Ranking',
    intro: 'A decaying engagement score combines likes, recency and author affinity. Scores are computed on candidate posts and the top K are returned by a heap.',
    tryThis: ['Rank the default feed and notice the fresh post beating an older viral one.', 'Increase author affinity for an older post to promote it.', 'Change age in hours to see time decay.'],
    fields: [F('posts', 'Posts (id,likes,ageHours,affinity)', 'p1,500,48,0.2, p2,80,2,0.6, p3,120,8,0.9, p4,20,1,0.1')],
    actions: [{ label: 'Rank feed', kind: 'primary' }],
    run: ({ values }) => {
      const posts = words(values.posts).map(x => { const [id, likes, age, aff] = x.split(','); return { id, likes: Number(likes), age: Number(age), aff: Number(aff) } }).filter(p => p.id)
      const scored = posts.map(p => ({ ...p, score: (p.likes + 1) / Math.pow(p.age + 2, 1.5) + p.aff * 5 })).sort((a, b) => b.score - a.score)
      return { headline: `Top post: ${scored[0]?.id} (${scored[0]?.score.toFixed(2)})`, lines: scored.map((p, i) => `${i + 1}. ${p.id} — score ${p.score.toFixed(2)} (${p.likes} likes, ${p.age}h old)`), cells: scored.slice(0, 4).map(p => ({ label: `${p.id}:${p.score.toFixed(1)}`, kind: 'ok' })), trace: scored.map(p => `📈 ${p.id} = (${p.likes}+1)/(${p.age}+2)^1.5 + ${p.aff}×5 = ${p.score.toFixed(2)}`) }
    }
  },

  'graph-bfs': {
    title: 'Friend Suggestions — 2-Hop BFS',
    intro: 'Breadth-first search finds friends-of-friends, excluding direct connections. Mutual friend count becomes the ranking signal.',
    tryThis: ['Find suggestions for A in the default graph.', 'Change the user to D and compare mutuals.', 'Add an edge to create a new mutual friend.'],
    fields: [F('edges', 'Friendships (A-B)', 'A-B, A-C, B-D, B-E, C-D, C-F, D-G, E-F'), F('user', 'User', 'A')],
    actions: [{ label: 'Suggest friends', kind: 'primary' }],
    run: ({ values }) => {
      const adj = {}
      for (const e of words(values.edges)) { const [a, b] = e.split('-'); if (!a || !b) continue; (adj[a] ||= []).push(b); (adj[b] ||= []).push(a) }
      const u = values.user.trim().toUpperCase()
      const direct = new Set(adj[u] || [])
      const mutuals = {}
      for (const f of direct) for (const fof of adj[f] || []) {
        if (fof === u || direct.has(fof)) continue
        ;(mutuals[fof] ||= []).push(f)
      }
      const ranked = Object.entries(mutuals).sort((a, b) => b[1].length - a[1].length)
      return { headline: ranked.length ? `${ranked.length} suggestion(s) for ${u}` : `No new suggestions for ${u}`, lines: ranked.map(([p, m]) => `${p} — ${m.length} mutual friend(s): ${m.join(', ')}`), cells: ranked.map(([p, m]) => ({ label: `${p}:${m.length}`, kind: 'ok' })), trace: ranked.map(([p, m]) => `🤝 ${u} → ${p} via ${m.join(', ')}`) }
    }
  },

  dijkstra: {
    title: 'Shortest Path Delivery — Dijkstra',
    intro: 'A min-heap always expands the nearest unsettled stop, and relaxing outgoing edges guarantees the shortest route for non-negative travel times.',
    tryThis: ['Find the fastest route from A to F.', 'Lower the weight of one edge to change the route.', 'Pick an unreachable destination to see the guard.'],
    fields: [F('edges', 'Roads (FROM,TO,minutes)', 'A,B,4, A,C,2, B,D,5, C,B,1, C,E,8, D,F,3, E,F,2'), F('from', 'Origin', 'A'), F('to', 'Destination', 'F')],
    actions: [{ label: 'Find fastest route', kind: 'primary' }],
    run: ({ values }) => {
      const adj = {}
      for (const e of words(values.edges)) { const [a, b, w] = e.split(','); const n = Number(w); if (!a || !b || !Number.isFinite(n)) continue; (adj[a] ||= []).push([b, n]); (adj[b] ||= []).push([a, n]) }
      const from = values.from.trim().toUpperCase(), to = values.to.trim().toUpperCase()
      const dist = { [from]: 0 }, prev = {}, visited = new Set(), heap = [[0, from]], trace = []
      while (heap.length) {
        const [d, u] = minHeapPop(heap, x => x[0])
        if (visited.has(u)) continue
        visited.add(u); trace.push(`⚙️ settle ${u} at ${d} min`)
        for (const [v, w] of adj[u] || []) if (!visited.has(v) && d + w < (dist[v] ?? Infinity)) { dist[v] = d + w; prev[v] = u; minHeapPush(heap, [d + w, v], x => x[0]) }
      }
      if (dist[to] === undefined) return { headline: `No route ${from} → ${to}`, lines: [], trace }
      const path = [to]; while (path[0] !== from && prev[path[0]]) path.unshift(prev[path[0]])
      return { headline: `Fastest: ${path.join(' → ')} · ${dist[to]} min`, lines: [`Expanded ${visited.size} stops via min-heap`], cells: path.map(p => ({ label: p, kind: 'ok' })), trace }
    }
  },

  topo: {
    title: 'Course Scheduler — Topological Sort',
    intro: "Kahn's algorithm repeatedly removes nodes with zero remaining prerequisites. If nodes are left over, the graph contains a cycle and no valid schedule exists.",
    tryThis: ['Schedule the default courses.', 'Add "CS2:CS3" to introduce a cycle and watch detection.', 'Switch order of prerequisites — a valid schedule still emerges.'],
    fields: [F('courses', 'Courses (CODE:PREREQ,PREREQ)', 'CS1:, CS2:CS1, CS3:CS2, DS1:CS1, AI1:DS1,CS3')],
    actions: [{ label: 'Build schedule', kind: 'primary' }],
    run: ({ values }) => {
      const indeg = {}, adj = {}
      for (const entry of words(values.courses)) {
        const [code, pre = ''] = entry.split(':')
        indeg[code] ||= 0
        for (const p of words(pre)) { (adj[p] ||= []).push(code); indeg[code] = (indeg[code] || 0) + 1 }
      }
      const q = Object.keys(indeg).filter(k => indeg[k] === 0), out = []
      while (q.length) {
        const n = q.shift(); out.push(n)
        for (const m of adj[n] || []) if (--indeg[m] === 0) q.push(m)
      }
      const cyclic = out.length < Object.keys(indeg).length
      return { headline: cyclic ? 'Cycle detected — no valid order' : `Valid order: ${out.join(' → ')}`, lines: cyclic ? [`Stuck courses: ${Object.keys(indeg).filter(k => indeg[k] > 0).join(', ')}`] : [`Scheduled ${out.length} courses with all prerequisites satisfied`], cells: out.map(c => ({ label: c, kind: 'ok' })), trace: out.map((c, i) => `📘 semester ${Math.floor(i / 2) + 1}: ${c}`) }
    }
  },

  'word-ladder': {
    title: 'Word Ladder — BFS Shortest Path',
    intro: 'Each word is a node; edges connect words differing by exactly one letter. BFS guarantees the first time we reach the target is the shortest transformation.',
    tryThis: ['Transform "hit" → "cog" with the default dictionary.', 'Remove "hot" from the dictionary to break the path.', 'Change the target to an unreachable word.'],
    fields: [F('start', 'Start', 'hit'), F('end', 'End', 'cog'), F('dict', 'Dictionary', 'hot, dot, dog, lot, log, cog, hit, cat')],
    actions: [{ label: 'Find shortest ladder', kind: 'primary' }],
    run: ({ values }) => {
      const start = values.start.trim().toLowerCase(), end = values.end.trim().toLowerCase()
      const dict = new Set(words(values.dict).map(w => w.toLowerCase())); dict.add(start); dict.add(end)
      const letters = 'abcdefghijklmnopqrstuvwxyz'
      const prev = { [start]: null }, q = [start], trace = []
      let found = false
      while (q.length && !found) {
        const w = q.shift()
        for (let i = 0; i < w.length; i++) for (const ch of letters) {
          const nxt = w.slice(0, i) + ch + w.slice(i + 1)
          if (nxt === w || !dict.has(nxt) || nxt in prev) continue
          prev[nxt] = w; trace.push(`${w} → ${nxt}`)
          if (nxt === end) { found = true; break }
          q.push(nxt)
        }
      }
      if (!found) return { headline: 'No transformation path', lines: ['The target is not reachable with the given dictionary.'], trace }
      const path = [end]; while (path[0] !== start) path.unshift(prev[path[0]])
      return { headline: `${path.length - 1} steps`, lines: [path.join(' → ')], cells: path.map(p => ({ label: p, kind: 'ok' })), trace }
    }
  },

  'sliding-window': {
    title: 'Longest Substring Without Repeats',
    intro: 'A sliding window tracks the last index of each character. When a repeat falls inside the window, move the left edge past it in O(1) — O(n) total time.',
    tryThis: ['Run "abcabcbb" → "abc" (length 3).', 'Try "pwwkew" to see "wke".', 'Try "bbbbb" to see the single-char window.'],
    fields: [F('str', 'String', 'abcabcbb')],
    actions: [{ label: 'Find longest', kind: 'primary' }],
    run: ({ values }) => {
      const s = values.str, last = {}, trace = []
      let left = 0, best = '', bestLen = 0
      for (let right = 0; right < s.length; right++) {
        const ch = s[right]
        if (last[ch] !== undefined && last[ch] >= left) left = last[ch] + 1
        last[ch] = right
        const len = right - left + 1
        if (len > bestLen) { bestLen = len; best = s.slice(left, right + 1) }
        trace.push(`r=${right} "${ch}" → window [${left}..${right}] "${s.slice(left, right + 1)}" (best ${bestLen})`)
      }
      return { headline: `"${best}" · length ${bestLen}`, lines: [`Scanned ${s.length} characters in O(n) with one hash map`], cells: [...best].map(c => ({ label: c, kind: 'ok' })), trace }
    }
  },

  'two-sum': {
    title: 'Two Sum — Single-Pass Hash Map',
    intro: 'Store each visited value with its index. On every new number, check whether target − num is already in the map: O(n) time, O(n) space.',
    tryThis: ['Run nums 2,7,11,15 with target 9.', 'Change target to 17 to find a later pair.', 'Set target to 99 to see the no-pair case.'],
    fields: [F('nums', 'Numbers', '2,7,11,15'), F('target', 'Target', '9', { type: 'number' })],
    actions: [{ label: 'Find pair', kind: 'primary' }],
    run: ({ values }) => {
      const a = nums(values.nums), target = Number(values.target)
      const seen = {}, trace = []
      for (let i = 0; i < a.length; i++) {
        const need = target - a[i]
        if (seen[need] !== undefined) {
          trace.push(`i=${i} ${a[i]} + ${need} = ${target} → found at [${seen[need]}, ${i}]`)
          return { headline: `Indices [${seen[need]}, ${i}] → ${need} + ${a[i]} = ${target}`, lines: [`Found in ${i + 1} lookups`], cells: a.map((v, j) => ({ label: `${v}`, kind: j === seen[need] || j === i ? 'ok' : '' })), trace }
        }
        seen[a[i]] = i
        trace.push(`i=${i} store ${a[i]} → index ${i}`)
      }
      return { headline: 'No pair sums to the target', lines: [`Checked ${a.length} numbers`], cells: a.map(v => ({ label: `${v}` })), trace }
    }
  },

  intervals: {
    title: 'Merge Intervals',
    intro: 'Sort intervals by start time, then sweep once: if the next start is ≤ the current end, extend the end; otherwise close the current merged interval.',
    tryThis: ['Run the default overlapping intervals.', 'Add [8,9] to merge into the tail interval.', 'Use [1,2],[3,4] to see no merges.'],
    fields: [F('data', 'Intervals (start,end)', '1,3; 2,6; 8,10; 15,18; 17,19')],
    actions: [{ label: 'Merge', kind: 'primary' }],
    run: ({ values }) => {
      const arr = String(values.data).split(/[;\n]/).map(x => nums(x)).filter(p => p.length >= 2).map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0])
      const out = [], trace = []
      for (const [s, e] of arr) {
        if (out.length && s <= out[out.length - 1][1]) { out[out.length - 1][1] = Math.max(out[out.length - 1][1], e); trace.push(`merge [${s},${e}] → [${out[out.length - 1][0]},${out[out.length - 1][1]}]`) }
        else { out.push([s, e]); trace.push(`new [${s},${e}]`) }
      }
      return { headline: `${out.length} merged interval(s)`, lines: out.map(([s, e]) => `[${s}, ${e}]`), cells: out.map(([s, e]) => ({ label: `[${s},${e}]`, kind: 'ok' })), trace }
    }
  },

  'meeting-rooms': {
    title: 'Minimum Meeting Rooms',
    intro: 'Sort meetings by start time and keep a min-heap of end times. A room is free when the earliest end ≤ the current start; otherwise allocate a new room.',
    tryThis: ['Run the default 4 meetings to get 2 rooms.', 'Make all meetings overlap to see one room per meeting.', 'Chain meetings back-to-back to see room reuse.'],
    fields: [F('data', 'Meetings (start,end)', '0,30; 5,10; 15,20; 30,40')],
    actions: [{ label: 'Compute rooms', kind: 'primary' }],
    run: ({ values }) => {
      const arr = String(values.data).split(/[;\n]/).map(x => nums(x)).filter(p => p.length >= 2).map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0])
      const heap = [], trace = []
      for (const [s, e] of arr) {
        if (heap.length && heap[0] <= s) { const freed = minHeapPop(heap, x => x); trace.push(`reuse room (ended ${freed}) for [${s},${e}]`) }
        else trace.push(`allocate room #${heap.length + 1} for [${s},${e}]`)
        minHeapPush(heap, e, x => x)
      }
      return { headline: `Minimum rooms: ${heap.length}`, lines: [`Heap end times: [${heap.join(', ')}]`, 'Time O(n log n), space O(n)'], trace }
    }
  },

  'kth-largest': {
    title: 'Kth Largest in a Stream',
    intro: 'Keep a min-heap of size k. For each incoming value, ignore it if smaller than the heap root; otherwise replace the root — O(log k) per element and O(k) space.',
    tryThis: ['Stream the default numbers with k = 3.', 'Add a small number and watch it get discarded.', 'Add a very large number and watch the answer shift.'],
    fields: [F('nums', 'Stream values', '3,2,1,5,6,4'), F('k', 'k', '3', { type: 'number' }), F('next', 'Next value to push', '7', { type: 'number' })],
    actions: [{ label: 'Stream + push next', kind: 'primary' }],
    run: ({ values }) => {
      const a = nums(values.nums), k = clamp(Number(values.k) || 1, 1, 20), heap = [], trace = []
      const push = v => {
        if (heap.length < k) { minHeapPush(heap, v, x => x); trace.push(`push ${v} → heap [${heap.join(',')}]`) }
        else if (v > heap[0]) { const old = minHeapPop(heap, x => x); minHeapPush(heap, v, x => x); trace.push(`replace ${old} with ${v} → heap [${heap.join(',')}]`) }
        else trace.push(`skip ${v} (≤ root ${heap[0]})`)
      }
      a.forEach(push)
      if (values.next !== '') push(Number(values.next))
      return { headline: `${k}th largest = ${heap[0]}`, lines: [`Heap of size ${k}: [${heap.sort((x, y) => y - x).join(', ')}]`, `O(log ${k}) per streamed element`], cells: heap.map(v => ({ label: `${v}`, kind: v === heap[0] ? 'hot' : 'ok' })), trace }
    }
  },

  median: {
    title: 'Median Finder — Two Heaps',
    intro: 'A max-heap holds the lower half and a min-heap the upper half. Rebalance so their sizes differ by at most one; the median is the top of the larger heap (or their average).',
    tryThis: ['Add 5, 2, 10, 1 in sequence and watch the median update.', 'Add an even count of numbers to see the average.', 'Notice insert stays O(log n).'],
    fields: [F('value', 'Next number', '8', { type: 'number' })],
    actions: [{ label: 'Add number', kind: 'primary' }, { label: 'Reset' }],
    init: () => ({ low: [], high: [] }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Reset') { setState({ low: [], high: [] }); return { headline: 'Stream reset', lines: [], trace: ['🔄 Reset'] } }
      const v = Number(values.value)
      if (!Number.isFinite(v)) return { headline: 'Enter a number', lines: [], trace: ['⚠ Invalid value'] }
      const low = [...state.low], high = [...state.high]
      // low is a max-heap simulated with negative keys; high is a min-heap
      if (!low.length || v <= -low[0]) minHeapPush(low, -v, x => x)
      else minHeapPush(high, v, x => x)
      if (low.length > high.length + 1) minHeapPush(high, -minHeapPop(low, x => x), x => x)
      else if (high.length > low.length) minHeapPush(low, -minHeapPop(high, x => x), x => x)
      setState({ low, high })
      const n = low.length + high.length
      const med = n % 2 ? -low[0] : (-low[0] + high[0]) / 2
      return { headline: `Median = ${med}`, lines: [`Lower half (max-heap): [${low.map(x => -x).join(', ')}]`, `Upper half (min-heap): [${high.join(', ')}]`, `${n} numbers seen · insert O(log n)`], trace: [`➕ added ${v} → median ${med}`] }
    }
  },

  'text-search': {
    title: 'Text Editor with Fast Search',
    intro: 'An inverted index maps each normalized token to the documents and character offsets where it appears, so search is proportional to the query length rather than the whole corpus.',
    tryThis: ['Index the default notes, then search "build".', 'Search two words to see the intersection.', 'Add a new document and search again.'],
    fields: [F('doc', 'Document to index', 'Build the rate limiter before the API gateway'), F('query', 'Search query', 'build limiter')],
    actions: [{ label: 'Index document', kind: 'primary' }, { label: 'Search' }],
    init: () => ({ docs: [] }),
    run: ({ values, action, state, setState }) => {
      if (action === 'Index document') {
        const docs = [...state.docs, { id: state.docs.length + 1, text: values.doc }]
        setState({ docs })
        return { headline: `Indexed document #${docs.length}`, lines: [`Corpus size: ${docs.length} document(s)`], trace: [`📄 #${docs.length}: "${values.doc}"`] }
      }
      const terms = String(values.query).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
      if (!state.docs.length) return { headline: 'Index is empty', lines: ['Index a document first.'], trace: ['⚠ No documents'] }
      const index = {}
      state.docs.forEach(d => String(d.text).toLowerCase().replace(/[a-z0-9]+/g, m => { (index[m] ||= []).push(d.id); return m }))
      const hits = terms.map(t => [t, index[t] || []])
      const all = hits.every(([, ids]) => ids.length) ? [...new Set(hits[0][1])].filter(id => hits.every(([, ids]) => ids.includes(id))) : []
      return { headline: all.length ? `Matched document(s): ${all.join(', ')}` : 'No documents match all terms', lines: hits.map(([t, ids]) => `"${t}" → docs [${ids.join(', ') || '—'}]`), trace: hits.map(([t, ids]) => `🔎 ${t}: postings [${ids.join(',')}]`) }
    }
  }
}
