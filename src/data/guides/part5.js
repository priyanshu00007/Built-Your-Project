export default {
  66: {
    isFull: true,
    summary: "Build a complete SaaS Billing & Subscription Engine with tiered plans, mid-cycle proration, idempotent invoice generation, webhook events, and feature entitlements.",
    scenario: "A team upgrades from Pro ($20/seat) to Enterprise ($50/seat) with 12 days left in the month, while a retry hits your checkout endpoint twice. You must calculate exact integer-cent proration, avoid double-charging, and unlock Enterprise features immediately.",
    scale: { throughput: "5,000 billing events/sec", memory: "Append-only ledger + idempotency store", latency: "<25ms entitlement check" },
    fileTree: [
      "src/billing/plans.js        # Tier definitions, seat pricing & feature flags",
      "src/billing/proration.js    # Integer-cent mid-cycle credit & charge math",
      "src/billing/ledger.js       # Append-only invoices & idempotent charges",
      "src/billing/webhooks.js     # Outbox event emitter for invoice.paid / failed",
      "src/billing/entitlements.js # Fast feature-gate checks with grace periods"
    ],
    tradeoffs: [
      ["Floating-Point Dollars", "Readable in logs", "Rounding penny drift ($0.1 + $0.2 !== $0.3)", "Never for financial math"],
      ["Integer Cents + Append Ledger", "Exact math & full audit trail", "Requires explicit credit/debit adjustment entries", "All SaaS billing & wallets"]
    ],
    breakIt: [
      "Trigger upgrade twice with the same idempotencyKey and confirm only 1 invoice line is created.",
      "Downgrade from 10 seats to 2 seats mid-cycle and verify credit never produces negative invoice totals."
    ],
    followUps: [
      ["Why never UPDATE a paid invoice row when refunding?", "Financial ledgers must be append-only; issue a negative credit-note/refund entry so audits always reconcile."],
      ["How do you handle payment gateway webhook delays?", "Grant temporary 'past_due' grace access for 48–72 hours while retrying dunning invoices."]
    ],
    stack: ["Node.js", "TypeScript", "PostgreSQL Schema", "Idempotency Keys", "Webhooks"],
    architecture: [
      ["Subscription API", "Validates plan transitions and requires an Idempotency-Key"],
      ["Proration Calculator", "Computes unused-time credit and remaining-period charge in integer cents"],
      ["Append-Only Ledger", "Records invoice items atomically with unique idempotency constraint"],
      ["Entitlement Cache", "Projects active plan + grace state into fast O(1) feature flags"]
    ],
    dataModel: "Sub { id, orgId, plan, seats, periodStart, periodEnd, status } | InvoiceLine { id, subId, cents, idempotencyKey }",
    steps: [
      ["Define plans & entitlements", "Map plan IDs to monthly cent prices and feature sets."],
      ["Implement integer proration", "Calculate Math.round(remainingMs / totalMs * priceCents) for credit and new charge."],
      ["Make charges idempotent", "Deduplicate repeated requests by key before appending ledger lines."],
      ["Emit billing webhooks", "Push invoice.paid / subscription.updated events for downstream services."],
      ["Wire entitlement checks", "Allow access during active or grace-period states; block when canceled."]
    ],
    complexity: { time: "O(1) proration & entitlement check", space: "O(L) ledger lines" },
    edgeCases: ["Leap-year or 28-day month lengths", "Zero-second upgrade at exact period boundary", "Duplicate webhook delivery"],
    resources: ["Stripe Engineering: Designing robust billing ledgers", "Martin Fowler: Accounting Patterns"],
    hints: [
      "Always pass periodStart and periodEnd timestamps explicitly so proration math is deterministic and testable.",
      "Store unused credit as a positive balance if a downgrade exceeds the new plan price."
    ],
    tests: [
      "Mid-cycle upgrade computes exact integer-cent net charge without float drift",
      "Replaying the same upgrade idempotencyKey returns the original invoice without double-billing",
      "Entitlement check reflects upgraded features immediately after invoice settles"
    ],
    starter: {
      js: `const PLANS = {
  starter: { cents: 0, features: ['core'] },
  pro: { cents: 2000, features: ['core', 'analytics'] },
  enterprise: { cents: 5000, features: ['core', 'analytics', 'sso', 'audit'] }
};

class BillingEngine {
  constructor() { this.subs = new Map(); this.ledger = []; this.seenKeys = new Set(); }
  subscribe(orgId, plan, now = 0, periodMs = 30 * 86400000) {
    const sub = { orgId, plan, periodStart: now, periodEnd: now + periodMs, status: 'active' };
    this.subs.set(orgId, sub);
    this.ledger.push({ orgId, type: 'charge', cents: PLANS[plan].cents, desc: 'Initial ' + plan });
    return sub;
  }
  upgrade(orgId, nextPlan, now, idempotencyKey) {
    if (this.seenKeys.has(idempotencyKey)) return { deduplicated: true };
    const sub = this.subs.get(orgId);
    const total = sub.periodEnd - sub.periodStart;
    const rem = Math.max(0, sub.periodEnd - now);
    const credit = Math.round((rem / total) * PLANS[sub.plan].cents);
    const charge = Math.round((rem / total) * PLANS[nextPlan].cents);
    const netCents = charge - credit;
    this.seenKeys.add(idempotencyKey);
    sub.plan = nextPlan;
    this.ledger.push({ orgId, type: 'proration', cents: netCents, key: idempotencyKey });
    return { orgId, nextPlan, credit, charge, netCents };
  }
  canUse(orgId, feature) {
    const sub = this.subs.get(orgId);
    return !!sub && sub.status === 'active' && PLANS[sub.plan].features.includes(feature);
  }
}

const b = new BillingEngine();
b.subscribe('acme', 'pro', 0);
console.log('Upgrade:', b.upgrade('acme', 'enterprise', 15 * 86400000, 'req-1'));
console.log('Retry:', b.upgrade('acme', 'enterprise', 15 * 86400000, 'req-1'));
console.log('Has SSO?', b.canUse('acme', 'sso'));`,
      py: `PLANS = {"pro": 2000, "enterprise": 5000}\n\ndef prorate(old_cents, new_cents, rem_ratio):\n    return round(new_cents * rem_ratio) - round(old_cents * rem_ratio)`
    },
    playground: "generic",
    xp: 350,
    topics: ["Hash", "Queue"]
  },

  67: {
    isFull: true,
    summary: "Build the full core of a Real-Time Team Chat system (Slack-lite): channels, monotonic message sequencing, threaded replies, presence heartbeats, and optimistic client reconciliation.",
    scenario: "Alice and Bob message simultaneously in #engineering while Bob temporarily switches Wi-Fi. Every participant must see messages in identical causal order, with zero duplicate bubbles when Bob's optimistic message gets ACKed.",
    scale: { throughput: "50,000 msgs/sec across channels", memory: "~2 KB/active socket", latency: "<50ms fanout p95" },
    fileTree: [
      "src/chat/sequencer.js   # Per-channel monotonic seq ID generator",
      "src/chat/channels.js    # Pub/sub room membership & fanout router",
      "src/chat/threads.js     # Parent-child thread aggregation",
      "src/chat/presence.js    # TTL-based online/idle heartbeat tracker",
      "src/chat/clientSync.js  # Optimistic tempId -> server seq reconciliation"
    ],
    tradeoffs: [
      ["Client Timestamps for Order", "Zero server coordination", "Skewed clocks reorder replies before questions", "Never for multi-user chat"],
      ["Per-Channel Monotonic Seq", "Total deterministic order & gap detection", "Requires single sequencer/partition per room", "Slack, Discord, Teams"]
    ],
    breakIt: [
      "Drop message seq #4 on the client and verify the client detects the gap [3 -> 5] and requests backfill.",
      "Send an offline message twice with the same clientNonce and confirm only 1 message is stored."
    ],
    followUps: [
      ["How does Discord scale sequences across millions of channels?", "Partition channels by channelId onto stateful actor/shard processes so each channel's sequencer runs single-threaded in memory."],
      ["How do you avoid thundering herds on presence updates?", "Batch presence diffs every 2–5 seconds and only push to members viewing the active workspace."]
    ],
    stack: ["WebSockets", "Node.js", "Pub/Sub", "Monotonic Seq", "TTL Presence"],
    architecture: [
      ["Client Optimistic Store", "Renders pending message with clientNonce immediately"],
      ["Channel Sequencer", "Deduplicates by clientNonce and assigns channelSeq++"],
      ["Thread & History Store", "Appends message and updates parent replyCount"],
      ["Presence Heartbeat Service", "Marks users offline automatically when heartbeat TTL expires"]
    ],
    dataModel: "Message { channelId, seq, clientNonce, parentSeq?, author, text, ts }",
    steps: [
      ["Assign per-channel seq IDs", "Ensure every committed message gets an unbroken 1, 2, 3... sequence."],
      ["Deduplicate by clientNonce", "Return existing message if client retries after a dropped ACK."],
      ["Support threaded replies", "Link replies via parentSeq and track unread/reply counters."],
      ["Implement presence heartbeats", "Sweep expired user leases on tick."],
      ["Reconcile optimistic UI", "Replace pending clientNonce bubble with confirmed server seq."]
    ],
    complexity: { time: "O(1) send & seq, O(M) fanout", space: "O(H) message history" },
    edgeCases: ["Out-of-order WebSocket frames", "Zombie sockets without close frame", "Duplicate retries"],
    resources: ["Discord: How Discord Stores Trillions of Messages", "Slack Real-Time Messaging architecture"],
    hints: [
      "Separate clientNonce (dedup) from server seq (display order).",
      "If clientLastSeq + 1 !== incoming.seq, trigger a fetchMissing(lastSeq + 1, incoming.seq - 1)."
    ],
    tests: [
      "Two concurrent senders receive identical server-assigned sequence order",
      "Retrying with the same clientNonce does not duplicate messages in the channel",
      "Presence sweeps mark stale users offline after heartbeat timeout"
    ],
    starter: {
      js: `class ChatServer {
  constructor() { this.channels = new Map(); this.presence = new Map(); }
  send(channelId, author, text, clientNonce, parentSeq = null) {
    if (!this.channels.has(channelId)) this.channels.set(channelId, { seq: 0, msgs: [], nonces: new Map() });
    const ch = this.channels.get(channelId);
    if (ch.nonces.has(clientNonce)) return ch.nonces.get(clientNonce);
    const msg = { channelId, seq: ++ch.seq, clientNonce, parentSeq, author, text };
    ch.msgs.push(msg);
    ch.nonces.set(clientNonce, msg);
    return msg;
  }
  heartbeat(userId, now = Date.now()) { this.presence.set(userId, now + 30000); }
  onlineUsers(now = Date.now()) { return [...this.presence.entries()].filter(([, exp]) => exp > now).map(([u]) => u); }
}

const chat = new ChatServer();
chat.heartbeat('alice', 1000);
console.log(chat.send('eng', 'alice', 'Deploy started', 'n1'));
console.log(chat.send('eng', 'alice', 'Deploy started', 'n1'));
console.log('Online:', chat.onlineUsers(5000));`,
      py: `class ChatRoom:\n    def __init__(self):\n        self.seq = 0\n        self.msgs = []`
    },
    playground: "generic",
    xp: 350,
    topics: ["Queue", "Hash", "Tree"]
  },

  68: {
    isFull: true,
    summary: "Build a Linear-style Kanban Issue Tracker engine with fractional indexing for O(1) drag-and-drop reordering, multi-filter queries, and full Undo/Redo history.",
    scenario: "Dragging a card between two cards in a 5,000-issue board shouldn't rewrite 5,000 position numbers in the database. Use fractional indexing + Command-pattern undo/redo.",
    scale: { throughput: "60fps drag reorder", memory: "O(issues) in normalized store", latency: "O(1) single-row move" },
    fileTree: [
      "src/kanban/orderKey.js   # Midpoint fractional index generator",
      "src/kanban/boardStore.js # Normalized columns & issue map",
      "src/kanban/commands.js   # Reversible Move/Edit/Create Undo-Redo stack",
      "src/kanban/query.js      # Filter by assignee, priority & text search"
    ],
    tradeoffs: [
      ["Integer Positions (1, 2, 3...)", "Simple sorting", "Moving card #500 to #1 shifts 500 rows", "Tiny lists (<20 items)"],
      ["Fractional Indexing (Midpoints)", "O(1) single-card update on reorder", "Keys grow longer after repeated inserts (needs rebalance)", "Trello, Linear, Notion"]
    ],
    breakIt: [
      "Insert 30 cards repeatedly between the exact same two neighbors and watch precision/rebalancing.",
      "Move card across columns, hit Undo twice, then Redo once and verify exact order."
    ],
    followUps: [
      ["How do you prevent precision exhaustion in numeric fractional keys?", "Use base-62 lexicographical strings (e.g. 'a0', 'a0V') or run a background rebalance when key length > 32."],
      ["How do you store Undo/Redo cleanly?", "Push inverse command closures or { before, after } patches onto undoStack and clear redoStack on new edits."]
    ],
    stack: ["React", "TypeScript", "Fractional Indexing", "Undo/Redo Stacks"],
    architecture: [
      ["Normalized Store", "Maps issueId -> Issue and sorts columns by orderKey"],
      ["Fractional Orderer", "Computes midpoint between prev.orderKey and next.orderKey"],
      ["Command History", "Records reversible move/edit operations on undo & redo stacks"],
      ["Filter Pipeline", "Applies priority, status, and text search without mutating board"]
    ],
    dataModel: "Issue { id, title, column, orderKey: number, priority } | Command { undo(), redo() }",
    steps: [
      ["Implement midpoint key generator", "Compute (prev + next) / 2, handling start/end boundaries cleanly."],
      ["Build moveIssue(id, col, targetIdx)", "Compute new orderKey from target neighbors in O(1)."],
      ["Add Command Undo/Redo stacks", "Wrap create, edit, and move in reversible commands."],
      ["Add multi-criteria filter", "Filter sorted column views cleanly."]
    ],
    complexity: { time: "O(1) move, O(N log N) initial sort", space: "O(N + H) issues + history" },
    edgeCases: ["Moving into an empty column", "Moving a card to its own current position", "Undo stack cap"],
    resources: ["Figma: Realtime Editing & Fractional Indexing", "Linear sync engine talks"],
    hints: [
      "When moving within the same column, exclude the moved card before reading prev/next neighbors.",
      "Always clear redoStack whenever a fresh user mutation happens."
    ],
    tests: [
      "Reordering a card updates only 1 issue's orderKey",
      "Undo restores exact previous column and neighbor position",
      "Redo reapplies the undone move cleanly"
    ],
    starter: {
      js: `class KanbanBoard {
  constructor() { this.issues = new Map(); this.undoStack = []; this.redoStack = []; }
  add(id, title, col = 'todo', orderKey = (this.issues.size + 1) * 1000) {
    this.issues.set(id, { id, title, col, orderKey });
  }
  colIssues(col) { return [...this.issues.values()].filter(i => i.col === col).sort((a, b) => a.orderKey - b.orderKey); }
  move(id, toCol, afterKey = null, beforeKey = null) {
    const item = this.issues.get(id);
    const prev = { col: item.col, orderKey: item.orderKey };
    const nextKey = afterKey === null && beforeKey === null ? 1000
      : afterKey === null ? beforeKey / 2
      : beforeKey === null ? afterKey + 1000
      : (afterKey + beforeKey) / 2;
    const apply = (col, k) => { item.col = col; item.orderKey = k; };
    apply(toCol, nextKey);
    this.undoStack.push({ undo: () => apply(prev.col, prev.orderKey), redo: () => apply(toCol, nextKey) });
    this.redoStack = [];
  }
  undo() { const cmd = this.undoStack.pop(); if (cmd) { cmd.undo(); this.redoStack.push(cmd); } }
}

const kb = new KanbanBoard();
kb.add('ISS-1', 'Auth'); kb.add('ISS-2', 'Billing'); kb.add('ISS-3', 'Search');
kb.move('ISS-3', 'todo', 1000, 2000);
console.log('Order:', kb.colIssues('todo').map(i => i.id + ':' + i.orderKey));
kb.undo();
console.log('After Undo:', kb.colIssues('todo').map(i => i.id));`,
      py: `def midpoint(a, b):\n    return (a + b) / 2`
    },
    playground: "generic",
    xp: 320,
    topics: ["Stack", "Array"]
  },

  69: {
    isFull: true,
    summary: "Build a Local-First Markdown Knowledge Base (Obsidian-lite) with [[wikilink]] parsing, bidirectional backlinks graph, instant prefix search, and cycle-safe graph traversal.",
    scenario: "A researcher maintains 2,000 linked markdown notes offline. Renaming a note must update backlinks cleanly, and typing 3 letters must surface matching titles and graph neighbors instantaneously.",
    scale: { throughput: "2,000+ notes indexed in <20ms", memory: "In-memory graph + Trie", latency: "<2ms search keystroke" },
    fileTree: [
      "src/notes/parser.js     # Extract [[wikilinks]] & #tags from markdown",
      "src/notes/graph.js      # Forward links & reverse backlinks adjacency index",
      "src/notes/searchTrie.js # Fast prefix + fuzzy note title index",
      "src/notes/storage.js    # Incremental save & JSON vault exporter"
    ],
    tradeoffs: [
      ["Full-Scan Regex on Search", "Zero index maintenance", "Lags on 5,000+ notes during typing", "Small note apps (<100 notes)"],
      ["Inverted Index + Graph Map", "O(1) backlinks & instant prefix match", "Must update edges when note saves/deletes", "Obsidian, Roam, Logseq"]
    ],
    breakIt: [
      "Link Note A -> Note B -> Note A (cycle) and traverse 2-hop neighbors without infinite recursion.",
      "Delete Note B and confirm Note A's dangling link doesn't crash backlink queries."
    ],
    followUps: [
      ["How do you update the backlink graph efficiently on edit?", "Diff oldLinks vs newLinks for the edited note and only add/remove changed edges."],
      ["How would you detect orphan notes?", "Any node with inDegree === 0 and outDegree === 0 in the bidirectional graph."]
    ],
    stack: ["TypeScript", "Trie", "Directed Graph", "IndexedDB"],
    architecture: [
      ["Markdown Parser", "Extracts [[Target Note]] references and #tags"],
      ["Adjacency Graph", "Maintains forwardEdges[id] and backlinks[id] Sets"],
      ["Title Trie Index", "Powers instant Cmd+O quick-switcher search"],
      ["BFS Explorer", "Finds N-hop connected notes and shortest path between ideas"]
    ],
    dataModel: "Note { id, title, body, links: Set<id> } | Backlinks: Map<id, Set<id>>",
    steps: [
      ["Parse [[wikilinks]]", "Extract bracketed note references with regex while ignoring code blocks."],
      ["Maintain forward & reverse maps", "Diff links on every note upsert so backlinks stay O(1)."],
      ["Index titles for fast search", "Return ranked prefix/substring matches."],
      ["Implement BFS N-hop explorer", "Use a visited Set to traverse cyclic note graphs safely."]
    ],
    complexity: { time: "O(L) update, O(1) backlink lookup", space: "O(V + E) notes & links" },
    edgeCases: ["Self-links [[Note A]] inside Note A", "Cycles A <-> B", "Links to non-existent notes"],
    resources: ["Networked thought & Roam/Obsidian data structures", "Graph BFS shortest path"],
    hints: [
      "Normalize note titles (trim + lowercase) as graph keys so [[Redis]] and [[redis]] link cleanly.",
      "Use a visited Set in BFS so cyclic links never loop forever."
    ],
    tests: [
      "Saving Note A with [[Note B]] automatically registers Note A in Note B's backlinks",
      "Editing Note A to remove [[Note B]] removes the stale backlink edge",
      "BFS neighbor search terminates cleanly on cyclic note references"
    ],
    starter: {
      js: `class Vault {
  constructor() { this.notes = new Map(); this.fwd = new Map(); this.back = new Map(); }
  parseLinks(md) { return [...md.matchAll(/\\[\\[([^\\]]+)\\]\\]/g)].map(m => m[1].trim().toLowerCase()); }
  save(title, body) {
    const id = title.toLowerCase();
    const oldLinks = this.fwd.get(id) || new Set();
    for (const target of oldLinks) this.back.get(target)?.delete(id);
    const nextLinks = new Set(this.parseLinks(body));
    this.fwd.set(id, nextLinks);
    for (const target of nextLinks) {
      if (!this.back.has(target)) this.back.set(target, new Set());
      this.back.get(target).add(id);
    }
    this.notes.set(id, { title, body });
  }
  backlinks(title) { return [...(this.back.get(title.toLowerCase()) || [])]; }
}

const v = new Vault();
v.save('Caching', 'Use [[Redis]] and [[LRU Cache]].');
v.save('Gateway', 'Protects backend with [[Redis]].');
console.log('Backlinks for Redis:', v.backlinks('Redis'));`,
      py: `import re\ndef extract_links(md): return re.findall(r"\\[\\[([^\\]]+)\\]\\]", md)`
    },
    playground: "generic",
    xp: 320,
    topics: ["Graph", "Trie", "String"]
  },

  70: {
    isFull: true,
    summary: "Build a Distributed Task Queue & Worker Engine supporting delayed jobs, lease timeouts, visibility recovery, jittered retries, and a Dead Letter Queue.",
    scenario: "10,000 video transcode and email jobs arrive concurrently. If a worker crashes mid-job without acking, the job must become visible again after its lease expires—without losing jobs or starving urgent queues.",
    scale: { throughput: "15,000 jobs/sec", memory: "Min-Heap delayed queue + lease map", latency: "<5ms enqueue/claim" },
    fileTree: [
      "src/queue/minHeap.js    # Priority + runAt binary min-heap",
      "src/queue/broker.js     # Enqueue, claim with visibility lease, ack/nack",
      "src/queue/reaper.js     # Reclaims expired in-flight worker leases",
      "src/queue/dlq.js        # Dead-letter storage & manual replay"
    ],
    tradeoffs: [
      ["Fire-and-Forget Async", "Zero broker code", "Process restart loses all in-flight jobs", "Dispensable analytics pings"],
      ["Visibility Timeout + Heap + DLQ", "At-least-once delivery & automatic crash recovery", "Consumers must be idempotent", "Emails, billing, media jobs"]
    ],
    breakIt: [
      "Worker claims job #1, crashes before ack(), advance clock past visibilityTimeout, and verify Worker #2 reclaims it.",
      "Nack a job 3 times and confirm it moves cleanly to the Dead Letter Queue."
    ],
    followUps: [
      ["Why does at-least-once delivery require idempotent workers?", "If a worker finishes the side effect right before its lease expires, another worker may re-run the job."],
      ["How do you prevent a 'poison pill' job from crashing workers forever?", "Enforce maxAttempts and route repeated failures to a Dead Letter Queue."]
    ],
    stack: ["Node.js", "TypeScript", "Min-Heap", "Visibility Timeout", "DLQ"],
    architecture: [
      ["Producer API", "Enqueues job with priority, delayMs, and maxAttempts"],
      ["Delayed Min-Heap", "Orders ready & scheduled jobs by runAt timestamp"],
      ["In-Flight Lease Table", "Tracks claimed jobs and leaseExpiresAt"],
      ["Reaper & DLQ", "Re-queues expired leases or moves exhausted jobs to DLQ"]
    ],
    dataModel: "Job { id, payload, attempts, maxAttempts, runAt, leaseUntil?, status }",
    steps: [
      ["Build Min-Heap ordered by runAt", "Pop next job only when job.runAt <= now."],
      ["Implement claim(workerId, leaseMs)", "Move job from ready heap to in-flight map with leaseUntil."],
      ["Implement ack() and nack()", "Delete on ack; reschedule with exponential backoff or move to DLQ on nack."],
      ["Run lease reaper", "Re-enqueue any in-flight job where now > leaseUntil."]
    ],
    complexity: { time: "O(log N) enqueue/claim", space: "O(N) active + DLQ jobs" },
    edgeCases: ["Worker acks a job whose lease already expired", "Negative delay", "Poison pill job"],
    resources: ["AWS SQS Visibility Timeout internals", "BullMQ / Celery architecture"],
    hints: [
      "Check that the worker's lease token matches before honoring ack() so a slow zombie worker can't delete a reassigned job.",
      "Increment attempts on claim (not just nack) so crash loops also hit maxAttempts."
    ],
    tests: [
      "Delayed jobs stay hidden until runAt <= now",
      "Expired worker lease automatically returns job to queue",
      "Jobs exceeding maxAttempts move to the Dead Letter Queue"
    ],
    starter: {
      js: `class TaskQueue {
  constructor(maxAttempts = 3) { this.ready = []; this.inFlight = new Map(); this.dlq = []; this.maxAttempts = maxAttempts; }
  enqueue(id, payload, runAt = Date.now()) {
    this.ready.push({ id, payload, attempts: 0, runAt });
    this.ready.sort((a, b) => a.runAt - b.runAt);
  }
  claim(now = Date.now(), leaseMs = 5000) {
    this.reap(now);
    if (!this.ready.length || this.ready[0].runAt > now) return null;
    const job = this.ready.shift();
    job.attempts++;
    if (job.attempts > this.maxAttempts) { this.dlq.push(job); return this.claim(now, leaseMs); }
    job.leaseUntil = now + leaseMs;
    this.inFlight.set(job.id, job);
    return job;
  }
  ack(id) { return this.inFlight.delete(id); }
  reap(now = Date.now()) {
    for (const [id, job] of this.inFlight) {
      if (job.leaseUntil <= now) { this.inFlight.delete(id); job.runAt = now; this.ready.push(job); }
    }
    this.ready.sort((a, b) => a.runAt - b.runAt);
  }
}

const q = new TaskQueue(2);
q.enqueue('j1', { email: 'hi@acme.dev' }, 100);
const c1 = q.claim(100, 1000);
console.log('Claim 1:', c1.id, 'attempt', c1.attempts);
console.log('Reclaimed after crash:', q.claim(1200, 1000).attempts);`,
      py: `import heapq\n# Min-heap keyed by (run_at, job_id)`
    },
    playground: "generic",
    xp: 350,
    topics: ["Heap", "Queue", "Hash"]
  },

  71: {
    isFull: true,
    summary: "Build an End-to-End RAG Document Studio: overlapping text chunker, TF-IDF cosine vector index, hybrid keyword+semantic retrieval, grounded prompt builder, and recall evaluator.",
    scenario: "Users ask questions over 500 pages of internal engineering runbooks. Naively stuffing 1 doc fails on cross-section answers, while ungrounded prompts hallucinate fake CLI flags.",
    scale: { throughput: "10,000 chunks searched in <15ms", memory: "Sparse TF-IDF / dense float32 vectors", latency: "<20ms retrieval" },
    fileTree: [
      "src/rag/chunker.js    # Sentence-aware sliding window chunker with overlap",
      "src/rag/vectorizer.js # TF-IDF / bag-of-words cosine similarity engine",
      "src/rag/retriever.js  # Top-K ranker with metadata & score threshold",
      "src/rag/prompt.js     # Grounded context assembler with [doc#chunk] citations",
      "src/rag/eval.js       # Recall@K & faithfulness test harness"
    ],
    tradeoffs: [
      ["Fixed 500-char Hard Split", "Trivial loop", "Cuts sentences & code blocks mid-thought", "Never for docs"],
      ["Overlapping Semantic Chunks + Hybrid Score", "Preserves boundary context & exact symbol hits", "Slightly more storage (~15% overlap)", "Production RAG pipelines"]
    ],
    breakIt: [
      "Query an unknown topic not in the corpus and verify the similarity threshold triggers 'I do not have enough context' instead of hallucinating.",
      "Split a key fact right across chunk boundaries and confirm overlap preserves retrieval."
    ],
    followUps: [
      ["Why combine BM25/keyword scoring with vector embeddings?", "Dense vectors miss exact error codes like ERR_409_CONFLICT; hybrid search (Reciprocal Rank Fusion) captures both."],
      ["How do you measure RAG quality without guessing?", "Track Retrieval Recall@K on labeled Q&A pairs separately from Answer Faithfulness."]
    ],
    stack: ["TypeScript", "Cosine Similarity", "TF-IDF / Embeddings", "Eval Harness"],
    architecture: [
      ["Document Chunker", "Splits docs into overlapping windows preserving sentence boundaries"],
      ["Vector & Term Index", "Builds normalized term-frequency vectors per chunk"],
      ["Top-K Retriever", "Ranks chunks by cosine similarity and filters below minScore"],
      ["Grounded Prompt & Eval", "Injects [source] citations and scores Recall@K"]
    ],
    dataModel: "Chunk { id, docId, text, vec: Map<term, weight> } | Hit { chunk, score }",
    steps: [
      ["Implement sliding-window chunker", "Split words into size=W with overlap=O."],
      ["Compute TF-IDF cosine similarity", "Normalize vectors and take dot product."],
      ["Retrieve Top-K above threshold", "Reject low-confidence chunks to prevent hallucinations."],
      ["Assemble cited prompt + eval Recall@K", "Include [docId] tags and score retrieval accuracy."]
    ],
    complexity: { time: "O(C * T) scan or O(log C) HNSW", space: "O(C * V) sparse terms" },
    edgeCases: ["Empty query", "Stopwords dominating similarity", "No chunk above confidence threshold"],
    resources: ["Anthropic: Contextual Retrieval", "Pinecone: Chunking Strategies for LLM Apps"],
    hints: [
      "L2-normalize every chunk vector once at index time so query similarity is just a fast dot product.",
      "Always include a minimum score cutoff so off-topic questions don't force irrelevant context."
    ],
    tests: [
      "Overlap preserves keywords spanning chunk boundaries",
      "Top-K returns highest cosine similarity chunks in descending order",
      "Off-topic queries return empty hits below confidence threshold"
    ],
    starter: {
      js: `function vec(text) {
  const m = new Map();
  for (const w of text.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(/\\s+/).filter(Boolean)) m.set(w, (m.get(w) || 0) + 1);
  return m;
}
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of a) { na += v * v; if (b.has(k)) dot += v * b.get(k); }
  for (const v of b.values()) nb += v * v;
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}
const docs = [
  { id: 'runbook-1', text: 'Use Redis Lua scripts for atomic rate limiting on the LLM gateway.' },
  { id: 'runbook-2', text: 'Billing proration calculates integer cents over remaining period.' }
];
const q = vec('atomic rate limiting redis');
const ranked = docs.map(d => ({ id: d.id, score: +cosine(q, vec(d.text)).toFixed(3) })).sort((a, b) => b.score - a.score);
console.log('Top hits:', ranked);`,
      py: `import math, collections\ndef cosine(a, b): ...`
    },
    playground: "generic",
    xp: 360,
    topics: ["Array", "Hash", "String"]
  },

  72: {
    summary: "Implement a secure Auth Session Manager with short-lived access tokens, rotating refresh tokens, reuse detection, and RBAC permission checks.",
    scenario: "If a refresh token is stolen and replayed after the legitimate user already rotated it, your auth server must detect the reuse and revoke the entire token family immediately.",
    scale: { throughput: "30,000 auth checks/sec", memory: "O(activeSessions)", latency: "<2ms RBAC verify" },
    tradeoffs: [
      ["Long-Lived Stateless JWTs", "Zero DB reads", "Impossible to revoke immediately if stolen", "Low-risk public demos"],
      ["Short Access JWT + Rotating Refresh Family", "Instant theft detection & revocation", "Stores refresh family state server-side", "Production web/mobile apps"]
    ],
    breakIt: [
      "Rotate refresh token T1 -> T2, then replay T1 and confirm the entire session family is revoked."
    ],
    followUps: [
      ["Why revoke the whole family on refresh reuse?", "Either the thief or the user holds an invalid token; revoking forces clean re-authentication."],
      ["How do you model RBAC cleanly?", "Map Role -> Set<Permission> (e.g. 'billing:write') rather than scattering if (role === 'admin') everywhere."]
    ],
    stack: ["Node.js", "Crypto", "RBAC", "Token Rotation"],
    architecture: [
      ["Token Issuer", "Creates 15m access token + opaque refresh token tied to familyId"],
      ["Rotation Guard", "Marks old refresh token used; revokes family if already used"],
      ["RBAC Policy Engine", "Checks role permissions against required action"]
    ],
    dataModel: "SessionFamily { familyId, userId, currentTokenHash, usedTokens: Set, revoked }",
    steps: [
      ["Issue token pair", "Create short-lived access payload and rotating refresh token."],
      ["Rotate on refresh", "Invalidate previous token and issue successor."],
      ["Detect reuse theft", "Revoke entire family if an already-used token is presented."],
      ["Enforce RBAC", "Resolve role -> permission set in O(1)."]
    ],
    complexity: { time: "O(1) verify & rotate", space: "O(S) active sessions" },
    edgeCases: ["Expired access token", "Concurrent refresh race", "Revoked user"],
    resources: ["OAuth 2.0 Security Best Current Practice", "Auth0 Refresh Token Rotation"],
    hints: ["Store hashes of refresh tokens, never raw tokens.", "Keep used tokens inside the family record to catch replays."],
    tests: ["Rotating refresh token invalidates the previous token", "Replaying a used refresh token revokes the entire session family", "RBAC denies unauthorized roles"],
    starter: {
      js: `class AuthService {
  constructor() { this.families = new Map(); this.seq = 0; }
  login(userId, role) {
    const fid = 'fam_' + (++this.seq), tok = 'rt_' + (++this.seq);
    this.families.set(fid, { userId, role, current: tok, used: new Set(), revoked: false });
    return { fid, refreshToken: tok };
  }
  refresh(fid, token) {
    const fam = this.families.get(fid);
    if (!fam || fam.revoked) throw new Error('Session revoked');
    if (fam.used.has(token)) { fam.revoked = true; throw new Error('Reuse detected: family revoked!'); }
    if (fam.current !== token) throw new Error('Invalid token');
    fam.used.add(token);
    fam.current = 'rt_' + (++this.seq);
    return fam.current;
  }
}
const auth = new AuthService();
const s = auth.login('u1', 'editor');
const t2 = auth.refresh(s.fid, s.refreshToken);
console.log('Rotated to:', t2);`
    },
    playground: "generic",
    xp: 140,
    topics: ["Hash"]
  },

  73: {
    summary: "Build an In-Memory SQL Query Engine supporting SELECT projection, WHERE filtering, HASH JOIN, GROUP BY aggregation, and ORDER BY + LIMIT.",
    scenario: "Before relying on Postgres blindly, understand what a query planner actually executes under the hood when joining two tables and grouping results.",
    scale: { throughput: "50,000 rows joined in <25ms", memory: "Hash table on smaller join table", latency: "O(N + M) hash join" },
    tradeoffs: [
      ["Nested Loop Join", "O(1) extra memory", "O(N * M) — explodes on large tables", "Tiny tables or indexed inner probes"],
      ["Hash Join", "O(N + M) linear join speed", "Builds O(min(N,M)) hash table in RAM", "Equi-joins in analytical engines"]
    ],
    breakIt: ["Join two tables where keys have multiple matching rows (1-to-many) and empty right matches."],
    followUps: [["Which table goes into the Hash Join build phase?", "Always the smaller table to minimize memory footprint."]],
    stack: ["TypeScript", "Hash Join", "Aggregation", "Query Pipeline"],
    architecture: [
      ["Filter Operator", "Streams rows matching WHERE predicate"],
      ["Hash Join Operator", "Builds Map<key, Row[]> on smaller relation, probes with larger"],
      ["Group & Aggregate", "Buckets rows by GROUP BY key and computes COUNT/SUM/AVG"],
      ["Sort & Limit", "Orders output rows and slices top N"]
    ],
    dataModel: "Table: Row[] | QueryPlan { from, join?, where?, groupBy?, orderBy?, limit? }",
    steps: [
      ["Filter rows with WHERE", "Apply predicate early (predicate pushdown)."],
      ["Implement O(N+M) Hash Join", "Index smaller table by join key, probe with outer rows."],
      ["Aggregate with GROUP BY", "Maintain accumulator map per group key."],
      ["Sort & slice LIMIT", "Sort final tuples cleanly."]
    ],
    complexity: { time: "O(N + M + G log G)", space: "O(min(N, M) + G)" },
    edgeCases: ["Empty table join", "NULL join keys", "Duplicate group keys"],
    resources: ["CMU Intro to Database Systems: Join Algorithms"],
    hints: ["Store arrays of rows in the hash bucket (Map<key, Row[]>) so 1-to-many joins don't overwrite matches."],
    tests: ["Hash join matches all 1-to-many rows in O(N+M)", "GROUP BY computes accurate SUM and COUNT", "ORDER BY + LIMIT returns expected top rows"],
    starter: {
      js: `function hashJoin(left, right, lKey, rKey) {
  const idx = new Map();
  for (const r of right) {
    if (!idx.has(r[rKey])) idx.set(r[rKey], []);
    idx.get(r[rKey]).push(r);
  }
  const out = [];
  for (const l of left) {
    for (const r of (idx.get(l[lKey]) || [])) out.push({ ...l, ...r });
  }
  return out;
}
console.log(hashJoin([{ id: 1, name: 'Ana' }], [{ uid: 1, total: 50 }, { uid: 1, total: 25 }], 'id', 'uid'));`
    },
    playground: "generic",
    xp: 160,
    topics: ["Hash", "Array"]
  },

  74: {
    summary: "Implement a Multiplayer Live Cursors & Presence Engine using input throttling, dead-reckoning interpolation (LERP), and stale-cursor eviction.",
    scenario: "60 mousemove events/sec per user across 40 collaborators creates 2,400 broadcasts/sec. Throttle updates to 10–15 Hz on the wire while keeping 60fps smooth cursor gliding on screen.",
    scale: { throughput: "15 Hz network / 60fps render", memory: "O(activePeers)", latency: "<50ms perceived motion" },
    tradeoffs: [
      ["Raw 60Hz Broadcast", "Exact points", "Saturates WebSocket bandwidth", "1v1 local tests"],
      ["Throttled 15Hz + LERP Interpolation", "75% less bandwidth, silky 60fps glide", "Adds ~1 frame visual smoothing lag", "Figma, Miro, Google Docs"]
    ],
    breakIt: ["Simulate a peer closing their browser tab abruptly and verify cursor fades out after TTL."],
    followUps: [["Why send normalized coordinates or document offsets instead of screen pixels?", "Different users have different monitor resolutions and scroll positions."]],
    stack: ["TypeScript", "RequestAnimationFrame", "LERP", "Throttling"],
    architecture: [
      ["Pointer Throttler", "Emits latest (x, y) at most once every 66ms"],
      ["Peer State Map", "Stores targetX, targetY, renderX, renderY, lastSeen"],
      ["LERP Render Loop", "Smoothly interpolates render -> target each animation frame"]
    ],
    dataModel: "Cursor { peerId, x, y, targetX, targetY, lastSeen }",
    steps: [
      ["Throttle outgoing coordinates", "Ensure trailing update always sends final resting position."],
      ["Interpolate with LERP", "cur + (target - cur) * alpha per frame."],
      ["Evict stale cursors", "Remove peers with now - lastSeen > ttlMs."]
    ],
    complexity: { time: "O(P) per frame", space: "O(P) active peers" },
    edgeCases: ["Trailing mouse stop lost if throttle drops last event", "Tab backgrounded pauses rAF"],
    resources: ["Figma multiplayer technology blog", "Linear interpolation (LERP) in UI animation"],
    hints: ["Always use a trailing-edge throttle so the cursor settles on the user's exact final resting point."],
    tests: ["Throttle caps emission rate while preserving final position", "LERP converges smoothly toward target coordinates", "Expired peers are pruned automatically"],
    starter: {
      js: `const lerp = (a, b, t) => a + (b - a) * t;\nlet x = 0, target = 100;\nfor (let f = 1; f <= 5; f++) { x = lerp(x, target, 0.35); console.log('Frame', f, x.toFixed(1)); }`
    },
    playground: "generic",
    xp: 140,
    topics: ["Sliding Window", "Hash"]
  },

  75: {
    summary: "Build a CLI Cron Expression Parser & Drift-Safe Job Runner supporting ranges, steps (*/5), next-run calculation, and overlapping-run guards.",
    scenario: "A scheduled report job takes 70 seconds to run on a '*/1 * * * *' (every minute) cron schedule. Without an overlap guard and drift-free next-tick calculation, jobs pile up and crash the host.",
    scale: { throughput: "1,000 cron schedules", memory: "5 bitmasks/sets per schedule", latency: "<1ms next-tick compute" },
    tradeoffs: [
      ["setInterval(60000)", "1 line of code", "Drifts over time & ignores wall-clock minutes", "Rough polling only"],
      ["Cron Field Sets + Target Timestamp", "Exact wall-clock alignment & zero drift", "Must handle month-end & DST jumps", "Job runners & CI schedulers"]
    ],
    breakIt: ["Parse '*/15 9-17 * * 1-5' and compute next 5 execution timestamps starting at Friday 16:50."],
    followUps: [["How do you prevent two runs of a slow cron job from overlapping?", "Track an inFlight boolean (skip/queue) or acquire a distributed lease lock keyed by jobId."]],
    stack: ["Node.js", "TypeScript", "Parser", "Min-Heap"],
    architecture: [
      ["Cron Field Parser", "Expands *, */step, a-b, and a,b into sorted valid sets"],
      ["Next-Tick Finder", "Advances minute-by-minute (or jumps fields) to find next match"],
      ["Drift-Safe Dispatcher", "Schedules against absolute target time and guards overlapping runs"]
    ],
    dataModel: "CronSchedule { mins: Set, hours: Set, dom: Set, months: Set, dow: Set }",
    steps: [
      ["Parse single cron field", "Support *, */n, ranges (1-5), and comma lists."],
      ["Compute nextRun(fromDate)", "Find earliest future minute matching all 5 fields."],
      ["Add overlap lock", "Skip or defer if previous invocation is still active."]
    ],
    complexity: { time: "O(1) parse, bounded nextRun search", space: "O(1) per schedule" },
    edgeCases: ["Feb 30th impossible date guard", "Overlap when job exceeds interval", "0 vs 7 for Sunday"],
    resources: ["Unix crontab(5) specification", "Kubernetes CronJob concurrencyPolicy"],
    hints: ["Normalize Sunday 7 -> 0 during parsing.", "Cap search iterations (e.g. 4 years) so impossible dates like Feb 30 fail fast instead of looping forever."],
    tests: [
      "Parses wildcards, steps (*/15), ranges (9-17), and lists (1,3,5)",
      "Computes accurate next run across midnight and weekend boundaries",
      "Overlap guard prevents concurrent execution of the same job"
    ],
    starter: {
      js: `function parseField(expr, min, max) {
  const out = new Set();
  for (const part of expr.split(',')) {
    const [range, stepStr] = part.split('/');
    const step = stepStr ? Number(stepStr) : 1;
    let [lo, hi] = range === '*' ? [min, max] : range.includes('-') ? range.split('-').map(Number) : [Number(range), Number(range)];
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}
console.log('*/15 mins:', parseField('*/15', 0, 59));
console.log('Weekdays:', parseField('1-5', 0, 6));`
    },
    playground: "generic",
    xp: 140,
    topics: ["Array", "Heap"]
  }
}