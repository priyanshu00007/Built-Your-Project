import { nums, words, clamp, minHeapPush, minHeapPop } from './helpers.js'

const F = (key, label, def, extra = {}) => ({ key, label, default: def, ...extra })

const parseRows = (text, sep = '/') => String(text || '').split(sep).map(r => nums(r)).filter(r => r.length)
const parseGroups = (text) => String(text || '').split('/').map(g => nums(g)).filter(g => g.length)

const E = {}

// 56 — 2D array transforms
E.matrix = {
  title: 'Pixel Layer Blender',
  intro: 'A pixel layer is just a 2D array. Rotating clockwise maps cell (r, c) to (c, n - 1 - r); transposing swaps rows and columns. Both run in O(rows × cols).',
  tryThis: ['Rotate the default 3×3 canvas 90 degrees clockwise.', 'Transpose it and compare the diagonal.', 'Use a non-square grid like "1,2,3,4 / 5,6,7,8" to see rotation reshape the array.'],
  fields: [F('grid', 'Grid rows (split by /)', '1,2,3 / 4,5,6 / 7,8,9')],
  actions: [{ label: 'Rotate 90°', kind: 'primary' }, { label: 'Transpose' }, { label: 'Row & column sums' }],
  run: ({ values, action }) => {
    const g = parseRows(values.grid)
    if (!g.length) return { headline: 'Enter at least one row', lines: [], trace: ['[warn] empty grid'] }
    const width = Math.max(...g.map(r => r.length))
    const grid = g.map(r => [...r, ...Array(width - r.length).fill(0)])
    if (action === 'Rotate 90°') {
      const rotated = grid[0].map((_, c) => grid.map(r => r[c]).reverse())
      return { headline: `Rotated ${grid.length}×${width} → ${width}×${grid.length}`, lines: rotated.map(r => r.join('  ')), trace: [`Rotate: new[c][rows-1-r] = old[r][c] in ${grid.length * width} cell moves`] }
    }
    if (action === 'Transpose') {
      const t = grid[0].map((_, c) => grid.map(r => r[c]))
      return { headline: `Transposed to ${width}×${grid.length}`, lines: t.map(r => r.join('  ')), trace: ['Transpose: swap (r, c) with (c, r) in place'] }
    }
    const rowSums = grid.map(r => r.reduce((a, b) => a + b, 0))
    const colSums = grid[0].map((_, c) => grid.reduce((s, r) => s + r[c], 0))
    return { headline: `${rowSums.length} rows · ${colSums.length} columns`, lines: [`Row sums: ${rowSums.join(', ')}`, `Column sums: ${colSums.join(', ')}`], trace: [`Sums computed in one O(${grid.length}×${width}) pass`] }
  }
}

// 57 — 2D difference array
E.heatmap = {
  title: 'Concert Seating Heatmap',
  intro: 'Each VIP block is a rectangle. A 2D difference array applies a rectangle in O(1) (four corner updates), then a single prefix-sum pass rebuilds the whole n×n heatmap in O(n² + q).',
  tryThis: ['Render the default blocks to see overlaps stack up.', 'Add a block covering the whole venue: 0,0,4,4.', 'Use a 6×6 grid and block 5,5,5,5 to test the border.'],
  fields: [F('gridSize', 'Grid size n', '5', { type: 'number' }), F('blocks', 'Blocks (r1,c1,r2,c2 split by /)', '0,0,1,1 / 2,2,3,4 / 1,1,3,3')],
  actions: [{ label: 'Render heatmap', kind: 'primary' }],
  run: ({ values }) => {
    const n = clamp(Number(values.gridSize) || 5, 2, 12)
    const blocks = String(values.blocks || '').split('/').map(b => nums(b)).filter(b => b.length === 4)
    const diff = Array.from({ length: n + 1 }, () => Array(n + 1).fill(0))
    const trace = []
    for (const [r1, c1, r2, c2] of blocks) {
      const a = clamp(r1, 0, n - 1), b = clamp(c1, 0, n - 1), c = clamp(r2, 0, n - 1), d = clamp(c2, 0, n - 1)
      diff[a][b] += 1; diff[a][d + 1] -= 1; diff[c + 1][b] -= 1; diff[c + 1][d + 1] += 1
      trace.push(`Block (${a},${b})–(${c},${d}): 4 corner updates in O(1)`)
    }
    const grid = Array.from({ length: n }, () => Array(n).fill(0))
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const up = r ? grid[r - 1][c] : 0, left = c ? grid[r][c - 1] : 0, diag = r && c ? grid[r - 1][c - 1] : 0
      grid[r][c] = diff[r][c] + up + left - diag
    }
    const hot = Math.max(...grid.flat())
    trace.push(`Prefix-sum pass finished in O(${n}×${n}); peak heat ${hot}`)
    return { headline: `${blocks.length} blocks painted · peak ${hot}`, lines: grid.map(r => r.map(v => String(v).padStart(2, ' ')).join(' ')), cells: grid.flat().slice(0, 12).map(v => ({ label: `${v}`, kind: v === hot && hot > 0 ? 'hot' : '' })), trace }
  }
}

// 58 — run-length encoding
E['run-length'] = {
  title: 'Shouty Billboard Compressor',
  intro: 'Run-length encoding collapses repeated characters into a count + character pair. Each letter is visited once, so encoding is O(n) with output size proportional to the number of runs.',
  tryThis: ['Encode "AAAAABBBCCCDDDD" and compare lengths.', 'Switch to Decode with "5A3B2C".', 'Try a string with no repeats: "ABCDE".'],
  fields: [F('text', 'Text or encoded string', 'AAAAABBBCCCDDDD')],
  actions: [{ label: 'Encode', kind: 'primary' }, { label: 'Decode' }],
  run: ({ values, action }) => {
    const s = values.text || ''
    if (!s.trim()) return { headline: 'Enter a string first', lines: [], trace: ['[warn] empty input'] }
    if (action === 'Encode') {
      let out = '', trace = [], i = 0
      while (i < s.length) {
        let j = i
        while (j < s.length && s[j] === s[i]) j++
        out += `${j - i}${s[i]}`; trace.push(`run "${s[i]}" ×${j - i} at [${i}..${j - 1}]`); i = j
      }
      const ratio = Math.round(out.length / s.length * 100)
      return { headline: `${out} · ${s.length} → ${out.length} chars (${ratio}%)`, lines: [`Runs found: ${trace.length}`, ratio <= 100 ? `Saved ${s.length - out.length} characters` : 'This string expands when encoded'], cells: trace.slice(0, 8).map(t => ({ label: t.split(' ')[1] + t.split(' ')[0], kind: '' })), trace }
    }
    const tokens = s.match(/(\d+)([A-Za-z ])/g) || []
    if (!tokens.length) return { headline: 'Decode expects count+char tokens like 5A3B', lines: [], trace: ['[warn] no valid tokens'] }
    let out = '', ok = true, trace = []
    for (const tok of tokens) {
      const [, n, ch] = tok.match(/(\d+)([A-Za-z ])/)
      if (+n > 5000) { ok = false; trace.push(`[fail] count ${n} too large — guard against memory blow-ups`); break }
      out += ch.repeat(+n); trace.push(`decode ${tok} → "${ch}" ×${n}`)
    }
    return { headline: ok ? `${out.length} characters decoded` : 'Rejected oversized run', lines: ok ? [out.slice(0, 120)] : ['A single huge count can exhaust memory; cap it.'], trace }
  }
}

// 59 — palindrome checks
E.palindrome = {
  title: 'Petty Password Palindrome Judge',
  intro: 'Two pointers walk inward from both ends, skipping punctuation and case. For the longest palindrome, expanding around every center finishes in O(n²) time and O(1) space.',
  tryThis: ['Check "A man, a plan, a canal: Panama".', 'Check "recursion" to see the mismatch pair.', 'Find the longest palindrome in "babad".'],
  fields: [F('text', 'Text', 'A man, a plan, a canal: Panama')],
  actions: [{ label: 'Check palindrome', kind: 'primary' }, { label: 'Longest palindrome' }],
  run: ({ values, action }) => {
    const s = values.text || ''
    if (action === 'Check palindrome') {
      const chars = [...s.toLowerCase().replace(/[^a-z0-9]/g, '')]
      let i = 0, j = chars.length - 1, ok = true
      const trace = []
      if (!chars.length) return { headline: 'Empty after cleanup — trivially a palindrome', lines: [], trace: ['[warn] no letters or digits'] }
      while (i < j) {
        if (chars[i] !== chars[j]) { ok = false; trace.push(`[fail] mismatch at ${i} ("${chars[i]}") vs ${j} ("${chars[j]}")`); break }
        trace.push(`match "${chars[i]}" at ${i} and ${j}`); i++; j--
      }
      if (ok) trace.push(`[ok] pointers met at center — normalized "${chars.join('')}"`)
      return { headline: ok ? 'Valid palindrome' : 'Not a palindrome', lines: [`Normalized: ${chars.join('')} · ${chars.length} chars`], cells: chars.map((c, idx) => ({ label: c, kind: ok || (idx >= i && idx <= j) ? 'ok' : '' })), trace }
    }
    if (!s.length) return { headline: 'Enter text first', lines: [], trace: ['[warn] empty input'] }
    const low = s.toLowerCase()
    let best = ''
    const expand = (l, r) => { while (l >= 0 && r < low.length && low[l] === low[r]) { l--; r++ } const len = r - l - 1; if (len > best.length) best = s.slice(l + 1, r) }
    for (let c = 0; c < low.length; c++) { expand(c, c); expand(c, c + 1) }
    return { headline: `"${best}" · length ${best.length}`, lines: [`Checked ${2 * low.length - 1} centers in O(n²)`], cells: [...best].map(c => ({ label: c, kind: 'ok' })), trace: [`Expand around each of ${2 * low.length - 1} centers; best length ${best.length}`] }
  }
}

// 60 — group anagrams
E.anagram = {
  title: 'Group Chat Nickname Twins',
  intro: 'Two words are anagrams when their sorted letters match. Sorting each nickname gives a canonical key for a hash map, grouping all twins in O(n · k log k).',
  tryThis: ['Group the default nicknames.', 'Add "steal, least, slate, stale".', 'Try empty and repeated nicknames to see guards.'],
  fields: [F('names', 'Nicknames (comma separated)', 'eat, tea, tan, ate, nat, bat')],
  actions: [{ label: 'Group anagrams', kind: 'primary' }],
  run: ({ values }) => {
    const list = String(values.names || '').split(',').map(w => w.trim()).filter(Boolean)
    if (!list.length) return { headline: 'Enter at least one nickname', lines: [], trace: ['[warn] empty list'] }
    const groups = new Map()
    const trace = []
    for (const name of list) {
      const key = name.toLowerCase().split('').sort().join('')
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(name)
      trace.push(`"${name}" → key "${key}" (bucket ${groups.get(key).length})`)
    }
    const withTwins = [...groups.values()].filter(g => g.length > 1)
    return {
      headline: `${groups.size} buckets · ${withTwins.length} nickname twin group(s)`,
      lines: [...groups.entries()].map(([k, g]) => `${k}: ${g.join(', ')}`),
      cells: withTwins.map(g => ({ label: g.length + '×', kind: 'ok' })),
      trace
    }
  }
}

// 61 — duplicate scanning with HashSet
E['duplicate-scan'] = {
  title: 'Ticket Gate Duplicate Scanner',
  intro: 'A HashSet remembers every ticket seen so far. Each scan is average O(1); the first ID already in the set is rejected at the gate, and the guard catches repeated tickets.',
  tryThis: ['Scan the default list — T2 is the first duplicate.', 'Remove T2 from the list and scan again.', 'Add the same ID three times to see which repeat trips first.'],
  fields: [F('tickets', 'Ticket IDs (comma separated)', 'T1, T2, T3, T2, T4, T1')],
  actions: [{ label: 'Scan tickets', kind: 'primary' }],
  run: ({ values }) => {
    const list = String(values.tickets || '').split(',').map(t => t.trim()).filter(Boolean)
    if (!list.length) return { headline: 'Enter ticket IDs first', lines: [], trace: ['[warn] empty scan'] }
    const seen = new Set(), trace = []
    let firstDup = null, accepted = 0
    for (let i = 0; i < list.length; i++) {
      const id = list[i]
      if (seen.has(id)) { trace.push(`[rejected] #${i + 1} ${id} — already seen, gate stays shut`); if (!firstDup) firstDup = { id, at: i + 1 }; }
      else { seen.add(id); accepted++; trace.push(`[ok] #${i + 1} ${id} admitted`) }
    }
    return {
      headline: firstDup ? `First duplicate: ${firstDup.id} at scan #${firstDup.at}` : 'All ticket IDs unique',
      lines: [`Accepted ${accepted} of ${list.length} scans`, `Unique IDs held in memory: ${seen.size}`],
      cells: list.map((t, i) => ({ label: t, kind: String(firstDup?.id) === t ? 'hot' : seen.has(t) ? 'ok' : '' })),
      trace
    }
  }
}

// 62 — RPN stack evaluator
E['stack-expr'] = {
  title: 'Grumpy RPN Calculator',
  intro: 'Reverse Polish Notation drops parentheses: numbers are pushed onto a stack and each operator pops two values, applies itself and pushes the result. The last value left is the answer.',
  tryThis: ['Evaluate "4 13 5 / +" → 6.', 'Try "3 4 + 2 * 7 /" → 2.', 'Break it with "1 +" to see the missing-operand guard.'],
  fields: [F('expr', 'RPN expression', '4 13 5 / +')],
  actions: [{ label: 'Evaluate', kind: 'primary' }],
  run: ({ values }) => {
    const tokens = String(values.expr || '').trim().split(/\s+/).filter(Boolean)
    if (!tokens.length) return { headline: 'Enter an RPN expression', lines: [], trace: ['[warn] empty expression'] }
    const stack = [], trace = []
    for (const tok of tokens) {
      if (/^-?\d+(\.\d+)?$/.test(tok)) { stack.push(Number(tok)); trace.push(`push ${tok} → [${stack.join(', ')}]`); continue }
      if (!['+', '-', '*', '/'].includes(tok)) return { headline: `Unknown token "${tok}"`, lines: ['Use numbers and + - * / only.'], trace }
      if (stack.length < 2) return { headline: `Not enough operands for "${tok}"`, lines: ['RPN needs two values on the stack per operator.'], trace }
      const b = stack.pop(), a = stack.pop()
      const r = tok === '+' ? a + b : tok === '-' ? a - b : tok === '*' ? a * b : Math.trunc(a / b)
      stack.push(r); trace.push(`${a} ${tok} ${b} = ${r} → [${stack.join(', ')}]`)
    }
    if (stack.length !== 1) return { headline: `Malformed expression — ${stack.length} values left`, lines: [`Leftover stack: [${stack.join(', ')}]`], trace }
    return { headline: `Result = ${stack[0]}`, lines: [`${tokens.length} tokens processed · O(n) time, O(n) stack`], cells: [{ label: `${stack[0]}`, kind: 'ok' }], trace }
  }
}

// 63 — monotonic stack
E['monotonic-stack'] = {
  title: 'Next Hotter Day Forecast',
  intro: 'The stack stores indices whose answer is still unknown. When a warmer temperature arrives, every cooler day on top gets its answer popped off — each day is pushed and popped once, so O(n).',
  tryThis: ['Run the default temperatures.', 'Make it strictly hotter every day: 70, 71, 72, 73.', 'Try a descending run to see everyone stay unresolved.'],
  fields: [F('temps', 'Daily temperatures (comma separated)', '73, 74, 75, 71, 69, 72, 76, 73')],
  actions: [{ label: 'Forecast next hotter day', kind: 'primary' }],
  run: ({ values }) => {
    const t = nums(values.temps)
    if (!t.length) return { headline: 'Enter daily temperatures', lines: [], trace: ['[warn] empty input'] }
    const ans = Array(t.length).fill(0), stack = [], trace = []
    for (let i = 0; i < t.length; i++) {
      while (stack.length && t[i] > t[stack[stack.length - 1]]) {
        const day = stack.pop(); ans[day] = i - day
        trace.push(`day ${day} (${t[day]}) waits ${i - day} day(s) for ${t[i]}`)
      }
      stack.push(i); trace.push(`push day ${i} (${t[i]}) → stack [${stack.map(x => t[x]).join(', ')}]`)
    }
    trace.push(`Unresolved days keep 0: [${stack.join(', ')}]`)
    return {
      headline: `[${ans.join(', ')}]`,
      lines: ans.map((d, i) => `day ${i + 1} (${t[i]}): ${d ? `warmer in ${d} day(s)` : 'no warmer day ahead'}`).slice(0, 8),
      cells: ans.map((d, i) => ({ label: `${t[i]}→${d || '-'}`, kind: d ? 'ok' : '' })),
      trace
    }
  }
}

// 64 — FIFO queue simulation
E['queue-sim'] = {
  title: 'Monday Coffee Line',
  intro: 'Customers join a FIFO queue on arrival. One barista serves each for a fixed time; anyone who waits longer than their patience abandons the line. A single pass simulates the whole rush.',
  tryThis: ['Run the default arrivals with 2 min service and 4 min patience.', 'Raise patience to 10 and see nobody abandon.', 'Set service time to 1 to speed up the line.'],
  fields: [F('arrivals', 'Arrival times (minutes)', '0, 1, 2, 4, 6'), F('service', 'Service time (minutes)', '2', { type: 'number' }), F('patience', 'Max patience (minutes)', '4', { type: 'number' })],
  actions: [{ label: 'Simulate rush', kind: 'primary' }],
  run: ({ values }) => {
    const arrivals = nums(values.arrivals).sort((a, b) => a - b)
    const service = Math.max(1, Number(values.service) || 2), patience = Math.max(0, Number(values.patience) || 0)
    if (!arrivals.length) return { headline: 'Enter arrival times', lines: [], trace: ['[warn] no customers'] }
    let clock = 0, served = 0, abandoned = 0, totalWait = 0
    const trace = []
    arrivals.forEach((arrive, i) => {
      const start = Math.max(clock, arrive)
      const wait = start - arrive
      if (wait > patience) { abandoned++; trace.push(`customer ${i + 1} arrives ${arrive}m, waits ${wait}m > ${patience}m → leaves`); return }
      clock = start + service; served++; totalWait += wait
      trace.push(`customer ${i + 1} arrives ${arrive}m, served ${start}m–${clock}m (wait ${wait}m)`)
    })
    return {
      headline: `${served} served · ${abandoned} abandoned · last cup at ${clock}m`,
      lines: [`Average wait: ${(served ? totalWait / served : 0).toFixed(1)} min`, `Service ${service}m · patience ${patience}m · FIFO order preserved`],
      cells: [{ label: `${served}`, kind: 'ok' }, { label: 'served' }, { label: `${abandoned}`, kind: abandoned ? 'hot' : '' }, { label: 'left' }],
      trace
    }
  }
}

// 65 — circular queue / moving average
E['circular-queue'] = {
  title: 'Sleep Score Moving Average',
  intro: 'The last k readings live in a fixed-size circular buffer. Overwriting the oldest slot and updating a running sum keeps each new average O(1) time and O(k) space.',
  tryThis: ['Compute averages with k = 3.', 'Set k = 1 to see each raw reading.', 'Set k larger than the number of readings to watch the window grow.'],
  fields: [F('readings', 'Nightly readings', '7.2, 8.1, 6.9, 9.4, 8.8, 7.5'), F('k', 'Window size k', '3', { type: 'number' })],
  actions: [{ label: 'Stream averages', kind: 'primary' }],
  run: ({ values }) => {
    const readings = nums(values.readings), k = clamp(Number(values.k) || 3, 1, 20)
    if (!readings.length) return { headline: 'Enter some readings', lines: [], trace: ['[warn] no readings'] }
    const buf = [], trace = []
    readings.forEach((v, i) => {
      if (buf.length === k) buf.shift()
      buf.push(v)
      const avg = buf.reduce((a, b) => a + b, 0) / buf.length
      trace.push(`reading ${i + 1}: ${v} → buffer [${buf.join(', ')}] → avg ${avg.toFixed(2)}`)
    })
    const finalAvg = buf.reduce((a, b) => a + b, 0) / buf.length
    return {
      headline: `Latest moving average: ${finalAvg.toFixed(2)}`,
      lines: [`O(1) update per reading with a ${k}-slot circular buffer`, `Buffer holds the last ${buf.length} reading(s): [${buf.join(', ')}]`],
      cells: buf.map(v => ({ label: `${v}`, kind: 'ok' })),
      trace
    }
  }
}

// 66 — k-way merge with a min-heap
E['heap-merge'] = {
  title: 'Airport Boarding Group Merger',
  intro: 'Each group is already sorted. Put the first item of every group into a min-heap, then repeatedly pop the smallest and push the next from that group — O(n log k) total.',
  tryThis: ['Merge the default three groups.', 'Use two groups: "1,10,20 / 2,3,4".', 'Leave a group empty in the middle: "1,5 / / 2,4".'],
  fields: [F('groups', 'Sorted groups (split by /)', '1,4,9 / 2,3,8 / 5,6,7')],
  actions: [{ label: 'Merge groups', kind: 'primary' }],
  run: ({ values, action }) => {
    const groups = parseGroups(values.groups)
    if (!groups.length) return { headline: 'Enter at least one group', lines: [], trace: ['[warn] no groups'] }
    const heap = [], trace = []
    groups.forEach((g, gi) => minHeapPush(heap, [g[0], gi, 0], x => x[0]))
    const out = []
    while (heap.length) {
      const [v, gi, pos] = minHeapPop(heap, x => x[0])
      out.push(v); trace.push(`pop ${v} from group ${gi + 1} (pos ${pos})`)
      if (pos + 1 < groups[gi].length) minHeapPush(heap, [groups[gi][pos + 1], gi, pos + 1], x => x[0])
    }
    return { headline: `${groups.length}-way merge: [${out.join(', ')}]`, lines: [`${out.length} items merged with O(n log k), k = ${groups.length}`], cells: out.slice(0, 12).map(v => ({ label: `${v}`, kind: 'ok' })), trace: trace.slice(0, 12) }
  }
}

// 67 — task scheduler with cooldown
E['task-scheduler'] = {
  title: 'Group Chat Cooldown Scheduler',
  intro: 'Count tasks, run the most frequent available task from a max-heap, then hold it in a cooldown queue until time allows it back. Greedy max-heap scheduling minimizes total intervals.',
  tryThis: ['Run default tasks A,A,A,B,B,C with cooldown 2.', 'Raise cooldown to 3 and watch idle slots appear.', 'Use all unique tasks: A,B,C,D — no cooldown needed.'],
  fields: [F('tasks', 'Tasks (comma separated)', 'A,A,A,B,B,C'), F('cooldown', 'Cooldown n', '2', { type: 'number' })],
  actions: [{ label: 'Schedule tasks', kind: 'primary' }],
  run: ({ values }) => {
    const list = String(values.tasks || '').split(/[,\s]+/).filter(Boolean)
    const cooldown = clamp(Number(values.cooldown) || 0, 0, 10)
    if (!list.length) return { headline: 'Enter tasks first', lines: [], trace: ['[warn] no tasks'] }
    const freq = {}; list.forEach(t => freq[t] = (freq[t] || 0) + 1)
    // max-heap ordered by remaining count (descending)
    const heap = Object.entries(freq).map(([t, c]) => ({ t, left: c }))
    const cooling = []
    const schedule = [], trace = []
    let time = 0
    while (heap.length || cooling.length) {
      while (cooling.length && cooling[0].ready <= time) {
        heap.push(cooling.shift())
      }
      heap.sort((a, b) => b.left - a.left)
      if (heap.length) {
        const job = heap.shift()
        schedule.push(job.t)
        trace.push(`t=${time}: run ${job.t} (${job.left} left)`)
        if (job.left > 1) cooling.push({ ...job, left: job.left - 1, ready: time + cooldown + 1 })
      } else {
        schedule.push('idle')
        trace.push(`t=${time}: idle — everything cooling down until t=${cooling[0]?.ready ?? time + 1}`)
      }
      time++
    }
    return {
      headline: `${schedule.length} intervals · [${schedule.join(', ')}]`,
      lines: [`${list.length} tasks · ${Object.keys(freq).length} unique · cooldown ${cooldown}`, `Without cooldown this would take ${list.length} intervals`],
      cells: schedule.map(t => ({ label: t, kind: t === 'idle' ? 'hot' : 'ok' })),
      trace
    }
  }
}

// 68 — trie username availability
E['trie-username'] = {
  title: 'Username Sniping Season',
  intro: 'Taken usernames go into a Trie so prefix checks are O(length). An exact flag marks a taken name; walking the prefix then collecting nearby branches gives free suggestions in O(length + matches).',
  tryThis: ['Check "ali" when alice and alicia are taken.', 'Check "bob" — exact hit, get numbered fallbacks.', 'Change taken names and check "zoe".'],
  fields: [F('taken', 'Taken usernames', 'alice, alicia, bob, bobby, alina'), F('query', 'Desired username', 'ali')],
  actions: [{ label: 'Check & suggest', kind: 'primary' }],
  run: ({ values }) => {
    const taken = String(values.taken || '').split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean)
    const q = String(values.query || '').trim().toLowerCase()
    if (!q) return { headline: 'Enter a username to check', lines: [], trace: ['[warn] empty query'] }
    const trie = {}
    const trace = []
    for (const name of taken) {
      let node = trie
      for (const ch of name) node = node[ch] ||= {}
      node.$ = true
    }
    let node = trie, prefixOk = true
    for (const ch of q) { if (!node[ch]) { prefixOk = false; break } node = node[ch] }
    trace.push(`walked prefix "${q}" in ${prefixOk ? q.length : 'fewer than ' + q.length} steps`)
    const isTaken = !!taken.includes(q)
    const prefixMatches = []
    const collect = (n, path) => { if (n.$) prefixMatches.push(path); for (const [k, v] of Object.entries(n)) if (k !== '$') collect(v, path + k) }
    if (prefixOk) collect(node, q)
    const suggestions = []
    if (!isTaken) suggestions.push(q)
    let n = 1
    while (suggestions.length < 3) { const cand = `${q}${n}`; if (!taken.includes(cand)) suggestions.push(cand); n++; if (n > 50) break }
    prefixMatches.slice(0, 3).forEach(m => { if (!suggestions.includes(m)) suggestions.push(m) })
    return {
      headline: isTaken ? `"${q}" is already taken` : `"${q}" is available`,
      lines: [`Prefix "${q}" has ${prefixMatches.length} taken name(s) starting with it${prefixMatches.length ? ': ' + prefixMatches.slice(0, 4).join(', ') : ''}`, `Suggestions: ${suggestions.join(', ')}`],
      cells: suggestions.map(s => ({ label: s, kind: s === q ? 'ok' : '' })),
      trace
    }
  }
}

// 69 — Binary Search Tree
const buildBst = (vals) => {
  let root = null
  const trace = []
  for (const v of vals) {
    if (root === null) { root = { v, left: null, right: null }; trace.push(`insert ${v} as root`); continue }
    let cur = root, steps = 0
    while (true) {
      steps++
      if (v === cur.v) { trace.push(`skip duplicate ${v} (${steps} compare)`); break }
      if (v < cur.v) { if (!cur.left) { cur.left = { v, left: null, right: null }; trace.push(`insert ${v} left of ${cur.v}`); break } cur = cur.left }
      else { if (!cur.right) { cur.right = { v, left: null, right: null }; trace.push(`insert ${v} right of ${cur.v}`); break } cur = cur.right }
    }
  }
  return { root, trace }
}
const inorder = (n, out = []) => { if (!n) return out; inorder(n.left, out); out.push(n.v); inorder(n.right, out); return out }
const height = (n) => n ? 1 + Math.max(height(n.left), height(n.right)) : 0

E.bst = {
  title: 'Family Tree Drama Tracker',
  intro: 'A Binary Search Tree keeps smaller keys left and larger keys right. Search, insert and in-order traversal follow that invariant, giving O(h) operations and sorted output from an in-order walk.',
  tryThis: ['Build the default BST.', 'Search for 40 — the trace shows the comparisons.', 'In-order the tree to get sorted order; check its height.'],
  fields: [F('values', 'Values to insert', '50, 30, 70, 20, 40, 60, 80'), F('query', 'Search value', '40', { type: 'number' })],
  actions: [{ label: 'Build BST', kind: 'primary' }, { label: 'Search' }, { label: 'In-order' }, { label: 'Height' }],
  run: ({ values, action }) => {
    const vals = nums(values.values)
    if (!vals.length) return { headline: 'Enter values to build a tree', lines: [], trace: ['[warn] no values'] }
    const { root, trace } = buildBst(vals)
    const sorted = inorder(root)
    if (action === 'Search') {
      const q = Number(values.query)
      let cur = root, path = [], found = false
      while (cur) { path.push(cur.v); if (cur.v === q) { found = true; break } cur = q < cur.v ? cur.left : cur.right }
      return { headline: found ? `${q} found after ${path.length} comparison(s)` : `${q} not in the tree`, lines: [`Search path: ${path.join(' → ')}`], cells: path.map(v => ({ label: `${v}`, kind: v === q ? 'ok' : '' })), trace: [`BST invariant: left < node < right`] }
    }
    if (action === 'In-order') return { headline: `Sorted: ${sorted.join(', ')}`, lines: [`${sorted.length} nodes visited left → node → right`], cells: sorted.map(v => ({ label: `${v}`, kind: 'ok' })), trace: ['In-order traversal yields sorted order on any valid BST'] }
    if (action === 'Height') return { headline: `Tree height: ${height(root)}`, lines: [`A balanced BST with ${sorted.length} nodes has height ≈ ${Math.ceil(Math.log2(sorted.length + 1))}`], trace: [`Height = 1 + max(left, right); worst case O(n), balanced O(log n)`] }
    return { headline: `BST built with ${sorted.length} nodes`, lines: [`In-order: ${sorted.join(', ')}`, `Height: ${height(root)}`], cells: sorted.map(v => ({ label: `${v}`, kind: '' })), trace: trace.slice(0, 10) }
  }
}

// 70 — tree diameter via two BFS
E['tree-diameter'] = {
  title: 'Org Chart Gossip Chain',
  intro: 'A tree has one unique path between any two nodes. Starting a BFS from any node finds a farthest node, and a second BFS from there finds the diameter — the longest reporting chain in O(n).',
  tryThis: ['Find the longest chain in the default org chart.', 'Make a straight line A:- / B:A / C:B / D:C.', 'Add a second branch to test which side wins.'],
  fields: [F('edges', 'Parent map (Child:Parent split by /)', 'B:A / C:A / D:B / E:B / F:C / G:F')],
  actions: [{ label: 'Longest chain', kind: 'primary' }],
  run: ({ values }) => {
    const pairs = String(values.edges || '').split('/').map(s => s.trim()).filter(Boolean).map(s => s.split(':').map(x => x.trim())).filter(p => p[0])
    if (!pairs.length) return { headline: 'Add child:parent pairs first', lines: [], trace: ['[warn] no edges'] }
    const adj = {}
    const add = (a, b) => { (adj[a] ||= []).push(b); (adj[b] ||= []).push(a) }
    for (const [child, parent] of pairs) if (parent && parent !== '-') add(child, parent); else adj[child] ||= []
    const nodes = Object.keys(adj)
    if (!nodes.length) return { headline: 'No nodes found', lines: [], trace: ['[warn] empty tree'] }
    const bfs = (start) => {
      const dist = { [start]: 0 }, parent = { [start]: null }, q = [start]
      let far = start
      while (q.length) {
        const u = q.shift()
        if (dist[u] > dist[far]) far = u
        for (const v of adj[u] || []) if (!(v in dist)) { dist[v] = dist[u] + 1; parent[v] = u; q.push(v) }
      }
      return { far, dist, parent }
    }
    const first = bfs(nodes[0])
    const second = bfs(first.far)
    const path = [second.far]; while (path[0] !== first.far && second.parent[path[0]]) path.unshift(second.parent[path[0]])
    if (path[0] !== first.far) path.unshift(first.far)
    const edgesCount = second.dist[second.far]
    return {
      headline: `${path.join(' → ')} · ${edgesCount} edge(s)`,
      lines: [`Arbitrary root ${nodes[0]} → farthest ${first.far}`, `From ${first.far} → farthest ${second.far} = diameter ${edgesCount}`, `Tree nodes: ${nodes.length}`],
      cells: path.map(n => ({ label: n, kind: 'ok' })),
      trace: path.map((n, i) => i < path.length - 1 ? `${path[i]} → ${path[i + 1]}` : `end at ${n}`)
    }
  }
}

// 71 — flood fill islands
const parseMaze = (text) => String(text || '').split('/').map(row => row.trim()).filter(Boolean).map(row => row.replace(/[ ,]/g, '').split(''))
E.islands = {
  title: 'Paint Spill Cleanup Crew',
  intro: 'Every unvisited wet tile starts a flood fill. BFS marks the connected component and counts its tiles; the number of fills is the spill count and the largest count is the biggest spill.',
  tryThis: ['Count the spills in the default grid.', 'Connect two spills by adding a 1 between them.', 'Try an all-water grid to see the zero-spill state.'],
  fields: [F('grid', 'Grid rows (1 = paint, 0 = clean, split by /)', '1 1 0 0 0 / 1 1 0 1 0 / 0 0 0 1 1 / 1 0 0 0 1')],
  actions: [{ label: 'Count spills', kind: 'primary' }],
  run: ({ values }) => {
    const grid = parseMaze(values.grid)
    if (!grid.length) return { headline: 'Enter a grid first', lines: [], trace: ['[warn] empty grid'] }
    const rows = grid.length, cols = Math.max(...grid.map(r => r.length))
    const seen = Array.from({ length: rows }, () => Array(cols).fill(false))
    const sizes = [], trace = []
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (grid[r]?.[c] !== '1' || seen[r][c]) continue
      const q = [[r, c]]; seen[r][c] = true; let size = 0
      while (q.length) {
        const [x, y] = q.shift(); size++
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy
          if (nx >= 0 && ny >= 0 && nx < rows && ny < cols && !seen[nx][ny] && grid[nx][ny] === '1') { seen[nx][ny] = true; q.push([nx, ny]) }
        }
      }
      sizes.push(size); trace.push(`spill ${sizes.length} starts at (${r},${c}) → ${size} tile(s)`)
    }
    const largest = sizes.length ? Math.max(...sizes) : 0
    return { headline: `${sizes.length} spill(s) · largest ${largest} tile(s)`, lines: [`Spill sizes: [${sizes.join(', ')}]`, `${rows}×${cols} grid · O(rows × cols) flood fill`], cells: sizes.map((s, i) => ({ label: `${i + 1}:${s}`, kind: s === largest ? 'hot' : 'ok' })), trace }
  }
}

// 72 — grid BFS shortest path
E['grid-bfs'] = {
  title: 'Haunted Maze Escape Route',
  intro: 'Open cells form an unweighted graph. Breadth-first search expands one step at a time from S, so the first time it touches G is guaranteed to be the shortest escape route.',
  tryThis: ['Escape the default maze.', 'Wall off the exit by turning G\'s neighbour into #.', 'Use a tiny maze "S . G" to see a 2-step path.'],
  fields: [F('maze', 'Maze rows (S start, G goal, # wall, . open, split by /)', 'S . . # / . # . . / . . # G')],
  actions: [{ label: 'Find exit', kind: 'primary' }],
  run: ({ values }) => {
    const raw = parseMaze(values.maze)
    if (!raw.length) return { headline: 'Enter maze rows first', lines: [], trace: ['[warn] empty maze'] }
    let start = null, goal = null
    const grid = raw.map((r, i) => r.map((ch, j) => { if (ch === 'S') start = [i, j]; if (ch === 'G') goal = [i, j]; return ch === '#' ? '#' : '.' }))
    if (!start || !goal) return { headline: 'Maze needs one S and one G', lines: ['Use S for start, G for goal, # for walls, . for open.'], trace: ['[warn] missing S or G'] }
    const rows = grid.length, cols = Math.max(...grid.map(r => r.length))
    const prev = {}, q = [start], seen = new Set([start.join(',')]), trace = []
    let found = false
    while (q.length && !found) {
      const [x, y] = q.shift()
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, key = `${nx},${ny}`
        if (nx < 0 || ny < 0 || nx >= rows || ny >= cols || seen.has(key) || grid[nx]?.[ny] === '#') continue
        seen.add(key); prev[key] = [x, y]; trace.push(`visit (${nx},${ny}) from (${x},${y})`)
        if (nx === goal[0] && ny === goal[1]) { found = true; break }
        q.push([nx, ny])
      }
    }
    if (!found) return { headline: 'No escape — the exit is walled off', lines: [`Explored ${seen.size} reachable cells`], trace }
    const path = []; let cur = goal
    while (cur) { path.unshift(cur); cur = prev[cur.join(',')] }
    return {
      headline: `Escaped in ${path.length - 1} step(s)`,
      lines: [path.map(([r, c]) => `(${r},${c})`).join(' → '), `BFS visited ${seen.size} cells before reaching G`],
      cells: path.map(([r, c]) => ({ label: `${r},${c}`, kind: 'ok' })),
      trace
    }
  }
}

// 73/74/75 — DP family
const coinDp = {
  title: 'Boba Shop Coin Change',
  intro: 'dp[x] is the fewest coins needed for amount x. Each amount tries every coin once, reusing already-computed smaller amounts — O(amount × coins) time and O(amount) space.',
  tryThis: ['Pay amount 11 with coins 1, 2, 5 — the minimum is 3 coins.', 'Try Count ways to see all combinations.', 'Use coins 3, 5 and amount 7 to see the unreachable guard.'],
  fields: [F('coins', 'Coin denominations', '1, 2, 5'), F('amount', 'Amount', '11', { type: 'number' })],
  actions: [{ label: 'Min coins', kind: 'primary' }, { label: 'Count ways' }],
  run: ({ values, action }) => {
    const coins = [...new Set(nums(values.coins).filter(c => c > 0))].sort((a, b) => a - b)
    const amount = clamp(Number(values.amount) || 0, 0, 200)
    if (!coins.length) return { headline: 'Enter at least one coin', lines: [], trace: ['[warn] no coins'] }
    if (action === 'Count ways') {
      const ways = Array(amount + 1).fill(0); ways[0] = 1
      const trace = []
      for (const c of coins) { for (let x = c; x <= amount; x++) ways[x] += ways[x - c]; trace.push(`after coin ${c}: ways[${amount}] = ${ways[amount]}`) }
      return { headline: `${ways[amount]} way(s) to make ${amount}`, lines: [`Coins: ${coins.join(', ')} · order does not matter`, `DP state: ways[0..${amount}]`], cells: ways.slice(-6).map(w => ({ label: `${w}`, kind: '' })), trace }
    }
    const INF = Infinity, dp = Array(amount + 1).fill(INF), pick = Array(amount + 1).fill(-1); dp[0] = 0
    for (let x = 1; x <= amount; x++) for (const c of coins) if (c <= x && dp[x - c] + 1 < dp[x]) { dp[x] = dp[x - c] + 1; pick[x] = c }
    if (dp[amount] === INF) return { headline: `Amount ${amount} cannot be made`, lines: [`Reachable amounts: up to ${amount}`], trace: [`[warn] final dp[${amount}] = Infinity`] }
    const used = []; let rem = amount; while (rem > 0) { used.push(pick[rem]); rem -= pick[rem] }
    return {
      headline: `${dp[amount]} coin(s): ${used.join(' + ')} = ${amount}`,
      lines: used.map(c => `pick ${c}`),
      cells: used.map(c => ({ label: `${c}`, kind: 'ok' })),
      trace: [`dp[0] = 0`, ...used.map((c, i) => `dp[${used.slice(0, i + 1).reduce((a, b) => a + b, 0)}] = ${i + 1}`)]
    }
  }
}

const houseDp = {
  title: 'Sneaky Neighbor Roof Runner',
  intro: 'For each house you either skip it (keep the best from two houses ago) or rob it (add its value to the best from one house ago). Two rolling values give O(n) time and O(1) space.',
  tryThis: ['Run the default houses [2, 7, 9, 3, 1] → best is 12 (7 + 3).', 'Try [5, 1, 1, 5].', 'Add a zero-value house to test the guard.'],
  fields: [F('houses', 'House values (comma separated)', '2, 7, 9, 3, 1')],
  actions: [{ label: 'Max loot', kind: 'primary' }],
  run: ({ values }) => {
    const h = nums(values.houses)
    if (!h.length) return { headline: 'Enter some house values', lines: [], trace: ['[warn] no houses'] }
    const dp = Array(h.length + 1).fill(0), take = Array(h.length + 1).fill(false)
    for (let i = 1; i <= h.length; i++) {
      const skip = dp[i - 1], rob = h[i - 1] + (i >= 2 ? dp[i - 2] : 0)
      dp[i] = Math.max(skip, rob); take[i] = rob >= skip
    }
    const chosen = []
    for (let i = h.length; i >= 1;) { if (take[i]) { chosen.unshift(i - 1); i -= 2 } else i -= 1 }
    return {
      headline: `Max loot ${dp[h.length]} · houses [${chosen.map(i => `#${i + 1}:${h[i]}`).join(', ')}]`,
      lines: [`dp after each house: [${dp.slice(1).join(', ')}]`, 'Rule: no two chosen houses may be adjacent'],
      cells: h.map((v, i) => ({ label: `${v}`, kind: chosen.includes(i) ? 'ok' : '' })),
      trace: h.map((v, i) => `house #${i + 1} (${v}): dp = max(${i ? dp[i] : 0}, ${v} + ${i >= 2 ? dp[i - 1] : 0}) = ${dp[i + 1]}`)
    }
  }
}

const knapsackDp = {
  title: 'Snack Drawer Knapsack',
  intro: 'Each snack has a calorie weight and a joy value. 0/1 knapsack fills a 1D DP array backwards for every item so each snack is used at most once — O(items × capacity) time.',
  tryThis: ['Fill the default drawer with capacity 5.', 'Try capacity 3 to pick the lighter snacks.', 'Change chips value to 999 to see it win the spot.'],
  fields: [F('snacks', 'Snacks (name:calories:joy split by /)', 'chips:3:300 / cookie:2:200 / soda:1:150 / brownie:5:450'), F('capacity', 'Calorie budget', '5', { type: 'number' })],
  actions: [{ label: 'Maximize joy', kind: 'primary' }],
  run: ({ values }) => {
    const items = String(values.snacks || '').split('/').map(s => s.trim()).filter(Boolean).map(s => { const [name, w, v] = s.split(':'); return { name, w: Number(w), v: Number(v) } }).filter(it => it.name && it.w > 0 && Number.isFinite(it.v))
    const cap = clamp(Number(values.capacity) || 0, 0, 100)
    if (!items.length) return { headline: 'Add snacks first', lines: [], trace: ['[warn] no snacks'] }
    const dp = Array(cap + 1).fill(0), keep = items.map(() => Array(cap + 1).fill(false))
    items.forEach((it, i) => { for (let c = cap; c >= it.w; c--) if (dp[c - it.w] + it.v > dp[c]) { dp[c] = dp[c - it.w] + it.v; keep[i][c] = true } })
    const chosen = []; let c = cap
    for (let i = items.length - 1; i >= 0; i--) if (keep[i][c]) { chosen.unshift(items[i]); c -= items[i].w }
    return {
      headline: `Joy ${dp[cap]} · pick ${chosen.map(i => i.name).join(', ') || 'nothing'}`,
      lines: [`Weight used: ${chosen.reduce((a, i) => a + i.w, 0)} / ${cap}`, `Items: ${items.map(i => `${i.name}(${i.w} cal, ${i.v} joy)`).join(', ')}`],
      cells: chosen.map(i => ({ label: i.name, kind: 'ok' })),
      trace: items.map((it, i) => `item ${it.name}: loop c=${cap}→${it.w} descending; dp[${cap}]=${dp[cap]}`)
    }
  }
}

E['dp-coins'] = coinDp
E['dp-house'] = houseDp
E['dp-knapsack'] = knapsackDp

// 76 — lemonade change greedy
E['greedy-change'] = {
  title: 'Lemonade Stand Change Machine',
  intro: 'Each lemonade costs $5. A $10 needs one $5 back; a $20 needs $15 back, so spending a $10 + $5 before three $5s preserves smaller bills. Greedy is optimal for these denominations.',
  tryThis: ['Serve the default line of bills.', 'Try "5, 5, 10, 10, 20" and see it succeed.', 'Try "10, 10" to fail on the very first customer.'],
  fields: [F('bills', 'Customer bills in line', '5, 5, 5, 10, 20')],
  actions: [{ label: 'Serve line', kind: 'primary' }],
  run: ({ values, state, setState }) => {
    const bills = nums(values.bills)
    if (!bills.length) return { headline: 'Enter customer bills first', lines: [], trace: ['[warn] no customers'] }
    let fives = 0, tens = 0
    const trace = []
    for (let i = 0; i < bills.length; i++) {
      const b = bills[i]
      if (b === 5) { fives++; trace.push(`customer ${i + 1} pays $5 — keep it (fives=${fives}, tens=${tens})`) }
      else if (b === 10) {
        if (!fives) { setState({}) ; return { headline: `Fail at customer ${i + 1} — cannot change $10`, lines: [`No $5 bill available; fives=${fives}, tens=${tens}`], cells: bills.map(x => ({ label: `$${x}`, kind: 'hot' })), trace: [...trace, `customer ${i + 1} pays $10 → needs $5 → fail`] } }
        fives--; tens++; trace.push(`customer ${i + 1} pays $10 — return one $5 (fives=${fives}, tens=${tens})`)
      } else if (b === 20) {
        if (tens && fives) { tens--; fives--; trace.push(`customer ${i + 1} pays $20 — return $10 + $5 (fives=${fives}, tens=${tens})`) }
        else if (fives >= 3) { fives -= 3; trace.push(`customer ${i + 1} pays $20 — return three $5 (fives=${fives}, tens=${tens})`) }
        else { setState({}); return { headline: `Fail at customer ${i + 1} — cannot change $20`, lines: [`Have fives=${fives}, tens=${tens}; need $15 in change`], cells: bills.map(x => ({ label: `$${x}`, kind: 'hot' })), trace: [...trace, `customer ${i + 1} pays $20 → fail`] } }
      } else { setState({}); return { headline: `Rejected bill $${b}`, lines: ['Only $5, $10 and $20 bills are accepted.'], trace: [`[warn] customer ${i + 1} handed $${b}`] } }
    }
    setState({})
    return { headline: `All ${bills.length} customers served`, lines: [`Cash drawer at close: $${fives * 5 + tens * 10} in change (${fives}×$5, ${tens}×$10)`, `Profit collected: ${bills.length * 5} dollars`], cells: bills.map(b => ({ label: `$${b}`, kind: 'ok' })), trace }
  }
}

// 77 — max average subarray (fixed k)
E['window-avg'] = {
  title: 'Smoothie Streak Smoothing',
  intro: 'For a fixed window of k days, keep a running sum: add the new day and drop the day leaving the window. Every day is touched once, so maximum average is O(n) time and O(1) space.',
  tryThis: ['Find the best 3-day streak.', 'Set k = 1 to see the single best day.', 'Set k equal to the number of ratings to get one window.'],
  fields: [F('ratings', 'Daily ratings', '4.2, 4.8, 3.9, 4.6, 4.9, 4.1'), F('k', 'Streak length k', '3', { type: 'number' })],
  actions: [{ label: 'Best streak', kind: 'primary' }],
  run: ({ values }) => {
    const a = nums(values.ratings), k = clamp(Number(values.k) || 1, 1, Math.max(1, a.length))
    if (!a.length) return { headline: 'Enter ratings first', lines: [], trace: ['[warn] no ratings'] }
    let sum = 0, best = -Infinity, bestI = 0
    const trace = []
    for (let i = 0; i < a.length; i++) {
      sum += a[i]
      if (i >= k) sum -= a[i - k]
      if (i >= k - 1) { const avg = sum / k; if (avg > best) { best = avg; bestI = i - k + 1 } trace.push(`window [${i - k + 1}..${i}] avg ${avg.toFixed(2)}`) }
    }
    const bestWindow = a.slice(bestI, bestI + k)
    return {
      headline: `Best ${k}-day average: ${best.toFixed(2)} at days ${bestI + 1}–${bestI + k}`,
      lines: [`Best window: [${bestWindow.join(', ')}]`, `O(n) sliding window with running sum; k = ${k}`],
      cells: bestWindow.map(v => ({ label: `${v}`, kind: 'ok' })),
      trace
    }
  }
}

// 78 — shortest subarray with sum ≥ target
E['window-min'] = {
  title: 'Emergency Snack Refill Window',
  intro: 'With positive values, expand the right edge until the sum reaches the target, then shrink the left edge while it still holds. Each index enters and leaves the window once — O(n).',
  tryThis: ['Find the shortest window reaching 7.', 'Raise the target to 13.', 'Set target to 99 to see the impossible case.'],
  fields: [F('snacks', 'Calories per stop', '2, 3, 1, 2, 4, 3'), F('target', 'Target calories', '7', { type: 'number' })],
  actions: [{ label: 'Find shortest window', kind: 'primary' }],
  run: ({ values }) => {
    const a = nums(values.snacks), target = Number(values.target) || 0
    if (!a.length) return { headline: 'Enter calories first', lines: [], trace: ['[warn] no data'] }
    let left = 0, sum = 0, best = Infinity, bestL = 0, bestR = 0
    const trace = []
    for (let right = 0; right < a.length; right++) {
      sum += a[right]
      while (left <= right && sum >= target) {
        if (right - left + 1 < best) { best = right - left + 1; bestL = left; bestR = right }
        trace.push(`sum ${sum} ≥ ${target} → window [${left}..${right}] length ${right - left + 1}`)
        sum -= a[left]; left++
      }
    }
    if (best === Infinity) return { headline: `No window reaches ${target}`, lines: [`Total of all snacks is ${a.reduce((x, y) => x + y, 0)}`], trace: [trace.pop() || 'expanded through the whole array without reaching target'] }
    const win = a.slice(bestL, bestR + 1)
    return { headline: `Shortest window: [${win.join(', ')}] · length ${best}`, lines: [`Indexes ${bestL}–${bestR} sum to ${win.reduce((x, y) => x + y, 0)} ≥ ${target}`], cells: a.map((v, i) => ({ label: `${v}`, kind: i >= bestL && i <= bestR ? 'ok' : '' })), trace }
  }
}

// 79 — trapping rain water two pointers
E['container-water'] = {
  title: 'Rooftop Water Tank Estimator',
  intro: 'Water above a bar is limited by the lower of the tallest bar to its left and right. Two pointers move the shorter side inward, tracking the max height seen — O(n) time and O(1) extra space.',
  tryThis: ['Estimate the default skyline.', 'Use a flat row "3, 3, 3, 3" — no water is trapped.', 'Use "5, 0, 0, 5" to trap 10 units in the gap.'],
  fields: [F('heights', 'Rooftop heights', '0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1')],
  actions: [{ label: 'Estimate trapped water', kind: 'primary' }],
  run: ({ values }) => {
    const h = nums(values.heights)
    if (h.length < 2) return { headline: 'Need at least 2 rooftops', lines: [], trace: ['[warn] too few bars'] }
    let l = 0, r = h.length - 1, leftMax = 0, rightMax = 0, total = 0
    const water = Array(h.length).fill(0), trace = []
    while (l < r) {
      if (h[l] <= h[r]) {
        if (h[l] >= leftMax) leftMax = h[l]
        else { water[l] = leftMax - h[l]; total += water[l] }
        trace.push(`l=${l} h=${h[l]} leftMax=${leftMax} → water ${water[l]}`)
        l++
      } else {
        if (h[r] >= rightMax) rightMax = h[r]
        else { water[r] = rightMax - h[r]; total += water[r] }
        trace.push(`r=${r} h=${h[r]} rightMax=${rightMax} → water ${water[r]}`)
        r--
      }
    }
    return {
      headline: `Trapped water: ${total} unit(s)`,
      lines: [`Water per bar: [${water.join(', ')}]`, `${h.length} rooftops scanned in O(n) time and O(1) space`],
      cells: water.map((w, i) => ({ label: `${h[i]}+${w}`, kind: w > 0 ? 'ok' : '' })),
      trace
    }
  }
}

// 80 — two pointers pairs in sorted array
E['sum-pairs'] = {
  title: 'Dance Floor Partner Matcher',
  intro: 'With heights already sorted, one pointer starts at the shortest and one at the tallest. If the sum is too small move the left pointer up; too large move the right pointer down. Every valid pair is found in O(n).',
  tryThis: ['Find pairs summing to 7 in the default heights.', 'Change target to 8 and compare the pairs.', 'Use target 99 to see the no-pair case.'],
  fields: [F('heights', 'Sorted heights', '1, 2, 3, 4, 5, 6'), F('target', 'Target sum', '7', { type: 'number' })],
  actions: [{ label: 'Find pairs', kind: 'primary' }],
  run: ({ values }) => {
    const a = nums(values.heights), target = Number(values.target)
    if (!a.length) return { headline: 'Enter heights first', lines: [], trace: ['[warn] empty input'] }
    if (a.some((v, i) => i && v < a[i - 1])) return { headline: 'Heights must be sorted ascending', lines: ['Sort the array first — that is what makes two pointers valid.'], trace: ['[warn] not sorted'] }
    let l = 0, r = a.length - 1
    const pairs = [], trace = []
    while (l < r) {
      const sum = a[l] + a[r]
      trace.push(`l=${l} (${a[l]}) + r=${r} (${a[r]}) = ${sum}`)
      if (sum === target) { pairs.push([a[l], a[r]]); trace.push(`[ok] pair ${a[l]} + ${a[r]} = ${target}`); l++; r-- }
      else if (sum < target) l++
      else r--
    }
    return {
      headline: pairs.length ? `${pairs.length} pair(s): ${pairs.map(p => `(${p[0]}, ${p[1]})`).join(', ')}` : `No pairs sum to ${target}`,
      lines: [`Two pointers met after scanning ${a.length} heights`, 'O(n) time, O(1) extra space'],
      cells: pairs.flat().map(v => ({ label: `${v}`, kind: 'ok' })),
      trace
    }
  }
}

// 81 — reverse only vowels two pointers
E['reverse-vowels'] = {
  title: 'Vowel Reverser 3000',
  intro: 'One pointer scans from the left and one from the right. Skip consonants on both ends, swap when both land on vowels, and stop when the pointers cross — O(n) time and O(1) space.',
  tryThis: ['Reverse the vowels in the default sentence.', 'Try "aeiou" → "uoiea".', 'Try "rhythm" — no vowels, no swaps.'],
  fields: [F('text', 'Sentence', 'BuildLab is ridiculously fun')],
  actions: [{ label: 'Reverse vowels', kind: 'primary' }],
  run: ({ values }) => {
    const s = values.text || ''
    if (!s.length) return { headline: 'Enter a sentence first', lines: [], trace: ['[warn] empty input'] }
    const arr = [...s], isVowel = (c) => 'aeiouAEIOU'.includes(c)
    let i = 0, j = arr.length - 1, swaps = 0
    const trace = []
    while (i < j) {
      if (!isVowel(arr[i])) { i++; continue }
      if (!isVowel(arr[j])) { j--; continue }
      if (isVowel(arr[i]) && isVowel(arr[j])) { [arr[i], arr[j]] = [arr[j], arr[i]]; trace.push(`swap ${arr[j]}@${i} ↔ ${arr[i]}@${j}`); swaps++; i++; j-- }
    }
    trace.push(`${swaps} swap(s); pointers met with no remaining work`)
    return { headline: arr.join(''), lines: [`${swaps} vowel swap(s) · O(n) with two pointers`], cells: [...s].map((c, idx) => ({ label: c === ' ' ? '·' : c, kind: isVowel(c) ? 'ok' : '' })), trace }
  }
}

export const EXTRA_ENGINES = E
