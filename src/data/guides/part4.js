export default {
  56: {
    summary: "Build an offline-first mutation queue for mobile apps that persists writes locally, retries safely on reconnect, and resolves version conflicts.",
    scenario: "A field technician updates 14 work orders inside a basement with zero cell reception. When they step outside, all 14 mutations must sync in causal order without overwriting a dispatcher's edits.",
    scale: { throughput: "200 queued ops/device", memory: "~2 MB IndexedDB/SQLite", latency: "<10ms local write" },
    tradeoffs: [
      ["Last-Write-Wins (LWW)", "Trivial server merge", "Silent data loss on offline edits", "Non-critical user preferences"],
      ["Optimistic Versioning (ETag)", "Detects true conflicts cleanly", "Requires conflict UI or merge rule", "Forms, tasks & CRM records"],
      ["CRDTs", "Conflict-free auto-merge", "Higher payload & complexity", "Collaborative text / whiteboards"]
    ],
    breakIt: [
      "Toggle network offline, edit the same record twice, then reconnect with flaky 50% packet failure.",
      "Send the exact same mutation twice after a timeout to verify idempotency keys."
    ],
    followUps: [
      ["How do you prevent duplicate writes when the network drops right after the server commits?", "Attach a client-generated UUID idempotencyKey to every queued operation and store seen keys server-side."],
      ["What if mutation #2 depends on the server-assigned ID of mutation #1?", "Use client-side temporary UUIDs mapped in a local ID translation table during sequential flush."]
    ],
    stack: ["IndexedDB / SQLite", "TypeScript", "Service Worker", "Idempotency Keys"],
    architecture: [
      ["UI Optimistic Store", "Applies changes immediately to local state with a 'pending' badge"],
      ["Persistent Outbox Queue", "Stores ordered mutations with retry count and idempotencyKey"],
      ["Connectivity & Backoff Worker", "Flushes FIFO when online using exponential backoff + jitter"],
      ["Conflict Resolver", "Compares baseVersion vs serverVersion and merges or flags conflicts"]
    ],
    dataModel: "Mutation { id, entityId, op: 'PATCH'|'CREATE', payload, baseVersion, idempotencyKey, attempts, status }",
    steps: [
      ["Persist mutations locally", "Append every user action to an ordered outbox before attempting network I/O."],
      ["Apply optimistic UI", "Update local read cache immediately so the app feels instant offline."],
      ["Flush FIFO with backoff", "Listen to online events and drain items sequentially with capped jittered backoff."],
      ["Handle 409 conflicts", "Compare baseVersion against server version and surface or auto-merge conflicting fields."]
    ],
    complexity: { time: "O(1) enqueue, O(n) flush", space: "O(q) queued mutations" },
    edgeCases: ["App killed mid-flush", "Dependent create-then-update mutations", "Clock skew on timestamps"],
    resources: ["Local-first software principles", "HTTP Idempotency-Key draft spec", "MDN Background Sync API"],
    hints: [
      "Never rely on client wall-clock timestamps alone to order mutations—use a monotonic local sequence number.",
      "Separate transient 5xx/network errors (retry) from permanent 4xx validation errors (move to dead-letter).",
      "Compact consecutive PATCHes on the same entity while offline if desired, but preserve CREATE boundaries."
    ],
    tests: [
      "Enqueued mutations survive page reload while offline",
      "Duplicate flush of the same idempotencyKey does not create duplicate records",
      "409 version mismatch pauses or resolves without silent overwrite"
    ],
    starter: {
      js: `class OfflineQueue {\n  constructor() { this.outbox = []; this.seq = 0; }\n  enqueue(entityId, payload, baseVersion) {\n    const item = { id: ++this.seq, entityId, payload, baseVersion, key: crypto.randomUUID(), attempts: 0 };\n    this.outbox.push(item);\n    return item;\n  }\n  async flush(sendFn) {\n    while (this.outbox.length) {\n      const head = this.outbox[0];\n      await sendFn(head);\n      this.outbox.shift();\n    }\n  }\n}`,
      py: `import uuid\nfrom collections import deque\n\nclass OfflineQueue:\n    def __init__(self):\n        self.outbox = deque()\n\n    def enqueue(self, entity_id, payload, base_version):\n        item = {"id": str(uuid.uuid4()), "entity_id": entity_id, "payload": payload, "base_version": base_version}\n        self.outbox.append(item)\n        return item`,
      go: `package syncqueue\n\ntype Mutation struct {\n\tID             string\n\tEntityID       string\n\tBaseVersion    int\n\tIdempotencyKey string\n}`
    },
    playground: "generic",
    xp: 140,
    topics: ["Queue", "Hash"]
  },

  57: {
    summary: "Track moving mobile drivers/riders in real time using Geohash buckets, spatial radius queries, and battery-safe update batching.",
    scenario: "10,000 delivery riders emit GPS pings every 3 seconds. Querying exact Haversine distance against all 10,000 riders on every customer screen refresh melts your CPU.",
    scale: { throughput: "3,300 GPS pings/sec", memory: "~12 MB for 50k active riders", latency: "<8ms nearby lookup" },
    tradeoffs: [
      ["Full-Scan Haversine", "Exact distance", "O(N) per query — slow at scale", "<1,000 active entities"],
      ["Geohash Grid Prefix", "O(1) bucket lookup via string prefix", "Edge boundary check needs 8 neighbors", "Ride-hailing & delivery"],
      ["QuadTree / R-Tree", "Adaptive density splitting", "Locking / rebalancing on high write rate", "Static POIs or bounded regions"]
    ],
    breakIt: [
      "Place a rider 5 meters across a Geohash cell boundary and verify neighbor-cell lookup still finds them.",
      "Send stale out-of-order GPS coordinates with older timestamps."
    ],
    followUps: [
      ["Why must you query 9 Geohash cells instead of 1?", "A user near the edge of a Geohash rectangle may be 20m from a rider sitting in the adjacent cell."],
      ["How do mobile SDKs save battery while tracking?", "Batch pings when speed ≈ 0 (stationary detection) and adjust sample rate dynamically."]
    ],
    stack: ["TypeScript", "Geohash", "WebSockets", "Redis Geo / In-Memory Map"],
    architecture: [
      ["Mobile GPS Collector", "Filters jitter and throttles updates based on velocity"],
      ["Location Ingestor", "Rejects stale timestamps and computes precision-6 Geohash (~1.2km x 0.6km)"],
      ["Spatial Bucket Index", "Maps geohashPrefix -> Set<riderId> with TTL expiry"],
      ["Proximity Query Engine", "Scans center + 8 neighbor cells, then ranks by exact Haversine"]
    ],
    dataModel: "RiderPos { riderId, lat, lng, geohash, updatedAt } | Grid: Map<geohash6, Set<riderId>>",
    steps: [
      ["Implement Geohash encoder", "Interleave latitude and longitude bits into base32 characters."],
      ["Index riders by cell", "Remove rider from previous cell and insert into new cell on movement."],
      ["Compute 8 neighbor cells", "Expand target cell to its 3x3 grid to avoid boundary blind spots."],
      ["Filter & sort by Haversine", "Compute exact meters only for candidates inside the 9 cells."]
    ],
    complexity: { time: "O(1) update, O(k log k) nearby query", space: "O(N) active riders" },
    edgeCases: ["Rider standing right on cell boundary", "Out-of-order GPS packets", "Rider goes offline without disconnect event (needs TTL)"],
    resources: ["Geohash spatial indexing explained", "Haversine distance formula", "Uber H3 hexagonal spatial index"],
    hints: [
      "Store riderId -> oldGeohash so you can delete from the old bucket in O(1) when they move.",
      "Precision 6 (~1.2km) or 7 (~150m) is the sweet spot for city delivery lookups.",
      "Always discard GPS updates where packet.ts < current.ts."
    ],
    tests: [
      "Finds riders across adjacent Geohash cell boundaries",
      "Ignores out-of-order GPS pings with older timestamps",
      "Returns top K nearest riders sorted by exact Haversine distance"
    ],
    starter: {
      js: `function haversineMeters(a, b) {\n  const R = 6371000, rad = d => d * Math.PI / 180;\n  const dLat = rad(b.lat - a.lat), dLon = rad(b.lng - a.lng);\n  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;\n  return 2 * R * Math.asin(Math.sqrt(h));\n}\nconsole.log('Distance (m):', Math.round(haversineMeters({ lat: 12.9716, lng: 77.5946 }, { lat: 12.9352, lng: 77.6245 })));`,
      py: `import math\n\ndef haversine_m(a, b):\n    R = 6371000\n    dlat = math.radians(b[0] - a[0])\n    dlon = math.radians(b[1] - a[1])\n    h = math.sin(dlat/2)**2 + math.cos(math.radians(a[0])) * math.cos(math.radians(b[0])) * math.sin(dlon/2)**2\n    return 2 * R * math.asin(math.sqrt(h))`,
      go: `package geo\n\nimport "math"\n\nfunc HaversineMeters(lat1, lon1, lat2, lon2 float64) float64 {\n\tconst R = 6371000\n\tdLat := (lat2 - lat1) * math.Pi / 180\n\treturn R * math.Abs(dLat)\n}`
    },
    playground: "generic",
    xp: 150,
    topics: ["Hash", "Graph"]
  },

  58: {
    summary: "Design a mobile feed image prefetcher combining a bounded LRU cache, priority queue, and AbortController cancellation on fast scroll.",
    scenario: "When a user flicks rapidly through a 200-card photo feed on 4G, naive preloading wastes 40 MB of data on scrolled-past cards and starves the visible viewport.",
    scale: { throughput: "60fps scroll budget (16ms/frame)", memory: "Max 50 MB decoded image cache", latency: "<80ms cache hit" },
    tradeoffs: [
      ["Eager Load All", "Zero cache logic", "Crashes mobile RAM & wastes bandwidth", "Tiny galleries (<10 items)"],
      ["Viewport + Prefetch Window + Abort", "Instant visible loads, low bandwidth waste", "Requires priority & cancellation tracking", "Infinite social/e-commerce feeds"]
    ],
    breakIt: [
      "Scroll from index 0 to 50 in 200ms and verify off-screen fetches abort immediately.",
      "Exceed max cache byte limit and confirm oldest unused assets evict first."
    ],
    followUps: [
      ["How do you prevent duplicate requests when two cards share the same avatar URL?", "Maintain an in-flight Promise map keyed by URL so duplicate requests coalesce onto one fetch."],
      ["Should cache eviction count item count or byte size?", "Byte size—one 4MB hero banner costs 40x a 100KB thumbnail."]
    ],
    stack: ["TypeScript", "AbortController", "LRU Cache", "Priority Queue"],
    architecture: [
      ["Viewport Observer", "Tracks visible indices [start..end] plus lookahead window [end+1..end+4]"],
      ["Request Coalescer", "Deduplicates concurrent fetches for the same URL"],
      ["Priority Scheduler", "Runs visible items before prefetch items with max concurrency = 4"],
      ["Byte-Bounded LRU Cache", "Evicts least-recently-used entries when totalBytes > maxBytes"]
    ],
    dataModel: "CacheEntry { url, bytes, lastUsed } | Task { url, priority: 0|1, controller: AbortController }",
    steps: [
      ["Build byte-bounded LRU", "Track totalBytes and evict oldest entries on insert until under budget."],
      ["Add in-flight deduplication", "Return existing promise if URL is already downloading."],
      ["Enforce concurrency cap", "Keep at most 4 active network fetches sorted by priority."],
      ["Cancel stale prefetches", "Call controller.abort() when scrolled far outside the window."]
    ],
    complexity: { time: "O(1) cache hit, O(log k) schedule", space: "O(maxBytes)" },
    edgeCases: ["Single asset larger than maxBytes", "Aborted fetch shouldn't poison cache", "Rapid direction reversal"],
    resources: ["IntersectionObserver API", "AbortController fetch cancellation", "Glide/SDWebImage caching architecture"],
    hints: [
      "Do not cache an item if its size exceeds maxBytes—evicting everything for one giant image causes thrashing.",
      "Always delete failed/aborted entries from the in-flight map in a finally block."
    ],
    tests: [
      "Visible items preempt queued prefetch items",
      "Duplicate concurrent requests trigger only one underlying fetch",
      "Total cached bytes never exceed configured budget"
    ],
    starter: {
      js: `class ByteLRU {\n  constructor(maxBytes = 1000) { this.maxBytes = maxBytes; this.bytes = 0; this.map = new Map(); }\n  set(url, size) {\n    if (size > this.maxBytes) return;\n    if (this.map.has(url)) { this.bytes -= this.map.get(url); this.map.delete(url); }\n    while (this.bytes + size > this.maxBytes && this.map.size) {\n      const [oldUrl, oldSize] = this.map.entries().next().value;\n      this.map.delete(oldUrl); this.bytes -= oldSize;\n    }\n    this.map.set(url, size); this.bytes += size;\n  }\n}`,
      py: `from collections import OrderedDict\n\nclass ByteLRU:\n    def __init__(self, max_bytes=1000):\n        self.max_bytes = max_bytes\n        self.used = 0\n        self.cache = OrderedDict()`,
      go: `package imgcache\n\ntype Entry struct { URL string; Bytes int }`
    },
    playground: "generic",
    xp: 140,
    topics: ["Heap", "Hash", "Queue"]
  },

  59: {
    summary: "Implement a Circuit Breaker state machine (Closed → Open → Half-Open) to stop cascading failures when a downstream microservice degrades.",
    scenario: "Your payment provider hangs for 30 seconds on every request. Without a circuit breaker, all 500 web worker threads pile up waiting for timeouts and your entire storefront goes dark.",
    scale: { throughput: "50,000 checks/sec", memory: "O(windowSize) ring buffer", latency: "<0.05ms fast-fail" },
    tradeoffs: [
      ["Blind Retries", "Zero setup", "Amplifies outage (retry storm)", "Never in production"],
      ["Circuit Breaker + Fallback", "Instant fail-fast & recovery probing", "Needs tuned thresholds & jitter", "All external/downstream RPCs"]
    ],
    breakIt: [
      "Trigger 5 failures in a row, verify the 6th call fails instantly without hitting downstream.",
      "Advance clock past cooldown, fail the Half-Open probe, and verify immediate snap back to Open."
    ],
    followUps: [
      ["Why allow only 1 or a few probes in Half-Open?", "Sending full traffic immediately to a recovering service will knock it right back down (thundering herd)."],
      ["Should 400 Bad Request count as a circuit failure?", "No—only transport errors, timeouts, and 5xx faults indicate downstream health issues."]
    ],
    stack: ["Node.js", "TypeScript", "Ring Buffer", "State Machine"],
    architecture: [
      ["Call Interceptor", "Checks current state before invoking downstream"],
      ["Rolling Outcome Window", "Tracks success/failure rate over the last N calls or T seconds"],
      ["State Transition Engine", "CLOSED -> OPEN on threshold breach; OPEN -> HALF_OPEN after cooldown"],
      ["Probe Gate", "Permits limited trial calls in HALF_OPEN to decide recovery"]
    ],
    dataModel: "Breaker { state: 'CLOSED'|'OPEN'|'HALF_OPEN', failures, openedAt, halfOpenInFlight }",
    steps: [
      ["Model the 3 states", "Guard call() based on CLOSED, OPEN, and HALF_OPEN rules."],
      ["Track sliding failure window", "Use a fixed-size ring buffer to compute failure rate cleanly."],
      ["Trip & fast-fail", "Transition to OPEN and throw CircuitOpenError immediately during cooldown."],
      ["Probe & recover", "Allow 1 trial call in HALF_OPEN; close on success or reopen on failure."]
    ],
    complexity: { time: "O(1) per call check", space: "O(W) window capacity" },
    edgeCases: ["Concurrent requests racing into HALF_OPEN", "Minimum sample volume before tripping", "Distinguishing 4xx vs 5xx"],
    resources: ["Martin Fowler: Circuit Breaker", "Netflix Hystrix / Resilience4j patterns"],
    hints: [
      "Require a minimum number of calls (e.g. minCalls = 10) before tripping on percentage so 1/1 failure doesn't trip the breaker.",
      "Use a single-flight lock or counter for HALF_OPEN probes."
    ],
    tests: [
      "Trips from CLOSED to OPEN once failure threshold is crossed",
      "Fast-fails during OPEN cooldown without invoking downstream function",
      "Recovers to CLOSED after successful HALF_OPEN probe"
    ],
    starter: {
      js: `class CircuitBreaker {\n  constructor({ failureThreshold = 3, cooldownMs = 5000 } = {}) {\n    this.state = 'CLOSED'; this.failures = 0; this.openedAt = 0;\n    this.failureThreshold = failureThreshold; this.cooldownMs = cooldownMs;\n  }\n  async exec(fn, now = Date.now()) {\n    if (this.state === 'OPEN') {\n      if (now - this.openedAt < this.cooldownMs) throw new Error('Circuit OPEN');\n      this.state = 'HALF_OPEN';\n    }\n    try {\n      const res = await fn();\n      this.failures = 0; this.state = 'CLOSED';\n      return res;\n    } catch (err) {\n      this.failures++;\n      if (this.failures >= this.failureThreshold || this.state === 'HALF_OPEN') {\n        this.state = 'OPEN'; this.openedAt = now;\n      }\n      throw err;\n    }\n  }\n}`,
      py: `import time\n\nclass CircuitBreaker:\n    def __init__(self, threshold=3, cooldown_s=5):\n        self.state = "CLOSED"\n        self.failures = 0\n        self.threshold = threshold\n        self.cooldown_s = cooldown_s\n        self.opened_at = 0`,
      go: `package breaker\n\ntype State int\nconst ( Closed State = iota; Open; HalfOpen )`
    },
    playground: "generic",
    xp: 140,
    topics: ["Queue", "Sliding Window"]
  },

  60: {
    summary: "Build a reliable Webhook Delivery Engine with HMAC-SHA256 signatures, exponential backoff + jitter, per-endpoint rate caps, and a Dead Letter Queue.",
    scenario: "A merchant's webhook endpoint goes down for 2 hours. You must deliver every payment event reliably once they recover without starving other merchants' webhooks.",
    scale: { throughput: "5,000 deliveries/sec", memory: "Persistent retry queue + DLQ", latency: "<200ms sign + dispatch" },
    tradeoffs: [
      ["Global Single Queue", "Simple worker loop", "One slow endpoint blocks all other tenants", "Single-tenant internal tools"],
      ["Per-Tenant Concurrency + Backoff", "Noisy-neighbor isolation", "Needs fair scheduling across tenants", "SaaS webhook platforms (Stripe/GitHub)"]
    ],
    breakIt: [
      "Simulate a target returning 500 five times, verify backoff grows exponentially with random jitter.",
      "Verify receiver rejects payload if 1 character is tampered (HMAC mismatch)."
    ],
    followUps: [
      ["Why add timestamp into the HMAC signed payload?", "Prevents replay attacks—receivers reject signatures older than 5 minutes."],
      ["Why disable automatic redirects on webhook POSTs?", "Prevents SSRF attacks and leaking signed payloads to unexpected third-party domains."]
    ],
    stack: ["Node.js", "Web Crypto / HMAC", "Priority Queue", "Dead Letter Queue"],
    architecture: [
      ["Event Outbox", "Persists webhook event and target subscription"],
      ["Signer Middleware", "Computes HMAC-SHA256 over `${timestamp}.${body}`"],
      ["Scheduler Heap", "Orders pending deliveries by nextAttemptAt"],
      ["Dispatcher + DLQ", "Caps per-endpoint concurrency; moves exhausted events to DLQ"]
    ],
    dataModel: "Delivery { id, endpointId, payload, attempt, nextAttemptAt, status: 'PENDING'|'DELIVERED'|'DLQ' }",
    steps: [
      ["Sign payloads with timestamp", "Generate t=unix,v1=hmac(secret, t + '.' + rawBody)."],
      ["Implement backoff + full jitter", "Compute delay = min(cap, base * 2^attempt) * random(0.5..1)."],
      ["Schedule retries with a Min-Heap", "Pop deliveries whose nextAttemptAt <= now."],
      ["Route exhausted jobs to DLQ", "Move after maxAttempts (e.g. 5) for manual replay."]
    ],
    complexity: { time: "O(log N) schedule/pop", space: "O(N) pending + DLQ" },
    edgeCases: ["Endpoint hangs for 30s (needs strict 5s timeout)", "Receiver returns 302 redirect", "Replay attack window"],
    resources: ["Standard Webhooks specification", "AWS Architecture Blog: Exponential Backoff & Jitter"],
    hints: [
      "Always verify HMAC on the raw request body bytes, not re-serialized JSON.",
      "Treat 2xx as success, 429/5xx as retryable, and 400/404/410 as permanent failures."
    ],
    tests: [
      "HMAC signature verification passes on valid payload and fails on tampering",
      "Retry timestamps grow exponentially with jitter and stop at maxAttempts",
      "Exhausted events land in the Dead Letter Queue for replay"
    ],
    starter: {
      js: `function nextRetryDelayMs(attempt, baseMs = 1000, capMs = 60000) {\n  const exp = Math.min(capMs, baseMs * (2 ** attempt));\n  return Math.round(exp * (0.5 + Math.random() * 0.5));\n}\nfor (let a = 0; a < 5; a++) console.log('Attempt', a, '-> delay ms:', nextRetryDelayMs(a));`,
      py: `import hmac, hashlib, random\n\ndef sign_payload(secret: str, ts: int, body: str) -> str:\n    msg = f"{ts}.{body}".encode()\n    return hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()`,
      go: `package webhook\n\nimport "crypto/hmac"`
    },
    playground: "generic",
    xp: 150,
    topics: ["Heap", "Queue", "Hash"]
  },

  61: {
    summary: "Create a Weighted Canary & Blue-Green Traffic Router with sticky user hashing and automated error-rate rollback.",
    scenario: "You are rolling out Checkout v2 to 5% of users. If v2 error rate exceeds 2% over any 1-minute window, traffic must instantly snap back to 100% Blue.",
    scale: { throughput: "100,000 route decisions/sec", memory: "O(1) config + sliding metrics", latency: "<0.1ms routing" },
    tradeoffs: [
      ["Random Math.random() Split", "Even percentage split", "Same user bounces between v1 and v2 on reload", "Stateless APIs only"],
      ["Consistent User Hash + Guardrail", "Sticky per-user version & auto-rollback", "Requires user/session key", "Web apps & checkout flows"]
    ],
    breakIt: [
      "Increase canary weight from 5% to 20% and confirm users already in the 5% bucket stay on v2 (monotonic).",
      "Inject 3% 5xx errors into v2 and verify automatic rollback to 0%."
    ],
    followUps: [
      ["Why use deterministic hashing mod 10,000 instead of random?", "So increasing weight 5% -> 20% never flips an existing v2 user back to v1 mid-session."],
      ["How do you prevent a noisy low-traffic spike from triggering false rollbacks?", "Require a minimum request sample size before evaluating the error threshold."]
    ],
    stack: ["TypeScript", "FNV-1a Hash", "Sliding Window", "Edge Middleware"],
    architecture: [
      ["Request Classifier", "Extracts userId / sessionId and override headers"],
      ["Deterministic Hasher", "Maps userId to bucket [0..9999]"],
      ["Target Selector", "Routes bucket < canaryBps to Green, else Blue"],
      ["Health Guardrail", "Monitors Green error rate and triggers instant rollback"]
    ],
    dataModel: "RouteConfig { canaryBps: 0..10000, maxErrorRate, minSamples, lockedRollback }",
    steps: [
      ["Hash userId to 0..9999", "Use FNV-1a so bucket assignment is deterministic and monotonic."],
      ["Route by basis points", "Send bucket < canaryBps to Green; allow debug header override."],
      ["Record outcome metrics", "Track total requests and 5xx errors in a sliding window."],
      ["Trigger automatic rollback", "Set canaryBps = 0 immediately when errorRate > maxErrorRate."]
    ],
    complexity: { time: "O(1) per request", space: "O(1) rolling counters" },
    edgeCases: ["Anonymous requests without userId", "Manual override cookie/header", "Insufficient sample volume"],
    resources: ["Progressive delivery & canary analysis", "Envoy weighted cluster routing"],
    hints: [
      "Represent weights in basis points (0..10000) so 1.5% = 150 without floating-point inaccuracies.",
      "Log both the assigned version and bucket on every response header for easy debugging."
    ],
    tests: [
      "Same userId consistently resolves to the same target across calls",
      "Increasing canary percentage never removes existing canary users",
      "Error spike beyond threshold automatically drops canary traffic to 0%"
    ],
    starter: {
      js: `function fnv1a(str) {\n  let h = 2166136261;\n  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }\n  return h >>> 0;\n}\nfunction routeUser(userId, canaryPct = 10) {\n  const bucket = fnv1a(userId) % 100;\n  return bucket < canaryPct ? 'v2-canary' : 'v1-blue';\n}\nconsole.log('u_101 ->', routeUser('u_101', 10));`,
      py: `import hashlib\n\ndef route_user(user_id: str, canary_pct: int = 10) -> str:\n    bucket = int(hashlib.md5(user_id.encode()).hexdigest()[:8], 16) % 100\n    return "v2-canary" if bucket < canary_pct else "v1-blue"`,
      go: `package canary\n\nimport "hash/fnv"`
    },
    playground: "generic",
    xp: 130,
    topics: ["Hash", "Sliding Window"]
  },

  62: {
    summary: "Build a Distributed Lock & Lease Manager with TTL heartbeats and monotonic fencing tokens to stop split-brain writes.",
    scenario: "Worker A holds a lock, hits a 15-second GC pause, its lease expires, and Worker B acquires the lock. When Worker A wakes up, its stale write must be rejected by storage.",
    scale: { throughput: "20,000 lock ops/sec", memory: "O(activeLocks)", latency: "<5ms acquire/renew" },
    tradeoffs: [
      ["Simple Redis SET NX EX", "Easy mutual exclusion", "No protection against long GC pauses after lease expiry", "Best-effort cron dedup"],
      ["Lease + Monotonic Fencing Token", "Prevents split-brain stale writes at storage layer", "Storage must enforce token >= lastSeenToken", "Financial & leader election"]
    ],
    breakIt: [
      "Acquire lock (token=1), let TTL expire, acquire lock as Worker B (token=2), then attempt a write using token=1."
    ],
    followUps: [
      ["Why isn't wall-clock TTL alone enough for safety?", "Process pauses (GC, VM suspension, packet delays) can cause a holder to act after its lease expired."],
      ["How does storage enforce fencing tokens?", "It stores highestTokenSeen per resource and rejects any write with token < highestTokenSeen."]
    ],
    stack: ["TypeScript", "Fencing Tokens", "Lease TTL", "State Store"],
    architecture: [
      ["Lock Manager", "Issues { owner, token, expiresAt } atomically if unlocked or expired"],
      ["Monotonic Token Counter", "Increments globally on every successful lock grant"],
      ["Heartbeat Renewer", "Extends expiresAt only if caller still owns current token"],
      ["Fenced Storage Guard", "Rejects stale writes whose token < resource.lastToken"]
    ],
    dataModel: "Lock { resourceId, ownerId, token, expiresAt } | StorageGuard: Map<resourceId, lastToken>",
    steps: [
      ["Implement atomic acquire", "Grant lock with ++globalToken if absent or now >= expiresAt."],
      ["Implement safe renew & release", "Verify ownerId AND token match before extending or deleting."],
      ["Simulate a GC pause", "Allow lease expiration while Worker A still thinks it holds the lock."],
      ["Enforce fencing in storage", "Reject any write carrying an older token than lastToken."]
    ],
    complexity: { time: "O(1) acquire / renew / verify", space: "O(L) active locks" },
    edgeCases: ["Releasing someone else's expired lock", "Renewing after expiry", "Clock skew on single coordinator"],
    resources: ["Martin Kleppmann: How to do distributed locking", "Google Chubby lock service paper"],
    hints: [
      "Never release a lock by resourceId alone—always check (ownerId === lock.ownerId && token === lock.token).",
      "Storage rejection is what makes fencing work; the lock server alone cannot stop a paused client."
    ],
    tests: [
      "Second client cannot acquire active non-expired lock",
      "Expired lock issues strictly higher fencing token to new owner",
      "Storage rejects stale write with superseded fencing token"
    ],
    starter: {
      js: `class LockManager {\n  constructor() { this.locks = new Map(); this.token = 0; this.storageToken = new Map(); }\n  acquire(key, owner, ttlMs = 5000, now = Date.now()) {\n    const cur = this.locks.get(key);\n    if (cur && cur.expiresAt > now) return null;\n    const lease = { owner, token: ++this.token, expiresAt: now + ttlMs };\n    this.locks.set(key, lease);\n    return lease;\n  }\n  write(key, token, value) {\n    const last = this.storageToken.get(key) || 0;\n    if (token < last) throw new Error('Stale fencing token rejected');\n    this.storageToken.set(key, token);\n    return { ok: true, value, token };\n  }\n}`,
      py: `class LockManager:\n    def __init__(self):\n        self.locks = {}\n        self.token = 0`,
      go: `package distlock\n\ntype Lease struct { Owner string; Token int64; ExpiresAt int64 }`
    },
    playground: "generic",
    xp: 160,
    topics: ["Hash", "Queue"]
  },

  63: {
    summary: "Build a 60fps Virtualized List & Table Engine that renders 100,000+ rows by computing exact viewport slices and overscan.",
    scenario: "Rendering 100,000 DOM rows crashes browser tabs and eats 1.5 GB of RAM. Your virtualizer must keep only ~25 DOM nodes mounted while scrolling smoothly at 60fps.",
    scale: { throughput: "100,000+ virtual rows", memory: "~25 mounted DOM nodes", latency: "<2ms scroll frame calc" },
    tradeoffs: [
      ["Full DOM Render", "Browser native scroll & Ctrl+F", "Freezes page above ~5,000 rows", "Small tables (<500 rows)"],
      ["Fixed-Height Windowing", "O(1) slice math via scrollTop / rowHeight", "Requires uniform row heights", "Logs, tables & file lists"],
      ["Variable-Height Prefix Sum + Binary Search", "Supports dynamic heights", "O(log N) lookup + ResizeObserver updates", "Chat feeds & mixed cards"]
    ],
    breakIt: [
      "Jump scrollTop from 0 to row 99,990 and verify zero blank flash (overscan buffer).",
      "Update row 5 height dynamically and check prefix sums stay accurate."
    ],
    followUps: [
      ["How do you handle variable row heights in O(log N)?", "Maintain an array of cumulative heights (prefix sums) and binary search for the first row where cumulativeHeight > scrollTop."],
      ["Why add overscan rows above and below the viewport?", "Prevents white flicker during fast wheel/momentum scrolling before the next paint."]
    ],
    stack: ["React", "TypeScript", "Prefix Sums", "Binary Search"],
    architecture: [
      ["Scroll Container", "Fixed-height viewport listening to passive scroll events"],
      ["Spacer Canvas", "Inner container sized to totalHeight (e.g. 100k * 40px = 4,000,000px)"],
      ["Window Calculator", "Computes [startIdx, endIdx] + overscan + translateY offset"],
      ["Recycled Row Pool", "Renders only visible slice positioned via GPU transform"]
    ],
    dataModel: "ViewportState { scrollTop, containerHeight, totalItems, overscan } -> { start, end, offsetY }",
    steps: [
      ["Compute fixed-height window", "start = max(0, floor(scrollTop / rowH) - overscan)."],
      ["Position slice with transform", "Use transform: translateY(start * rowH) instead of top for GPU compositing."],
      ["Extend to variable heights", "Build cumulative height prefix array and binary search start index."],
      ["Throttle with requestAnimationFrame", "Avoid redundant state recalculations inside fast scroll bursts."]
    ],
    complexity: { time: "O(1) fixed / O(log N) variable", space: "O(V) visible DOM nodes" },
    edgeCases: ["Browser max element height limits (~16M px)", "Rapid scroll to bottom", "Empty list"],
    resources: ["web.dev: Virtualize large lists", "TanStack Virtual architecture"],
    hints: [
      "Always key virtualized items by their real data ID or index—never Math.random().",
      "Use translate3d(0, y, 0) so scrolling stays on the compositor thread."
    ],
    tests: [
      "Only viewport + 2*overscan rows are rendered for a 100,000-row dataset",
      "Binary search locates correct start index for variable-height rows",
      "Clamps end index cleanly at totalItems - 1"
    ],
    starter: {
      js: `function visibleRange(scrollTop, viewH, rowH, total, overscan = 3) {\n  const rawStart = Math.floor(scrollTop / rowH);\n  const visibleCount = Math.ceil(viewH / rowH);\n  const start = Math.max(0, rawStart - overscan);\n  const end = Math.min(total - 1, rawStart + visibleCount + overscan);\n  return { start, end, offsetY: start * rowH, count: end - start + 1 };\n}\nconsole.log(visibleRange(24000, 600, 40, 100000));`,
      py: `import math\n\ndef visible_range(scroll_top, view_h, row_h, total, overscan=3):\n    raw_start = scroll_top // row_h\n    count = math.ceil(view_h / row_h)\n    start = max(0, raw_start - overscan)\n    end = min(total - 1, raw_start + count + overscan)\n    return start, end, start * row_h`,
      go: `package vlist\n\ntype Range struct { Start, End, OffsetY int }`
    },
    playground: "generic",
    xp: 140,
    topics: ["Array", "Sliding Window"]
  },

  64: {
    summary: "Build a conflict-free Collaborative State Engine using LWW-Element-Set CRDTs and Lamport timestamps that converges across offline peers.",
    scenario: "Two engineers edit the same Kanban board while disconnected. When their browsers reconnect and exchange state in arbitrary order, both must arrive at the exact same state.",
    scale: { throughput: "10,000 merges/sec", memory: "O(items + tombstones)", latency: "<1ms local edit" },
    tradeoffs: [
      ["Central Locking Server", "Simple consistency", "Broken offline; high latency", "Single-writer admin forms"],
      ["Operational Transform (OT)", "Low memory footprint", "Complex transform matrix for >2 peers", "Google Docs-style centralized collab"],
      ["State-Based CRDT", "Commutative, associative, idempotent merge", "Tombstone growth requires GC", "Local-first & peer-to-peer apps"]
    ],
    breakIt: [
      "Merge Peer A into Peer B, and Peer B into Peer A in different orders—verify identical final sets.",
      "Apply an older 'add' after a newer 'remove' (clock skew test) and confirm 'remove' wins."
    ],
    followUps: [
      ["What three mathematical properties make CRDT merge always converge?", "Commutativity (A⊔B = B⊔A), Associativity ((A⊔B)⊔C = A⊔(B⊔C)), and Idempotency (A⊔A = A)."],
      ["Why can't you just delete items from the remove set?", "Without tombstones, a peer with an old 'add' record would resurrect a deleted item on merge."]
    ],
    stack: ["TypeScript", "Lamport Clocks", "CRDT", "WebRTC / BroadcastChannel"],
    architecture: [
      ["Local Peer Replica", "Maintains addSet and removeSet with Lamport timestamps"],
      ["Lamport Clock", "Increments on local ops; updates to max(local, remote) + 1 on sync"],
      ["Merge Engine", "Takes element-wise max timestamp for adds and removes"],
      ["Materialized View", "Item is visible iff addTs > removeTs (with deterministic tie-break)"]
    ],
    dataModel: "Replica { peerId, clock, adds: Map<id, {ts, peer}>, removes: Map<id, {ts, peer}> }",
    steps: [
      ["Implement Lamport clock", "Increment on every add/remove and tie-break equal timestamps by peerId."],
      ["Build add/remove maps", "Store highest (ts, peerId) observed for each item."],
      ["Write commutative merge()", "Take element-wise max across both adds and removes maps."],
      ["Query active elements", "Include key only if adds[k] > removes[k]."]
    ],
    complexity: { time: "O(N) merge, O(1) local op", space: "O(N) items + tombstones" },
    edgeCases: ["Tie-breaking equal timestamps", "Re-adding a previously deleted item", "Tombstone compaction"],
    resources: ["CRDTs.tech introduction", "Martin Kleppmann: Local-First & CRDTs"],
    hints: [
      "Compare (ts, peerId) lexicographically so ties are 100% deterministic across every machine.",
      "Test convergence by shuffling sync messages in random order."
    ],
    tests: [
      "merge(A, B) produces identical state to merge(B, A)",
      "Re-applying the same state twice (idempotency) leaves state unchanged",
      "Re-adding an item with a higher Lamport timestamp restores it cleanly"
    ],
    starter: {
      js: `class LWWSet {\n  constructor(peer) { this.peer = peer; this.clock = 0; this.adds = new Map(); this.removes = new Map(); }\n  #cmp(a, b) { return a.ts !== b.ts ? a.ts - b.ts : a.peer.localeCompare(b.peer); }\n  add(id) { const stamp = { ts: ++this.clock, peer: this.peer }; this.adds.set(id, stamp); }\n  remove(id) { const stamp = { ts: ++this.clock, peer: this.peer }; this.removes.set(id, stamp); }\n  has(id) {\n    const a = this.adds.get(id), r = this.removes.get(id);\n    return !!a && (!r || this.#cmp(a, r) > 0);\n  }\n}`,
      py: `class LWWSet:\n    def __init__(self, peer):\n        self.peer = peer\n        self.clock = 0\n        self.adds = {}\n        self.removes = {}`,
      go: `package crdt\n\ntype Stamp struct { TS int; Peer string }`
    },
    playground: "generic",
    xp: 165,
    topics: ["Hash", "Tree"]
  },

  65: {
    summary: "Build a Content-Addressable Mini-Git Engine with SHA-256 object hashing, Tree snapshots, Commit DAGs, and 3-way ancestor lookup.",
    scenario: "Understand how Git stores thousands of commits without duplicating unchanged files—by hashing every file (blob), directory (tree), and commit node into an immutable Merkle DAG.",
    scale: { throughput: "10,000 objects/sec", memory: "Deduplicated by content hash", latency: "<5ms snapshot commit" },
    tradeoffs: [
      ["Full Folder Copies", "Zero hashing logic", "100 MB repo x 100 commits = 10 GB", "Quick zip backups"],
      ["Content-Addressable Merkle DAG", "Automatic file dedup & tamper detection", "Needs garbage collection for unreachable blobs", "Git, Docker layers, IPFS"]
    ],
    breakIt: [
      "Commit the same unchanged file twice and verify both commits point to the exact same blob hash.",
      "Create two diverging branches and find their Lowest Common Ancestor (merge base)."
    ],
    followUps: [
      ["Why is Git's history tamper-evident?", "Changing 1 byte in an old file changes its blob hash, cascading through every tree and commit hash above it."],
      ["How does Git find the merge base of two branches?", "BFS backwards from both branch heads along parent pointers to find the closest common ancestor."]
    ],
    stack: ["Node.js / Web Crypto", "TypeScript", "Merkle DAG", "BFS Graph"],
    architecture: [
      ["Object Store", "Immutable Map<sha256, Blob | Tree | Commit>"],
      ["Working Tree Snapshotter", "Hashes files into blobs and builds sorted tree objects"],
      ["Commit Graph", "Links new Commit(treeHash, parentHashes, message) and updates HEAD"],
      ["Merge-Base Finder", "Runs BFS on commit DAG to find Lowest Common Ancestor"]
    ],
    dataModel: "Blob(bytes) | Tree(Map<name, hash>) | Commit({ tree, parents[], message, ts })",
    steps: [
      ["Hash objects into store", "Store serialized content under its deterministic content hash."],
      ["Build Tree from file map", "Sort filenames before hashing so identical folders yield identical hashes."],
      ["Chain Commits", "Record parent hash(es) and advance current branch ref."],
      ["Find merge base (LCA)", "Traverse ancestors of branch A and B via BFS to locate common ancestor."]
    ],
    complexity: { time: "O(F) snapshot, O(V + E) merge-base", space: "O(unique blobs + trees)" },
    edgeCases: ["Empty tree commit", "Identical file at different paths shares one blob", "Criss-cross merge history"],
    resources: ["Git Internals: Git Objects", "Building Git in 200 lines"],
    hints: [
      "Always sort directory entries alphabetically before hashing a Tree object.",
      "A merge commit simply has two entries in its parents array."
    ],
    tests: [
      "Identical file contents always produce the same blob hash (deduplication)",
      "Modifying one file creates a new commit without duplicating unchanged blobs",
      "BFS correctly finds Lowest Common Ancestor for two diverged branches"
    ],
    starter: {
      js: `class MiniGit {\n  constructor() { this.objects = new Map(); this.branches = new Map([['main', null]]); this.head = 'main'; }\n  hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0'); }\n  put(obj) { const raw = JSON.stringify(obj); const id = this.hash(raw); this.objects.set(id, obj); return id; }\n  commit(files, msg) {\n    const tree = {};\n    for (const k of Object.keys(files).sort()) tree[k] = this.put({ type: 'blob', data: files[k] });\n    const treeId = this.put({ type: 'tree', tree });\n    const parent = this.branches.get(this.head);\n    const cid = this.put({ type: 'commit', tree: treeId, parents: parent ? [parent] : [], msg });\n    this.branches.set(this.head, cid);\n    return cid;\n  }\n}\nconst g = new MiniGit(); console.log('c1:', g.commit({ 'a.txt': 'hello' }, 'init'));`,
      py: `import hashlib, json\n\nclass MiniGit:\n    def __init__(self):\n        self.objects = {}`,
      go: `package minigit\n\ntype Commit struct { Tree string; Parents []string; Msg string }`
    },
    playground: "generic",
    xp: 165,
    topics: ["Graph", "Hash", "Tree"]
  }
}