const guides = {
  21: {
    summary: "Build a daily sales reporting service that aggregates raw orders into day-by-region rollups of gross revenue, refunds, net revenue, and order counts for an analytics dashboard. Consistent, auditable aggregates power finance reconciliation and executive reporting in real commerce products. The core challenge is keeping rollups correct when refunds, cancellations, and backdated orders arrive after a day has already been reported.",
    stack: ["PostgreSQL", "SQL CTEs and GROUP BY", "dbt", "Apache Airflow", "Apache Parquet", "React with Recharts"],
    architecture: [
      ["Order Ingestion", "Writes order.created and order.refunded events into a staging orders table keyed by event_id with event_time and ingested_at."],
      ["Aggregation Job", "Recomputes dirty (sale_date, region) partitions by grouping staged orders with integer-cent arithmetic."],
      ["Rollup Store", "Persists daily_region_sales and an aggregation_audit table recording the last refresh watermark and row totals."],
      ["Report API", "Serves GET /reports/sales with date range and region filters, reading materialized rollups rather than raw orders."],
      ["Dashboard", "Renders daily trend charts, region breakdown tables, and CSV export, zero-filling days with no sales."]
    ],
    dataModel: "PostgreSQL tables: orders(order_id PK, event_id UNIQUE, customer_id, region TEXT, status TEXT, placed_at TIMESTAMPTZ, currency CHAR(3), gross_cents BIGINT, refund_cents BIGINT, updated_at); daily_region_sales(sale_date DATE, region TEXT, gross_cents BIGINT, refund_cents BIGINT, net_cents BIGINT, order_count INT, refreshed_at TIMESTAMPTZ, PRIMARY KEY (sale_date, region)); ingestion_events(event_id PK, order_id, occurred_at, ingested_at). Endpoint: GET /reports/sales?from=YYYY-MM-DD&to=YYYY-MM-DD&region=&timezone=UTC&format=json|csv.",
    steps: [
      ["Fix the report grain", "Declare sale_date plus region as the composite primary key of the rollup table and store every monetary value as BIGINT cents."],
      ["Model staging orders", "Create the orders table with a UNIQUE event_id and UPSERT on ingestion so replayed messages never double-count revenue."],
      ["Normalize report dates", "Convert placed_at from TIMESTAMPTZ into the configured report timezone before extracting sale_date, keeping midnight boundaries deterministic."],
      ["Write the rollup query", "GROUP BY sale_date and region, summing gross_cents and order_count with FILTER on status, and computing net_cents as gross minus refunds."],
      ["Add incremental refresh", "Use ingestion_events to collect the distinct (sale_date, region) keys touched since the last watermark and recompute only those partitions."],
      ["Expose the report API", "Implement GET /reports/sales with validated date bounds, region filter, stable ORDER BY sale_date, region, and a short cache TTL."],
      ["Reconcile and visualize", "Add a check that SUM(net_cents) across rollups equals SUM(gross_cents - refund_cents) over orders, then chart the result and emit CSV."]
    ],
    complexity: {
      time: "O(n) for a full rollup over n orders using hash/partition aggregation; O(d * r log(d * r)) to sort d days by r regions, or O(k) to refresh k dirty orders incrementally.",
      space: "O(d * r) for the rollup table plus O(n) staging rows; O(k) additional working memory for an incremental refresh."
    },
    edgeCases: [
      "Late-arriving or backdated orders: derive sale_date from event_time, then mark only the affected (sale_date, region) partition dirty for recomputation.",
      "Refunds or cancellations after the fact: keep gross_cents and refund_cents as separate additive columns so net_cents can be recomputed without losing an audit trail.",
      "Timezone and DST boundaries: apply an explicit IANA report timezone rather than the database server's local zone, and document it in the API contract.",
      "Duplicate or retried events: enforce UNIQUE(event_id) and use INSERT ... ON CONFLICT DO UPDATE instead of plain INSERT."
    ],
    starter: `-- Idempotent daily sales rollup by (sale_date, region)
WITH normalized AS (
  SELECT (placed_at AT TIME ZONE 'UTC')::date AS sale_date,
         region, gross_cents, refund_cents,
         CASE WHEN status = 'completed' THEN 1 ELSE 0 END AS counted
  FROM orders WHERE placed_at >= $1 AND placed_at < $2
)
INSERT INTO daily_region_sales
  (sale_date, region, gross_cents, refund_cents, net_cents, order_count, refreshed_at)
SELECT sale_date, region, SUM(gross_cents), SUM(refund_cents),
       SUM(gross_cents - refund_cents), SUM(counted), NOW()
FROM normalized GROUP BY sale_date, region
ON CONFLICT (sale_date, region) DO UPDATE SET
  gross_cents = EXCLUDED.gross_cents, refund_cents = EXCLUDED.refund_cents,
  net_cents = EXCLUDED.net_cents, order_count = EXCLUDED.order_count,
  refreshed_at = NOW();`,
    resources: [
      "PostgreSQL documentation: GROUP BY, FILTER clauses, and INSERT ... ON CONFLICT (UPSERT)",
      "Kimball dimensional modeling: fact table grain, additive vs semi-additive measures",
      "dbt documentation: incremental models and partition pruning"
    ],
    hints: [
      "Nudge: Decide the grain first — one row per day per region — and make that pair the primary key before writing any query.",
      "Approach: Stage raw events idempotently, convert timestamps to a fixed report timezone, then GROUP BY sale_date and region; recompute dirty partitions on late events.",
      "Edge cases / pseudocode: On each event, collect affected (sale_date, region), DELETE or UPSERT those keys from the rollup, and finish with SUM(rollup.net_cents) == SUM(order.gross_cents - order.refund_cents)."
    ],
    tests: [
      "Inserting the same order event twice produces exactly one order_count and unchanged gross_cents.",
      "A refund dated three days later lowers net_cents only for its own sale_date and region.",
      "An order at 23:59 UTC lands on the correct UTC sale_date regardless of the machine's local timezone.",
      "GET /reports/sales for a week with empty days returns all seven days with zero-filled totals and matches the raw orders sum."
    ],
    playground: "aggregation",
    xp: 140
  },

  22: {
    summary: "Implement an in-memory LRU cache with O(1) get and put that evicts the least recently used entry when capacity is reached. Caches of this shape sit in front of databases, API gateways, and image resolvers where a miss is expensive and memory is bounded. The core challenge is combining fast key lookup with fast recency reordering and eviction without scanning the entries.",
    stack: ["TypeScript or JavaScript", "Hash map", "Doubly linked list", "Node.js", "Vitest or Jest"],
    architecture: [
      ["Cache Facade", "Exposes get(key), put(key, value), size, and an optional onEvict hook while enforcing fixed capacity."],
      ["Key Index", "Map<key, Node> resolves any key to its linked-list node in constant time."],
      ["Recency List", "Doubly linked list ordered most-recently-used at head to least-recently-used at tail, with sentinel head/tail nodes."],
      ["Evictor", "Removes the tail node when capacity is exceeded, deletes its key from the index, and fires onEvict."]
    ],
    dataModel: "In-memory Map<SerializableKey, CacheNode> where CacheNode = { key, value, prev: CacheNode, next: CacheNode }, plus sentinel head and tail nodes and an integer capacity. For a distributed variant: Redis HASH cache:entries plus ZSET cache:recency scored by a monotonic access tick.",
    steps: [
      ["Define node and sentinels", "Create a doubly linked node with key, value, prev, and next, and wire head.next = tail at construction to eliminate null checks."],
      ["Build list primitives", "Write private addAfter(head) and remove(node) helpers that relink pointers in O(1) and keep size synchronized."],
      ["Implement get", "Look up the node in the map; on a hit, move it directly after head and return its value, otherwise return undefined or a miss sentinel."],
      ["Implement put for new keys", "Insert a fresh node after head, add it to the map, and evict the tail node if size now exceeds capacity."],
      ["Implement put for existing keys", "Update value in place and move the node to the head without incrementing size or evicting."],
      ["Guard capacity and values", "Handle capacity 0 as a no-op store, and use a distinct miss sentinel if cached values can legitimately be undefined."],
      ["Test ordering and concurrency", "Verify MRU-to-LRU order after mixed get/put sequences, and wrap operations in a mutex or use single-threaded event-loop semantics."]
    ],
    complexity: {
      time: "O(1) average for both get and put: one hash lookup plus a constant number of pointer relinks, including eviction.",
      space: "O(capacity) for up to capacity nodes and map entries, plus O(1) sentinel overhead."
    },
    edgeCases: [
      "Capacity of zero: return misses immediately and never store or retain a node.",
      "Updating an existing key: refresh both value and recency without evicting or growing size.",
      "Cached undefined or null values: return a MISS symbol on lookup failure so a stored undefined is distinguishable from a miss.",
      "Eviction side effects: detach the tail from the map before calling onEvict so a callback that re-enters the cache cannot corrupt pointers."
    ],
    starter: `class LRUCache {
  constructor(cap) {
    this.cap = cap; this.map = new Map(); this.head = {}; this.tail = {}
    this.head.next = this.tail; this.tail.prev = this.head
  }
  _link(n) { n.prev = this.head; n.next = this.head.next; this.head.next.prev = n; this.head.next = n }
  _unlink(n) { n.prev.next = n.next; n.next.prev = n.prev }
  get(k) {
    const n = this.map.get(k); if (!n) return undefined
    this._unlink(n); this._link(n); return n.value
  }
  put(k, v) {
    if (this.cap === 0) return
    const n = this.map.get(k)
    if (n) { n.value = v; this._unlink(n); this._link(n); return }
    const node = { key: k, value: v }; this.map.set(k, node); this._link(node)
    if (this.map.size > this.cap) { const lru = this.tail.prev; this._unlink(lru); this.map.delete(lru.key) }
  }
}`,
    resources: [
      "Harvard CS50 / MIT 6.006 lecture notes on hash tables combined with doubly linked lists",
      "Redis LRU eviction documentation: approximate LRU and maxmemory-policy",
      "MDN Map reference and JS garbage-collection implications of lingering references"
    ],
    hints: [
      "Nudge: A plain array or Map alone cannot reorder in O(1); pair a hash map with a doubly linked list so you can both find and move any entry instantly.",
      "Approach: Keep MRU right after head and LRU right before tail; get() moves the node to front, put() inserts at front and detaches tail.prev when over capacity.",
      "Edge cases / pseudocode: put(existing) updates and promotes without evicting; capacity 0 stores nothing; always map.delete(evicted.key) before invoking any eviction callback."
    ],
    tests: [
      "With capacity 3, put a, b, c then get(a) then put(d) evicts b, not a.",
      "put on an existing key updates the value and refreshes recency without increasing size beyond capacity.",
      "A sequence of 10,000 random get/put calls keeps map.size <= capacity and list length == map.size.",
      "Capacity 0 causes every get to miss and every put to be a no-op."
    ],
    playground: "lru",
    xp: 110
  },

  23: {
    summary: "Build a Least Frequently Used cache that evicts the entry with the smallest access count, breaking ties by oldest last use. LFU protects hot keys from being pushed out by one-off scans in CDN edge caches, query result caches, and feature flag stores. The core challenge is tracking both frequency and recency efficiently while keeping stale heap entries from corrupting eviction decisions.",
    stack: ["TypeScript or JavaScript", "Hash map", "Binary min-heap", "Monotonic access clock", "Vitest"],
    architecture: [
      ["Cache Facade", "Exposes get(key), put(key, value), and capacity with a fixed-size eviction policy."],
      ["Entry Index", "Map<key, Entry> stores value, freq, lastUsedTick, and a live flag for O(1) lookup."],
      ["Frequency Heap", "Binary min-heap ordered by (freq, lastUsedTick) containing lazy versioned records for promotion and eviction."],
      ["Eviction Resolver", "Pops stale heap records until it finds a live record whose freq and tick still match the entry index."]
    ],
    dataModel: "Map<key, { key, value, freq: number, lastUsedTick: number, version: number }> plus a MinHeap<{ key, freq, lastUsedTick, version }> compared lexicographically by freq then lastUsedTick then version. Optional HTTP surface: GET /cache/:key, PUT /cache/:key with X-Cache: HIT|MISS.",
    steps: [
      ["Define entries and clock", "Store value, frequency, lastUsedTick, and version per key, and increment a monotonic tick on every get or put."],
      ["Implement the min-heap", "Write a binary heap supporting push and pop with a comparator on (freq, lastUsedTick, version) in O(log h)."],
      ["Implement get", "On a hit, increment freq and tick, bump version, push a new heap record, and return the value; do not evict on get."],
      ["Implement put for existing keys", "Update value, increment freq and tick, bump version, and push the updated heap record."],
      ["Implement put for new keys", "If at capacity, resolve and evict one live minimum via the heap first, then insert the new entry with freq = 1."],
      ["Resolve stale heap records", "Pop until the top record's key exists and its freq, tick, and version all match the entry index; delete stale records."],
      ["Compact the heap", "Rebuild the heap from live entries when heap size exceeds a multiple of capacity to bound memory from repeated promotions."]
    ],
    complexity: {
      time: "O(log n) amortized for get and put with a lazy min-heap where n is capacity; heap compaction is O(n) and runs at most once per O(n) updates.",
      space: "O(n) for live entries plus O(n) bounded stale heap records after compaction."
    },
    edgeCases: [
      "Ties in frequency: always evict the least recently used among equal frequencies using lastUsedTick as the secondary heap key.",
      "Stale heap entries after repeated gets: discard any popped record whose version or frequency no longer matches the entry map.",
      "Capacity of zero or one: short-circuit stores at capacity 0 and allow a single entry to be promoted arbitrarily many times at capacity 1.",
      "Heap memory growth under hot-key churn: trigger a rebuild from the live map when the heap grows beyond roughly 4 * capacity."
    ],
    starter: `class LFUCache {
  constructor(cap) { this.cap = cap; this.entries = new Map(); this.heap = []; this.tick = 0 }
  _less(a, b) { return a.freq - b.freq || a.tick - b.tick || a.version - b.version }
  _touch(e) {
    e.freq++; e.tick = ++this.tick; e.version++
    this._push({ key: e.key, freq: e.freq, tick: e.tick, version: e.version })
  }
  get(k) {
    const e = this.entries.get(k); if (!e) return undefined
    this._touch(e); return e.value
  }
  put(k, v) {
    if (!this.cap) return
    const e = this.entries.get(k)
    if (e) { e.value = v; this._touch(e); return }
    if (this.entries.size >= this.cap) this._evictOne()
    this.entries.set(k, { key: k, value: v, freq: 1, tick: ++this.tick, version: 0 })
    this._push({ key: k, freq: 1, tick: this.tick, version: 0 })
  }
}`,
    resources: [
      "Binary heap operations and lazy deletion / versioned entries in priority queues",
      "LFU caching literature: O(1) frequency-list buckets vs O(log n) heap implementations",
      "Cache replacement policy survey (LRU, LFU, LFU with aging / TinyLFU)"
    ],
    hints: [
      "Nudge: You need two dimensions of order — frequency first, recency second — so store a (freq, lastUsedTick) pair for each key.",
      "Approach: Keep a HashMap for O(1) lookup and a min-heap of versioned promotion records; on get, bump frequency and push a new record instead of re-heapifying.",
      "Edge cases / pseudocode: evictOne() pops until rec.freq === e.freq && rec.version === e.version; rebuild the heap from entries when stale records exceed capacity."
    ],
    tests: [
      "With capacity 2, get(a) five times, put(b), then put(c) evicts b because a has higher frequency.",
      "When two keys have the same frequency, the one with the older lastUsedTick is evicted.",
      "Repeated gets on a hot key never create duplicate live entries and eviction still picks the true minimum.",
      "Capacity 0 stores nothing and get on a missing key never increments the global tick."
    ],
    playground: "lfu",
    xp: 170
  },

  24: {
    summary: "Build a prefix-based autocomplete engine that returns ranked word suggestions as a user types into a search box. Instant completion reduces typing effort and drives search discovery in e-commerce, IDEs, and address forms. The core challenge is matching millions of prefixes quickly while ranking candidates by popularity and keeping per-node suggestion lists bounded.",
    stack: ["TypeScript", "Trie", "React", "Debounced input handling", "Redis sorted sets", "Vitest"],
    architecture: [
      ["Input Controller", "Debounces keystrokes, normalizes case and diacritics, and cancels stale in-flight requests via AbortController."],
      ["Trie Index", "Stores characters as nodes with a terminal flag, popularity count, and a compact top-k suggestion array at each node."],
      ["Suggestion Service", "Walks the prefix path and returns top-k completions merged with recently used user terms."],
      ["Ranking Layer", "Scores candidates by term frequency, prefix proximity, and recency, then applies deterministic tie-breaking."],
      ["Results UI", "Renders a keyboard-navigable dropdown with highlighted matched prefix and aria-activedescendant support."]
    ],
    dataModel: "TrieNode = { children: Map<char, TrieNode>, isWord: boolean, count: number, top: Array<{ term, score }> } ; term_stats(term TEXT PK, frequency BIGINT, last_used_at TIMESTAMPTZ). API: GET /suggest?q=ap&limit=8&userId= returns [{ term, score }].",
    steps: [
      ["Normalize query terms", "Lowercase and trim input, strip or fold diacritics, and define which punctuation characters are allowed inside terms."],
      ["Build the trie", "Insert each dictionary term character by character, storing frequency and isWord at terminal nodes."],
      ["Maintain top-k per node", "On insert or frequency update, keep only the best k terms in each visited node's suggestion list using a bounded min-heap or sorted insert."],
      ["Implement prefix lookup", "Traverse to the prefix node; if the path does not exist return an empty list, otherwise return its ranked top-k array."],
      ["Add fallback for deep misses", "If fewer than k suggestions exist, walk back one character at a time or fall back to fuzzy matching."],
      ["Wire the debounced UI", "Debounce 100-150 ms, show an aria-combobox listbox, and support ArrowUp/ArrowDown/Enter/Escape navigation."],
      ["Persist and test ranking", "Persist frequency updates for selected suggestions and test popularity changes, duplicates, and empty prefixes."]
    ],
    complexity: {
      time: "O(L) to insert or look up a prefix of length L when each node caches top-k suggestions; without caching, collecting all descendants is O(S) for S matching suffixes.",
      space: "O(T * L) trie nodes for T terms of average length L, plus O(N * k) cached suggestion entries across N nodes."
    },
    edgeCases: [
      "Empty or whitespace-only prefix: return an empty list or curated defaults rather than every term in the dictionary.",
      "Prefix longer than any word or missing branch: return [] quickly instead of scanning the whole trie.",
      "Duplicate insertions and Unicode case folding: aggregate counts idempotently and handle multi-byte graphemes rather than raw UTF-16 code units.",
      "Out-of-order network responses: abort or discard slower earlier requests so an older prefix cannot overwrite newer suggestions."
    ],
    starter: `const node = () => ({ children: new Map(), isWord: false, top: [] })
class Autocomplete {
  constructor(k = 8) { this.k = k; this.root = node() }
  _rank(n, term, w) {
    const hit = n.top.find(x => x.term === term)
    if (hit) hit.score += w; else n.top.push({ term, score: w })
    n.top = n.top.sort((a, b) => b.score - a.score || a.term.localeCompare(b.term)).slice(0, this.k)
  }
  add(term, weight = 1) {
    const word = term.toLowerCase().trim(); let n = this.root
    for (const ch of word) { n = n.children.get(ch) || n.children.set(ch, node()).get(ch); this._rank(n, word, weight) }
    n.isWord = true
  }
  suggest(prefix, limit = this.k) {
    let n = this.root
    for (const ch of prefix.toLowerCase().trim()) { n = n.children.get(ch); if (!n) return [] }
    return n.top.slice(0, limit)
  }
}`,
    resources: [
      "Trie data structure and compressed variants (radix tree / PATRICIA)",
      "WAI-ARIA Authoring Practices: Combobox with Listbox Autocomplete pattern",
      "Ranking signals for query autocomplete: popularity, recency, and prefix match position"
    ],
    hints: [
      "Nudge: Store more than a boolean at each terminal node — frequency and a small ranked list at every prefix node make suggestions a single traversal.",
      "Approach: Insert terms into a character-keyed trie while updating a size-k top list at each node, then suggest() simply walks the prefix and returns that list.",
      "Edge cases / pseudocode: Normalize Unicode before inserting; when updating top lists deduplicate by term, sort by (score DESC, term ASC), and slice(0, k)."
    ],
    tests: [
      "Typing 'ap' returns 'apple', 'application', 'apply' in descending popularity order with ties broken alphabetically.",
      "An unknown prefix such as 'zzq' returns [] without error.",
      "Incrementing the frequency of 'apply' eventually moves it above 'apple' in suggestions for 'ap'.",
      "Rapidly typing 'a' then 'ap' then 'app' never displays results for a stale prefix."
    ],
    playground: "autocomplete",
    xp: 130
  },

  25: {
    summary: "Build a spell checker that generates candidate corrections for a misspelled word and ranks them by edit distance and dictionary frequency. Autocorrect and 'Did you mean?' features prevent costly typos in search queries, forms, and code editors. The core challenge is finding near-matches across a large dictionary fast enough for interactive typing without suggesting nonsensical words.",
    stack: ["TypeScript or Python", "Trie", "Dynamic programming", "React", "Validated dictionary corpus", "Vitest"],
    architecture: [
      ["Token Normalizer", "Lowercases input, strips surrounding punctuation, and splits text into words while preserving positions."],
      ["Candidate Generator", "Uses bounded DFS over a dictionary trie (or delete/transpose/replace/insert edits) constrained by a maximum edit budget."],
      ["Edit Distance Scorer", "Computes Damerau-Levenshtein distance with a DP matrix or banded row to account for transpositions."],
      ["Ranker", "Combines edit distance, word frequency, and keyboard adjacency into a final score and selects top-n."],
      ["Suggestion UI", "Displays 'Did you mean' chips that replace only the flagged token while keeping casing."]
    ],
    dataModel: "Dictionary trie node: { children: Map<char, Node>, word: string | null, frequency: number }. Optional table word_freq(word TEXT PK, frequency BIGINT). API: POST /spellcheck { text, maxDistance, limit } -> [{ token, offset, suggestions: [{ word, distance, score }] }].",
    steps: [
      ["Load and normalize dictionary", "Ingest a word-frequency corpus, lowercase entries, and build a trie whose terminal nodes store the word and its frequency."],
      ["Implement bounded edit distance", "Write Damerau-Levenshtein DP with an early-exit cutoff so distance computation stops once it exceeds maxDistance."],
      ["Precompute candidate edits", "Generate single-edit variants (deletes, transpositions, replacements, insertions) and check them against the dictionary for distance-1 hits."],
      ["Add trie DFS fallback", "For distance >= 2, traverse the trie tracking remaining edit budget via row-by-row DP pruning to avoid scanning every word."],
      ["Rank suggestions", "Score each candidate by (distance, -log frequency, keyboard-adjacency bonus) and return the top n above a minimum frequency threshold."],
      ["Handle tokenization", "Split input into word tokens with offsets, skip short words, URLs, and proper nouns, and preserve original capitalization on replacement."],
      ["Optimize and test", "Cache repeated token lookups and test transpositions, non-ASCII characters, empty strings, and large dictionaries."]
    ],
    complexity: {
      time: "O(d * m * |Σ|) for bounded trie DFS over a query of length m with edit budget d and alphabet size Σ; single-edit candidate lookup is O(m * |Σ|) hash probes.",
      space: "O(m * d) for the rolling DP rows during traversal, plus O(D * L) for the dictionary trie over D words of average length L."
    },
    edgeCases: [
      "Transposed letters like 'teh': include adjacent-swap operations in Damerau-Levenshtein or the candidate generator misses the most common typo class.",
      "Very short or very long tokens: skip tokens of length 1-2 and cap maxDistance proportionally so cost does not blow up on pasted blobs.",
      "Rare real words vs common typos: apply a frequency floor and blend frequency with distance so 'form' is not drowned out by 'from' or vice versa.",
      "Unicode and composed characters: normalize with NFC and iterate grapheme clusters so accented characters count as one edit."
    ],
    starter: `function damerauLevenshtein(a, b, max = 2) {
  const m = a.length, n = b.length
  if (Math.abs(m - n) > max) return max + 1
  let prev2 = null, prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i-1] === b[j-1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) v = Math.min(v, prev2[j-2] + 1)
      cur[j] = v
    }
    if (Math.min(...cur) > max) return max + 1
    prev2 = prev; prev = cur
  }
  return prev[n]
}
function suggest(word, dict, max = 2, limit = 5) {
  return dict.map(w => ({ w, d: damerauLevenshtein(word, w, max) }))
    .filter(x => x.d <= max).sort((x, y) => x.d - y.d).slice(0, limit)
}`,
    resources: [
      "Damerau-Levenshtein distance and Optimal String Alignment difference (Wikipedia)",
      "Trie-based spelling correction with bounded edit distance (Norvig's spelling corrector and Peter Norvig's essay)",
      "Unicode normalization forms (UAX #15) for grapheme-safe string edits"
    ],
    hints: [
      "Nudge: Start with a distance function that includes transpositions — 'teh' and 'ht e' typos dominate real input.",
      "Approach: Generate candidates with a bounded trie DFS carrying a DP row of edit costs per prefix, then rank surviving dictionary words by (distance, -frequency).",
      "Edge cases / pseudocode: prune any DP row whose minimum exceeds maxDistance; skip tokens under 3 chars, URLs, and code; preserve original case when applying a suggestion."
    ],
    tests: [
      "'recieve' suggests 'receive' as the top correction with distance 1.",
      "'teh' suggests 'the' thanks to transposition support.",
      "A correctly spelled high-frequency word is reported as valid with no suggestions required.",
      "An empty string, a URL, and a 200-character token return gracefully within the time budget."
    ],
    playground: "spellcheck",
    xp: 150
  },

  26: {
    summary: "Build a live leaderboard that tracks user scores and serves the top K players under continuous updates without recomputing the full ranking each time. Leaderboards drive engagement in games, coding contests, and loyalty programs where thousands of score events arrive per second. The core challenge is combining O(log n) score updates with fast top-K queries, deterministic tie-breaking, and ordered broadcasts to connected clients.",
    stack: ["TypeScript", "Binary max-heap", "Hash map", "WebSockets", "Redis Sorted Sets", "React"],
    architecture: [
      ["Score Ingestor", "Validates score submissions with an idempotency key and rejects regressions when high-score mode is enabled."],
      ["Player Index", "HashMap<userId, { score, achievedAt, version }> holds the current authoritative score per player."],
      ["Ranking Heap", "Max-heap of versioned (score, -achievedAt, userId) records ordered by score descending, earliest achievement first on ties."],
      ["Top-K Broadcaster", "Pops and pushes back valid heap records to derive the top K, then pushes diffs over WebSockets when the top K changes."],
      ["Leaderboard UI", "Displays live rank, score, and change indicators with optimistic local confirmation."]
    ],
    dataModel: "In-memory Map<userId, { score: number, achievedAt: number, version: number }> and MinHeap/MaxHeap<{ userId, score, achievedAt, version }>. Persistent option: Redis ZSET leaderboard:season:{id} with member userId and score = score * 1e9 + (MAX_TS - achievedAt) for tie-breaking; REST GET /leaderboard/top?k=10 and WS /leaderboard/stream.",
    steps: [
      ["Define score rules", "Decide whether scores only increase or can be overwritten, and encode tie-breaking so earlier achievements outrank later equal scores."],
      ["Create the player index", "Store each user's current score, achievement timestamp, and monotonic version in a hash map."],
      ["Implement the heap comparator", "Compare by score descending, then achievedAt ascending, then userId lexicographically for total determinism."],
      ["Handle score submission", "Ignore stale or duplicate submissions via idempotency key, update the map, and push a new versioned heap record."],
      ["Resolve top K", "Pop up to K valid records (matching version in the map), hold them in a temporary array, and push them back afterward."],
      ["Broadcast deltas", "Diff the previous top-K user set against the new one and emit WS events only when ranks or scores actually changed."],
      ["Compact and test", "Rebuild the heap from the map when stale records pass a threshold and test ties, high-score rejections, and concurrent updates."]
    ],
    complexity: {
      time: "O(log n) per score update and O(K log n) per top-K query with lazy heap records; O(n) for periodic heap compaction over n players.",
      space: "O(n) live player entries plus bounded stale heap records; O(K) temporary space per top-K query."
    },
    edgeCases: [
      "Tied scores: break ties by earlier achievedAt, then userId, so rank is stable and reproducible across replicas.",
      "Out-of-order or replayed submissions: use an idempotency key plus achievedAt/version check so an older event never lowers a newer score.",
      "Stale heap records: validate rec.version === map.get(rec.userId).version while popping, and compact when the heap exceeds ~2n.",
      "Players dropping out of the top K: recompute rank from the resolved list, and do not leave popped records permanently removed from the heap."
    ],
    starter: `class LiveLeaderboard {
  constructor() { this.players = new Map(); this.heap = []; this.version = 0 }
  _better(a, b) {
    return a.score !== b.score ? a.score > b.score : a.achievedAt !== b.achievedAt ? a.achievedAt < b.achievedAt : a.userId < b.userId
  }
  submit(userId, score, now = Date.now()) {
    if (this.players.get(userId)?.score >= score) return false // high-score mode
    const e = { userId, score, achievedAt: now, version: ++this.version }
    this.players.set(userId, e); this.heap.push(e); this._siftUp(this.heap.length - 1)
  }
  top(k) {
    const out = [], popped = []
    while (this.heap.length && out.length < k) {
      const rec = this._pop(), cur = this.players.get(rec.userId)
      if (cur && cur.version === rec.version) out.push(rec); popped.push(rec)
    }
    for (const rec of popped) this.heap.push(rec); this._heapify()
    return out
  }
}`,
    resources: [
      "Redis Sorted Sets (ZSET) documentation: lexicographic tie-breaking and ZREVRANGE",
      "Binary heap lazy-deletion pattern for mutable priority keys",
      "WebSocket backpressure and broadcast diffing patterns for live UI"
    ],
    hints: [
      "Nudge: Never sort the whole player table on every score event; a heap plus a per-player hash map gives you fast writes and fast top-K reads.",
      "Approach: Push a versioned record on each update; in top(k), pop valid records into a temporary list, then restore every popped record to the heap.",
      "Edge cases / pseudocode: submit() rejects score <= prev.score in high-score mode; rank ties with (score DESC, achievedAt ASC, userId ASC) and verify version before accepting a popped record."
    ],
    tests: [
      "Submitting scores 100, 250, 180 for three players returns them in order 250, 180, 100.",
      "Two players with score 200 are ranked by who reached 200 first, not by insertion order.",
      "A lower subsequent score for an existing player is rejected in high-score mode and does not corrupt top(10).",
      "Repeated top(3) calls after 1,000 updates return identical results and never lose heap entries."
    ],
    playground: "leaderboard",
    xp: 130
  },

  27: {
    summary: "Build a service that returns the K most frequent items from a large stream of events using a frequency hash map and a bounded min-heap. Top-K dashboards are ubiquitous in log analytics, trending hashtags, and API abuse detection where counting everything is cheap but sorting everything is not. The core challenge is maintaining only K candidates in memory while resolving ties deterministically and handling continuous arrivals.",
    stack: ["TypeScript or Python", "Hash map", "Binary min-heap of size K", "Node.js streams", "Vitest or pytest"],
    architecture: [
      ["Event Stream", "Emits item IDs from logs, clicks, or requests, optionally with a time window for decay."],
      ["Frequency Counter", "HashMap<item, count> accumulates occurrences in O(1) per event."],
      ["Bounded Top-K Heap", "Min-heap capped at K entries keyed by (count, -itemOrder) holding the current best K candidates."],
      ["Query Endpoint", "GET /top-k?k= returns the sorted top K with counts, rebuilding the heap if K changes between queries."]
    ],
    dataModel: "Map<string, { item, count, firstSeen }> plus MinHeap<{ item, count }> of size K with comparator (count ASC, item DESC). Optional storage: Redis HASH freq:{window} for counts. API: POST /events { items: string[] } and GET /top-k?k=5&window=1h -> [{ item, count }].",
    steps: [
      ["Validate stream input", "Define the item type, reject null or malformed items, and decide whether the stream is bounded or unbounded."],
      ["Count with a hash map", "Increment counts in a Map as each item arrives, recording firstSeen for stable tie-breaking."],
      ["Build the size-K heap", "For each newly seen or incremented item, if it is already in the heap sift up, else if heap size < K push, else compare with heap root and replace when larger."],
      ["Define tie-breaking", "Order equal counts deterministically by firstSeen ascending then lexicographic item ID so results are reproducible."],
      ["Serve sorted output", "Extract heap elements and sort descending by (count, -firstSeen, item) to return the final ranked list."],
      ["Add windowed counting", "For sliding time windows, pair counts with a per-item timestamp queue and decrement expired events before querying."],
      ["Benchmark alternatives", "Compare the heap against bucket sort (frequency buckets) when counts are small integers, and test k=0, k>unique, and empty input."]
    ],
    complexity: {
      time: "O(n + u log k) where n is the number of events and u is the number of distinct items, since each distinct item enters the size-k heap at most once; sorting the final k results is O(k log k).",
      space: "O(u) for the frequency map plus O(k) for the bounded heap."
    },
    edgeCases: [
      "k equals 0: return [] immediately without allocating a heap or iterating counts.",
      "Fewer than k unique items: return all distinct items sorted by frequency without padding.",
      "All items have equal frequency: break ties by firstSeen then item ID so repeated queries give the same order.",
      "Heavy-hitter skew: a single item with millions of events still updates in O(1) using a single map increment."
    ],
    starter: `function topKFrequent(items, k) {
  if (k <= 0 || !items.length) return []
  const counts = new Map()
  for (const x of items) counts.set(x, (counts.get(x) || 0) + 1)
  const heap = [] // size-k min-heap of [count, item]
  const less = (a, b) => a[0] !== b[0] ? a[0] < b[0] : a[1] > b[1]
  for (const [item, count] of counts) {
    const e = [count, item]
    if (heap.length < k) { heap.push(e); siftUp(heap, less) }
    else if (less(e, heap[0])) { heap[0] = e; siftDown(heap, less) }
  }
  return heap.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]))
}`,
    resources: [
      "Heap / priority queue data structure and heapify complexity (CLRS Chapter 6)",
      "Misra-Gries and Count-Min Sketch for approximate top-K in unbounded streams",
      "LeetCode 347 Top K Frequent Elements editorial: min-heap vs bucket sort"
    ],
    hints: [
      "Nudge: Counting is the easy half; the trick is keeping only K candidates so you never sort the full frequency table.",
      "Approach: Count in a HashMap, then maintain a min-heap of size K whose root is the weakest of the current top K; replace it on larger counts.",
      "Edge cases / pseudocode: if (heap.length < k) push; else if (count > heap[0].count) replace root and siftDown; define tie order up front so equal counts are stable."
    ],
    tests: [
      "For [1,1,1,2,2,3] with k=2 the result is [[1,3],[2,2]].",
      "For an empty array or k=0 the result is [] with no errors.",
      "When k exceeds the number of unique items, all unique items appear in descending frequency order.",
      "For 100,000 events with 10,000 distinct items and k=10, memory stays bounded by O(distinct + 10) and results match a full sort."
    ],
    playground: "topk",
    xp: 120
  },

  28: {
    summary: "Compute the maximum value in every contiguous subarray of length k using a monotonic decreasing deque of indices. Streaming window maxima appear in time-series alerting, stock price charts, and sliding-window rate limits where recomputing Math.max per window is too slow at scale. The core challenge is discarding dominated elements while evicting out-of-window indices in amortized constant time per element.",
    stack: ["TypeScript or JavaScript", "Monotonic deque", "Node.js streams", "Vitest", "Typed arrays"],
    architecture: [
      ["Input Reader", "Accepts an array or a stream of numbers plus window size k, validating k >= 1 and finite numeric values."],
      ["Monotonic Deque", "Stores candidate indices in decreasing value order so deque front is always the current window maximum."],
      ["Eviction Step", "Removes front indices with index <= i - k and pops back indices whose value <= the incoming value."],
      ["Window Emitter", "Appends nums[deque.front()] to the result once index i reaches the first full window."]
    ],
    dataModel: "Deque of integer indices implemented on a circular buffer or array with head pointer; invariant nums[dq[head]] > nums[dq[head+1]] > ... and dq[head] > i - k. Output: number[] of length n - k + 1. Streaming variant keeps only k + 1 values and emits one maximum per incoming element.",
    steps: [
      ["Validate parameters", "Reject empty input, k <= 0, k > n, and NaN or Infinity values with explicit errors."],
      ["Create an O(1) deque", "Implement pushBack, popBack, popFront, and front using a preallocated Int32Array circular buffer with head, tail, and count."],
      ["Expire stale indices", "At each index i, pop from the front while dq.front() <= i - k so no out-of-window index can win."],
      ["Maintain monotonicity", "Pop from the back while nums[dq.back()] <= nums[i], then push i; removed elements can never be a future maximum because the new value is both larger and newer."],
      ["Emit window maxima", "Once i >= k - 1, append nums[dq.front()] as the maximum for window [i - k + 1, i]."],
      ["Support streaming mode", "Expose a push(value) method that yields a maximum for each element after the first k - 1 items without retaining the full history."],
      ["Verify against brute force", "Fuzz test random arrays and k values against a naive Math.max(...slice) reference implementation."]
    ],
    complexity: {
      time: "O(n) total for n elements: each index is pushed once and popped at most once from either end, giving O(1) amortized work per element.",
      space: "O(k) for the deque of at most k candidate indices; O(n - k + 1) for the output array, reduced to O(k) in streaming mode."
    },
    edgeCases: [
      "k equals 1: every element is its own maximum and the deque never holds more than one index.",
      "k equals array length: return a single maximum with no premature eviction.",
      "Strictly decreasing sequences: the deque grows to k entries and each element expires from the front on schedule.",
      "Duplicate maxima and negative numbers: pop on <= (not <) to prefer the newest equal value and never rely on initializing the max to 0."
    ],
    starter: `function slidingWindowMaximum(nums, k) {
  if (k <= 0 || k > nums.length) throw new Error("invalid k")
  const dq = new Int32Array(nums.length) // circular index deque
  let head = 0, tail = 0, size = 0
  const pushBack = (idx) => { dq[tail] = idx; tail = (tail + 1) % nums.length; size++ }
  const popBack = () => { tail = (tail - 1 + nums.length) % nums.length; size-- }
  const popFront = () => { head = (head + 1) % nums.length; size-- }
  const front = () => dq[head]
  const out = []
  for (let i = 0; i < nums.length; i++) {
    while (size > 0 && front() <= i - k) popFront()
    while (size > 0 && nums[dq[(tail - 1 + nums.length) % nums.length]] <= nums[i]) popBack()
    pushBack(i)
    if (i >= k - 1) out.push(nums[front()])
  }
  return out
}`,
    resources: [
      "Monotonic queue technique and amortized analysis (each element enters and leaves once)",
      "LeetCode 239 Sliding Window Maximum editorial and circular buffer implementation",
      "Deque ADT: front/back insertion and deletion with ring-buffer resizing"
    ],
    hints: [
      "Nudge: If a new value is bigger than an older value still in the window, the older one can never win again — you can discard it permanently.",
      "Approach: Store indices (not values) in a deque that stays strictly decreasing; expire front indices <= i - k, pop dominated back values, then read the front.",
      "Edge cases / pseudocode: use <= when popping the back so equal values expire on time; initialize max to -Infinity or read only from the deque, never to 0."
    ],
    tests: [
      "[1,3,-1,-3,5,3,6,7] with k=3 yields [3,3,5,5,6,7].",
      "[1] with k=1 yields [1] and [7,2,4] with k=3 yields [7].",
      "A strictly decreasing array [9,8,7,6,5] with k=2 yields [9,8,7,6].",
      "Random arrays of length up to 1,000 match a brute-force Math.max over every window."
    ],
    playground: "sliding-max",
    xp: 160
  },

  29: {
    summary: "Build a balanced-bracket validator for source code and expression editors that checks matching (), [], and {} pairs in linear time. Parsers, JSON validators, and template engines rely on this first-pass check to report syntax errors before doing heavier work. The core challenge is reporting the exact failing position and distinguishing incomplete opens from mismatched closes while ignoring non-bracket characters.",
    stack: ["TypeScript or JavaScript", "Stack", "Monaco Editor API or CodeMirror", "React", "Vitest"],
    architecture: [
      ["Text Input", "Streams characters from an editor buffer or a string payload, preserving line and column offsets."],
      ["Bracket Classifier", "Maps opening characters to their expected closers and ignores quotes, comments, or non-bracket characters per mode."],
      ["Stack State", "Pushes { char, index, line, column } for every opener and pops on a closer."],
      ["Diagnostic Builder", "Produces a structured result with ok, errorType (mismatch, unexpected-close, unclosed), and the offending position."]
    ],
    dataModel: "Stack<{ char: '(' | '[' | '{', offset: number, line: number, column: number }> plus lookup CLOSER_FOR = { ')': '(', ']': '[', '}': '{' }. API: POST /validate { text, ignoreStrings?: boolean } -> { ok: boolean, error?: { type, expected, found, offset, line, column } }.",
    steps: [
      ["Define the bracket alphabet", "Create the open set and closer-to-opener lookup map, and decide how quotes, comments, and escape sequences should be treated."],
      ["Implement the stack", "Push each opener together with its character offset and line/column so diagnostics can point to the exact location."],
      ["Handle closing brackets", "On a closer, pop the stack; if empty report unexpected-close, and if the popped opener differs report mismatch with both characters."],
      ["Finalize unclosed opens", "After the scan, if the stack is non-empty report unclosed with the position of the earliest or topmost unmatched opener."],
      ["Add string and comment skipping", "When ignoreStrings is enabled, track single/double/backtick quotes and // or /* */ comments with backslash escaping."],
      ["Wire into the editor", "Bind validation to document changes with a short debounce and render inline squiggles plus a status indicator."],
      ["Test malformed inputs", "Cover empty input, all-opens, all-closes, nested mixes, escaped quotes, and CRLF line endings."]
    ],
    complexity: {
      time: "O(n) for input of length n: each character is inspected once and each opener is pushed and popped at most once.",
      space: "O(n) worst-case stack depth for n nested opening brackets, O(d) for nesting depth d in typical code."
    },
    edgeCases: [
      "Empty or bracket-free input: valid with an empty stack at the end.",
      "Unexpected closing bracket on an empty stack: fail immediately with type unexpected-close rather than popping undefined.",
      "Strings and comments containing brackets: skip them when editor-style validation is requested so '(' in a string is not counted.",
      "Very deep nesting (e.g. 100,000 '('): avoid recursive descent to prevent call-stack overflow; the iterative stack handles it."
    ],
    starter: `const PAIRS = { ")": "(", "]": "[", "}": "{" }
function validateBrackets(text) {
  const stack = []
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === "(" || ch === "[" || ch === "{") {
      stack.push({ ch, index: i })
    } else if (ch in PAIRS) {
      const top = stack.pop()
      if (!top) return { ok: false, error: { type: "unexpected-close", found: ch, index: i } }
      if (top.ch !== PAIRS[ch])
        return { ok: false, error: { type: "mismatch", expected: PAIRS[ch], found: ch, index: i } }
    }
  }
  if (stack.length)
    return { ok: false, error: { type: "unclosed", expected: stack[stack.length - 1].ch, index: stack[stack.length - 1].index } }
  return { ok: true }
}`,
    resources: [
      "Pushdown automata and context-free language recognition of balanced parentheses",
      "LSP Diagnostics specification for reporting source positions in editors",
      "Lexer design: handling string literals, escapes, and comments before bracket matching"
    ],
    hints: [
      "Nudge: A stack is the natural structure because the most recent opener must be the first one closed — last in, first out.",
      "Approach: Push openers with their offsets; on a closer pop and compare to the expected opener, then check that the stack is empty at the end.",
      "Edge cases / pseudocode: if (stack.length === 0) return 'unexpected close'; if (stack.pop().ch !== PAIRS[ch]) return 'mismatch'; at EOF any leftover stack entry is 'unclosed'."
    ],
    tests: [
      "'({[]})' and '()[]{ }' return ok: true.",
      "'(]' returns a mismatch diagnostic at index 1 with expected '(' and found ']'.",
      "'(((' returns an unclosed diagnostic and ')))' returns an unexpected-close diagnostic.",
      "'(\"a)\")' validates cleanly when string skipping is enabled."
    ],
    playground: "parens",
    xp: 90
  },

  30: {
    summary: "Implement a stack whose getMin operation runs in O(1) alongside push, pop, and top. Min-stacks are used in expression evaluators, undo systems, and browser call-stack instrumentation where tracking the current minimum on every frame is required. The core challenge is remembering previous minima as elements are popped without rescanning the stack or storing a redundant full copy.",
    stack: ["TypeScript or JavaScript", "Stack", "Auxiliary min-history stack", "Vitest", "BigInt or bounded integers"],
    architecture: [
      ["Stack API", "Exposes push(x), pop(), top(), getMin(), and size with clear underflow errors."],
      ["Value Stack", "Array of values storing the actual stack contents in insertion order."],
      ["Min History Stack", "Parallel stack storing the minimum at each depth, pushing min(x, currentMin) and popping in lockstep."],
      ["Underflow Guard", "Throws a typed error on pop/top/getMin when empty so callers cannot read undefined."]
    ],
    dataModel: "Two parallel arrays values: number[] and mins: number[] with the invariant mins[i] === min(values[0..i]). Alternative compact encoding: a single stack of pairs { value, currentMin } or of encoded deltas 2*x - currentMin using BigInt to avoid overflow.",
    steps: [
      ["Define the public interface", "Implement push(x), pop(), top(), getMin(), and isEmpty with explicit error behavior on empty operations."],
      ["Maintain paired min values", "On push(x), append x to values and append Math.min(x, lastMin) to mins, using Infinity for the first element."],
      ["Pop in lockstep", "On pop, remove from both arrays and return the popped value so the minimum automatically reverts to the prior depth."],
      ["Expose O(1) reads", "Return values.at(-1) for top and mins.at(-1) for getMin after checking for underflow."],
      ["Consider compressed encoding", "Implement the single-stack delta trick with BigInt if memory must be halved, decoding the minimum from the stored difference."],
      ["Handle numeric edge cases", "Test negative numbers, duplicates of the minimum, zero, NaN rejection, and very large integers."],
      ["Write invariant tests", "After random push/pop sequences, assert getMin() === Math.min(...values) on every step."]
    ],
    complexity: {
      time: "O(1) worst-case for push, pop, top, and getMin: only array-end operations and one Math.min comparison.",
      space: "O(n) for n stack elements, storing one extra minimum per element in the auxiliary stack (2n slots total)."
    },
    edgeCases: [
      "Duplicates of the current minimum: popping one copy must still report the same minimum from the remaining copy.",
      "Underflow: pop, top, and getMin on an empty stack throw a clear error instead of returning undefined or Infinity.",
      "Integer overflow in delta encoding: prefer a paired min stack or BigInt when values can approach Number.MAX_SAFE_INTEGER.",
      "Non-finite inputs: reject NaN so Math.min semantics cannot silently poison every subsequent minimum."
    ],
    starter: `class MinStack {
  constructor() { this.values = []; this.mins = [] } // mins[i] = min(values[0..i])
  _guard() { if (!this.values.length) throw new Error("stack underflow") }
  push(x) {
    if (!Number.isFinite(x)) throw new TypeError("expected finite number")
    const min = this.mins.length ? this.mins[this.mins.length - 1] : Infinity
    this.values.push(x); this.mins.push(Math.min(min, x))
  }
  pop() { this._guard(); this.mins.pop(); return this.values.pop() }
  top() { this._guard(); return this.values[this.values.length - 1] }
  getMin() { this._guard(); return this.mins[this.mins.length - 1] }
}`,
    resources: [
      "CLRS stack ADT and augmenting data structures with extra stored information",
      "LeetCode 155 Min Stack: auxiliary stack vs constant-space arithmetic encoding",
      "IEEE 754 Number.MAX_SAFE_INTEGER and overflow considerations in JS arithmetic"
    ],
    hints: [
      "Nudge: The problem is not finding the minimum now — it is remembering what the minimum becomes after you pop the current minimum.",
      "Approach: Keep a second stack of running minima, one per depth; push Math.min(newValue, previousMin) and pop both stacks together.",
      "Edge cases / pseudocode: on push(x) do mins.push(Math.min(x, mins.at(-1) ?? Infinity)); on pop() pop both arrays; throw on empty before reading at(-1)."
    ],
    tests: [
      "push(-2), push(0), push(-3) gives getMin() === -3; after pop() getMin() === -2.",
      "push(5), push(5), pop(), getMin() still returns 5.",
      "pop(), top(), and getMin() on an empty stack each throw an underflow error.",
      "A randomized 5,000-operation trace matches Math.min(...values) after every step."
    ],
    playground: "min-stack",
    xp: 100
  },

  31: {
    summary: "Implement browser-style back and forward navigation for an in-app router using a doubly linked list with a current pointer or paired history stacks. Every navigation bar and single-page app relies on this model to preserve forward history until the user branches with a new visit. The core challenge is truncating the forward branch on visit while keeping back/forward navigation bounded at the ends without duplicating URLs.",
    stack: ["TypeScript", "Doubly linked list", "React Router or History API", "React", "Vitest"],
    architecture: [
      ["Navigation Facade", "Exposes visit(url), back(steps), forward(steps), current(), and canBack/canForward flags."],
      ["History Nodes", "Doubly linked list of URL entries with prev and next pointers and a current cursor."],
      ["Branch Truncator", "On visit, discards all nodes after current and appends the new node, trimming capacity if bounded."],
      ["Router Sync", "Pushes state changes to window.history.pushState / replaceState and renders the active view."]
    ],
    dataModel: "HistoryNode = { url: string, prev: HistoryNode | null, next: HistoryNode | null, title?: string, state?: object }, plus current: HistoryNode and an optional maxEntries limit. Browser API mirror: window.history.length, pushState, back(), forward().",
    steps: [
      ["Define node and cursor", "Create a node with url, prev, next, and metadata, initialize with the start URL, and point current at it."],
      ["Implement visit", "Sever current.next (dropping the forward branch), append a new node with prev = current, and move current forward."],
      ["Implement back and forward", "Walk current.prev or current.next up to steps times, clamping at null endpoints and returning the last reachable URL."],
      ["Expose capability flags", "Derive canBack and canForward from current.prev and current.next so UI buttons disable correctly."],
      ["Handle repeated URLs", "Decide and document whether visiting the current URL is a no-op or a new entry, and normalize scheme/trailing slash before comparison."],
      ["Enforce a capacity bound", "When maxEntries is exceeded, evict from the head on visit so long sessions cannot grow memory indefinitely."],
      ["Sync with the browser", "Wire popstate to back/forward and pushState to visit, then test branching, clamping, and hydration from a saved session."]
    ],
    complexity: {
      time: "O(1) for visit (after truncating the forward branch), O(1) for a single back or forward step, and O(s) for s steps; truncation of f forward entries is O(f) to release references.",
      space: "O(h) for h retained history entries (bounded by maxEntries), with O(1) extra cursor overhead."
    },
    edgeCases: [
      "Calling back() at the first entry or forward() at the last entry: clamp to the endpoint and return the current URL instead of throwing.",
      "Visiting a new URL after going back: discard the entire forward branch so stale forward pages cannot reappear.",
      "steps larger than available entries: move to the boundary and return that URL rather than failing.",
      "Session restoration from localStorage: rebuild the linked list safely from a serialized array and drop malformed or non-string URLs."
    ],
    starter: `class BrowserHistory {
  constructor(home, maxEntries = Infinity) {
    this.current = { url: home, prev: null, next: null }
    this.head = this.current; this.size = 1; this.maxEntries = maxEntries
  }
  visit(url) {
    this.current.next = null // drop forward branch
    const node = { url, prev: this.current, next: null }
    this.current = node
    if (++this.size > this.maxEntries) { this.head = this.head.next; this.head.prev = null; this.size-- }
  }
  back(steps = 1) { while (steps-- > 0 && this.current.prev) this.current = this.current.prev; return this.current.url }
  forward(steps = 1) { while (steps-- > 0 && this.current.next) this.current = this.current.next; return this.current.url }
}`,
    resources: [
      "HTML Living Standard: History interface, session history, and popstate event",
      "Doubly linked list with cursor and branch truncation (persistent undo-tree comparison)",
      "React Router navigation and location key design for SPA history"
    ],
    hints: [
      "Nudge: You need to move in both directions, so a singly linked list or single array cursor is awkward — use prev and next pointers.",
      "Approach: Keep a cursor node; visit() sets current.next = null then links a new node; back() and forward() walk prev/next and stop at null.",
      "Edge cases / pseudocode: guard while (steps > 0 && current.prev) before stepping; on visit, dropping current.next is what implements browser branching."
    ],
    tests: [
      "Starting at 'a', visit 'b', 'c', back(1) -> 'b', then visit 'd' makes forward() stay at 'd'.",
      "back(99) from the first page stays on the first page; forward(99) from the newest page stays on the newest page.",
      "canBack and canForward flags match cursor position after every operation.",
      "With maxEntries = 3, visiting five pages retains only the most recent three and back(2) from the end reaches the third."
    ],
    playground: "browser-history",
    xp: 120
  },

  32: {
    summary: "Build an undo/redo engine for a text or canvas editor using two stacks of reversible commands or state snapshots. Reliable undo is a baseline expectation in every creative tool, spreadsheet, and IDE, and users judge it by how predictably it handles branching edits and rapid input. The core challenge is clearing the redo branch at the right moment, coalescing keystrokes into meaningful units, and bounding memory on long sessions.",
    stack: ["TypeScript", "Command pattern with two stacks", "React or Redux", "Immer immutable state", "Vitest"],
    architecture: [
      ["Editor Store", "Holds the current document snapshot and exposes dispatch(command) to mutate it immutably."],
      ["Undo Stack", "Stores executed commands with their inverse payloads (or prior snapshots) in application order."],
      ["Redo Stack", "Stores undone commands so redo re-applies them in the original order."],
      ["Coalescing Gate", "Groups consecutive keystrokes or drags within a time window and on the same field into one undo step."],
      ["Toolbar / Shortcuts", "Wires Ctrl+Z and Ctrl+Y / Ctrl+Shift+Z buttons to undo(), redo(), canUndo, and canRedo."]
    ],
    dataModel: "Command = { type: 'insert' | 'delete' | 'replace' | 'style', at: number, before: string, after: string, timestamp: number, mergeKey?: string }. State: undoStack: Command[], redoStack: Command[], document: string, cursor: number; snapshot variant stores { document, selectionStart, selectionEnd } per entry.",
    steps: [
      ["Model reversible commands", "Represent each edit with enough before/after data to apply() and invert() it, including cursor position."],
      ["Implement apply and undo", "On a new edit, push the command onto undoStack, clear redoStack, and update the document; undo pops and applies the inverse onto redoStack."],
      ["Implement redo", "Pop from redoStack, re-apply the forward transformation, and push it back onto undoStack."],
      ["Add edit coalescing", "Merge consecutive edits with the same mergeKey within ~500 ms into one command by combining before/after spans so a word is undone as a unit."],
      ["Preserve selection state", "Store cursor and selection with each command so undo restores the caret to where the edit happened."],
      ["Bound history memory", "Cap undoStack length (e.g. 100 steps) or store diffs rather than full document copies for large documents."],
      ["Wire keyboard shortcuts", "Bind Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, and Ctrl+Y, guard inside focused inputs when appropriate, and test branch-and-reapply flows."]
    ],
    complexity: {
      time: "O(1) amortized per command push/pop or O(E) for an edit of E characters when applying diffs; O(1) for canUndo/canRedo checks.",
      space: "O(H * D) for H history steps storing full document snapshots of size D, reduced to O(H * E) by storing only changed spans/diffs."
    },
    edgeCases: [
      "New edit after undo: clear the redoStack immediately so redo cannot replay a divergent timeline.",
      "Empty stacks: undo() and redo() are no-ops and their capability flags are false, never throwing on underflow.",
      "Rapid typing: without coalescing, each character becomes its own undo step; merge by mergeKey and time window.",
      "Large documents: full snapshots per step exhaust memory, so store minimal diffs or inverse spans and enforce a history cap."
    ],
    starter: `class UndoRedoEditor {
  constructor(initial = "") { this.document = initial; this.undoStack = []; this.redoStack = [] }
  applyEdit(before, after, at, mergeKey = null) {
    const top = this.undoStack.at(-1), now = Date.now()
    if (top && mergeKey && top.mergeKey === mergeKey && now - top.timestamp < 500) { top.after = after; top.timestamp = now }
    else this.undoStack.push({ at, before, after, mergeKey, timestamp: now })
    this.redoStack.length = 0
    this.document = this.document.slice(0, at) + after + this.document.slice(at + before.length)
  }
  undo() {
    const c = this.undoStack.pop(); if (!c) return false
    this.document = this.document.slice(0, c.at) + c.before + this.document.slice(c.at + c.after.length)
    this.redoStack.push(c); return true
  }
  redo() {
    const c = this.redoStack.pop(); if (!c) return false
    this.document = this.document.slice(0, c.at) + c.after + this.document.slice(c.at + c.before.length)
    this.undoStack.push(c); return true
  }
}`,
    resources: [
      "Gamma et al. Command pattern and the memento pattern for reversible operations",
      "Text Editor / CRDT diff representations: replace spans vs full snapshots",
      "Redux undo/redo recipe and Immer structural sharing for immutable state"
    ],
    hints: [
      "Nudge: Two stacks are enough — undo moves commands from the undo stack to the redo stack, and redo moves them back.",
      "Approach: Store inverse spans { at, before, after } per edit; push on apply, clear redo on any new edit, and swap stacks on transitions.",
      "Edge cases / pseudocode: before = document.slice(at, at + deletedLen); after = insertedText; undo writes document.slice(0, at) + before + document.slice(at + after.length)."
    ],
    tests: [
      "Typing 'hello', undo twice, redo once restores 'hel' and canRedo remains true.",
      "After undo, making a new edit clears redo so redo() returns false.",
      "Undo and redo on an untouched editor do nothing and never throw.",
      "Ten rapid keystrokes tagged with the same mergeKey collapse into one undo step."
    ],
    playground: "undo-redo",
    xp: 130
  },

  33: {
    summary: "Build a priority job scheduler that accepts jobs with priority and deadline, queues them for a bounded worker pool, and supports retries and cancellation. Background processing for email, webhooks, and report generation depends on predictable ordering and no lost or duplicated work under bursts. The core challenge is combining immediate ready jobs with future-scheduled jobs while enforcing concurrency, deadlines, and idempotent execution.",
    stack: ["TypeScript or Python", "Binary min-heap", "FIFO queue", "Redis + Lua or BullMQ", "Worker threads", "Vitest"],
    architecture: [
      ["Job API", "Validates and persists jobs with idempotencyKey, priority, runAt, and deadline, returning a jobId."],
      ["Ready Heap", "Min-heap ordered by (priority ASC, deadline ASC, createdAt ASC) for immediately runnable jobs."],
      ["Delayed Timer", "Secondary min-heap keyed by runAt that promotes due jobs into the ready heap on each tick."],
      ["Worker Pool", "Leases up to maxWorkers jobs concurrently, tracks attempts, and applies exponential backoff on failure."],
      ["State Store", "Persists job status (queued, running, succeeded, failed, cancelled) and result/error payloads."]
    ],
    dataModel: "jobs(id PK, idempotency_key UNIQUE, payload JSONB, priority INT, run_at TIMESTAMPTZ, deadline TIMESTAMPTZ, status TEXT, attempts INT, max_attempts INT, locked_by TEXT, locked_until TIMESTAMPTZ, last_error TEXT, created_at TIMESTAMPTZ). API: POST /jobs, GET /jobs/:id, POST /jobs/:id/cancel, GET /jobs?status=&limit=.",
    steps: [
      ["Define job schema", "Store priority, runAt, deadline, attempts, maxAttempts, and a UNIQUE idempotencyKey so retried submissions deduplicate."],
      ["Implement priority heap", "Build a binary min-heap comparing priority, then deadline, then createdAt to guarantee deterministic ordering."],
      ["Handle delayed jobs", "Keep a second heap ordered by runAt and promote all jobs with runAt <= now into the ready heap on each scheduler tick."],
      ["Build the dispatch loop", "Pop up to (maxWorkers - activeCount) ready jobs, atomically mark them running with a lease, and hand them to workers."],
      ["Add retries and backoff", "On failure, increment attempts and reschedule with exponential backoff + jitter until maxAttempts, then move to dead-letter."],
      ["Enforce deadlines", "Skip or cancel jobs whose deadline has passed before dispatch and abort running jobs that exceed their deadline via AbortController."],
      ["Recover leases", "Run a sweep that reclaims jobs whose locked_until expired due to a crashed worker, then test burst, cancel, and retry paths."]
    ],
    complexity: {
      time: "O(log n) to enqueue or dequeue a job among n ready jobs; O(m log m) to promote m due delayed jobs per tick; O(log n) per status update.",
      space: "O(n) for n pending jobs across the ready and delayed heaps plus O(W) active worker slots."
    },
    edgeCases: [
      "Missed deadlines: discard expired jobs at dequeue time with status expired rather than executing stale work.",
      "Worker crash mid-job: lease expiration (locked_until) lets the sweeper requeue the job safely with an idempotent handler.",
      "Duplicate submissions: UNIQUE(idempotency_key) returns the existing jobId instead of creating a second execution.",
      "Priority starvation of low-priority jobs: apply age-based priority boosting or fair scheduling when the queue never drains."
    ],
    starter: `class JobScheduler {
  constructor(maxWorkers = 4) {
    this.ready = []; this.delayed = []; this.active = 0; this.maxWorkers = maxWorkers; this.seq = 0
  }
  enqueue(job) {
    const item = { ...job, seq: ++this.seq, runAt: job.runAt ?? Date.now() }
    this._push(item.runAt > Date.now() ? this.delayed : this.ready, item)
  }
  tick(now = Date.now()) {
    while (this.delayed.length && this.delayed[0].runAt <= now)
      this._push(this.ready, this._pop(this.delayed))
    const dispatched = []
    while (this.active < this.maxWorkers && this.ready.length) {
      const job = this._pop(this.ready)
      if (job.deadline >= now) { this.active++; dispatched.push(job) }
    }
    return dispatched
  }
}`,
    resources: [
      "Priority queue / binary heap implementation and stability via sequence numbers",
      "Timer wheels and delayed job queues (Hashed Timing Wheel paper)",
      "Idempotent job processing with lease-based locking (SQS visibility timeout or BullMQ docs)"
    ],
    hints: [
      "Nudge: Two heaps make this clean — one for jobs due now ordered by priority/deadline, one for future runAt timestamps.",
      "Approach: On tick(), promote due delayed jobs, then pop up to maxWorkers - active from the ready heap and mark them leased before running.",
      "Edge cases / pseudocode: compute backoff = min(cap, base * 2**attempts) + jitter; check deadline < now before dispatch; reclaim jobs whose lease expired."
    ],
    tests: [
      "Jobs with priority 1 run before priority 10 regardless of insertion order.",
      "A job with runAt 200 ms in the future does not dispatch on a tick at t=0 but does after advancing the clock.",
      "A failing job retries with backoff and succeeds on attempt 3 without duplicating the side effect of earlier attempts.",
      "Cancelling a queued job prevents dispatch, and active concurrency never exceeds maxWorkers."
    ],
    playground: "scheduler",
    xp: 160
  },

  34: {
    summary: "Implement and compare two rate-limiting shapes — token bucket and leaky bucket — behind one middleware interface so you can observe how each handles bursts and steady traffic. API gateways use token bucket to allow controlled bursts and leaky bucket to smooth traffic into a downstream service at a fixed rate. The core challenge is making refill/leak calculations atomic per client under concurrency and returning accurate rejection headers.",
    stack: ["Redis", "Lua scripting for atomicity", "Node.js or TypeScript", "HTTP middleware", "Prometheus and Grafana"],
    architecture: [
      ["Policy Config", "Defines capacity, refill/leak rate, clock source, and the active strategy per route or client tier."],
      ["Token Bucket Engine", "Tracks tokens and lastRefillAt; refills by elapsed * rate up to capacity and consumes one token per request."],
      ["Leaky Bucket Engine", "Tracks a FIFO queue of request timestamps (or virtual finish time) and drains at one request per interval."],
      ["Redis Atomic Layer", "Runs each policy's decision inside a single EVAL Lua script to prevent race conditions across instances."],
      ["Response Middleware", "Sets X-RateLimit-Remaining and Retry-After, returns 429 with a JSON error, and emits metrics."]
    ],
    dataModel: "Redis HASH rl:token:{client} = { tokens, last_refill_ms } and rl:leaky:{client} = { last_out_ms, queue_len } (or ZSET rl:leaky:{client} with member request_id and score enqueue_ms). API decision record: { allowed: boolean, remaining: number, retryAfterMs: number, policy: 'token' | 'leaky' }.",
    steps: [
      ["Define the common interface", "Expose allow(clientId, cost = 1) returning allowed, remaining, and retryAfterMs so both policies are interchangeable."],
      ["Implement token bucket", "Compute elapsed = now - lastRefillMs, add elapsed * refillRate capped at capacity, then subtract cost only if tokens >= cost."],
      ["Implement leaky bucket", "Maintain a fixed-capacity FIFO or virtual completion timestamp; admit a request only if its scheduled finish time is within the queue tolerance."],
      ["Make decisions atomic", "Move reads and writes into one Redis Lua script using TIME so concurrent requests cannot both spend the same token."],
      ["Set HTTP semantics", "Return 429 Too Many Requests with Retry-After in seconds, plus X-RateLimit-Limit and X-RateLimit-Remaining on every response."],
      ["Expose a comparison view", "Send an identical burst to both policies and chart accepted vs rejected requests to show token bucket allowing bursts while leaky bucket smooths."],
      ["Handle key hygiene", "Set TTL on Redis keys equal to the refill horizon so inactive clients do not accumulate keys forever."]
    ],
    complexity: {
      time: "O(1) per decision for both policies with O(1) arithmetic state; O(log q) if a ZSET is used for the leaky queue of q entries.",
      space: "O(C) per client where C is the bucket capacity (O(1) for the virtual-time variant), plus O(clients) keys in Redis."
    },
    edgeCases: [
      "Clock skew across app servers: use Redis TIME inside the Lua script as the single authoritative clock.",
      "Cost greater than capacity: reject immediately with Retry-After rather than allowing an impossible burst.",
      "Idle clients: cap refilled tokens at capacity so long inactivity cannot accumulate an unbounded burst allowance.",
      "Burst vs smoothing expectation: token bucket permits a burst up to capacity, while leaky bucket rejects or queues beyond its drain rate — document which policy each route uses."
    ],
    starter: `-- Redis Lua: token bucket, KEYS[1]=rl:token:{client}
local cap = tonumber(ARGV[1])
local rate = tonumber(ARGV[2]) -- tokens per ms
local cost = tonumber(ARGV[3])
local now = tonumber(redis.call('TIME')[1]) * 1000
local state = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(state[1]) or cap
local ts = tonumber(state[2]) or now
tokens = math.min(cap, tokens + (now - ts) * rate)
local allowed = tokens >= cost
if allowed then tokens = tokens - cost end
redis.call('HMSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('PEXPIRE', KEYS[1], math.ceil(cap / rate) + 1000)
local retry = allowed and 0 or math.ceil((cost - tokens) / rate)
return { allowed and 1 or 0, math.floor(tokens), retry }`,
    resources: [
      "RFC 6585: Additional HTTP Status Codes, section on 429 Too Many Requests and Retry-After",
      "Redis EVAL / Lua scripting documentation for atomic multi-key rate limiting",
      "Token Bucket vs Leaky Bucket traffic shaping (RFC 2697 and RFC 2698) comparison"
    ],
    hints: [
      "Nudge: Token bucket is about available credit that accumulates; leaky bucket is about a fixed drain rate that smooths output.",
      "Approach: Store (tokens, lastRefillMs) for token bucket and a drain timestamp or FIFO for leaky bucket, with both updates inside a Redis Lua script.",
      "Edge cases / pseudocode: tokens = min(capacity, tokens + (now - ts) * rate); allowed = tokens >= cost; retryAfterMs = ceil((cost - tokens) / rate)."
    ],
    tests: [
      "With capacity 5 and refill 1 token/sec, five immediate requests pass and the sixth returns 429.",
      "After 2 seconds of idle time, token bucket admits a burst of 2 while leaky bucket still drains at its fixed interval.",
      "Ten concurrent clients calling allow() simultaneously never over-admit beyond capacity.",
      "429 responses include Retry-After in seconds and X-RateLimit-Remaining is 0 when exhausted."
    ],
    playground: "rate-limiter",
    xp: 150
  },

  35: {
    summary: "Build a Bloom filter that answers 'possibly in set' or 'definitely not in set' using a compact bitset and k independent hash functions. Large-scale systems use it to avoid unnecessary disk or database lookups for nonexistent keys in web crawlers, caches, and deduplication pipelines. The core challenge is choosing bit array size and hash count to hit a target false-positive rate while guaranteeing zero false negatives.",
    stack: ["TypeScript or Python", "Bitset / Uint8Array", "Double hashing (Kirsch-Mitzenmacher)", "MurmurHash or FNV-1a", "Vitest or pytest"],
    architecture: [
      ["Sizing Calculator", "Derives bit count m and hash count k from expected insertions n and target false-positive probability p."],
      ["Hash Generator", "Produces k positions from two base hashes using h_i = h1(key) + i * h2(key) mod m."],
      ["Bit Array Store", "Holds m bits in a compact Uint8Array or BigInt buffer with get/set bit operations."],
      ["Query API", "Exposes add(key) and contains(key), returning false on any unset bit and true otherwise with known p."],
      ["Persistence Layer", "Serializes the bitset plus m and k to a binary file or Redis bitmap and restores it without re-inserting keys."]
    ],
    dataModel: "BloomFilter = { m: number, k: number, bits: Uint8Array of ceil(m / 8) bytes, inserted: number }. Optional Redis bitmap: SETBIT bloom:{name} offset 1 and GETBIT for each of k offsets. API: POST /bloom/:name { key }, GET /bloom/:name/contains?key= -> { possible: boolean, estimatedFPR: number }.",
    steps: [
      ["Compute filter parameters", "Use m = ceil(-n * ln(p) / (ln 2)^2) and k = round((m / n) * ln 2) from expected items n and target false-positive rate p."],
      ["Implement bit primitives", "Allocate Uint8Array(ceil(m / 8)) and write getBit/setBit using index = offset >> 3 and mask = 1 << (offset & 7)."],
      ["Generate k hash positions", "Hash the key twice with independent 64-bit hash seeds and derive h_i = (h1 + i * h2 + i^2) mod m via double hashing."],
      ["Implement add", "For each of the k positions, set the corresponding bit to 1 and increment inserted."],
      ["Implement contains", "Check all k bits and return false immediately on the first zero; if all are set, return true as a probabilistic positive."],
      ["Handle capacity overflow", "Track inserted vs n, expose estimatedFPR = (1 - e^(-k * inserted / m))^k, and rotate to a larger filter when p is exceeded."],
      ["Test empirically", "Insert 10,000 keys, verify zero false negatives, and measure the observed false-positive rate against the configured target."]
    ],
    complexity: {
      time: "O(k) for both add and contains, independent of the number of inserted items n, where k ~ 7 for a 1% target rate.",
      space: "O(m) bits where m = -n ln(p) / (ln 2)^2, about 9.6 bits per item for p = 0.01; no storage of the keys themselves."
    },
    edgeCases: [
      "Zero false negatives is mandatory: never return false when a key was inserted, even after heavy bit saturation.",
      "Exceeding designed capacity n: false-positive rate climbs rapidly, so monitor inserted count and roll over to a larger or layered filter.",
      "Empty string or binary keys: serialize keys unambiguously (e.g. length-prefixed bytes) before hashing to avoid collisions between 'ab'+'c' and 'a'+'bc'.",
      "Deletion requirement: plain Bloom filters cannot delete safely; use a Counting Bloom Filter with 4-bit counters per slot only if removals are required."
    ],
    starter: `class BloomFilter {
  constructor(n, p = 0.01) {
    this.m = Math.ceil(-n * Math.log(p) / Math.LN2 ** 2)
    this.k = Math.max(1, Math.round((this.m / n) * Math.LN2))
    this.bits = new Uint8Array(Math.ceil(this.m / 8)); this.inserted = 0
  }
  _hashes(key) {
    let h1 = 2166136261, h2 = 0x9e3779b9
    for (const ch of key) { h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619) >>> 0; h2 = Math.imul(h2 ^ ch.charCodeAt(0), 2246822519) >>> 0 }
    return Array.from({ length: this.k }, (_, i) => (h1 + i * h2 + i * i) % this.m)
  }
  add(key) { for (const pos of this._hashes(key)) this.bits[pos >> 3] |= 1 << (pos & 7); this.inserted++ }
  contains(key) { return this._hashes(key).every(pos => this.bits[pos >> 3] & (1 << (pos & 7))) }
}`,
    resources: [
      "Bloom Filters:Space/Time Trade-offs in Hash Coding with Allowable Errors (Burton H. Bloom, 1970)",
      "Kirsch-Mitzenmacher double hashing: less hashing, same performance",
      "Counting Bloom Filters and scalable Bloom filters for dynamic sets"
    ],
    hints: [
      "Nudge: You cannot store the keys themselves; set k bits per key in a bit array and treat 'all bits set' as 'possibly present'.",
      "Approach: Size m from n and p, derive k hash offsets with double hashing, set them in add(), and short-circuit on the first zero bit in contains().",
      "Edge cases / pseudocode: bitIndex = offset >> 3, mask = 1 << (offset & 7); estimate FPR with (1 - exp(-k * inserted / m))^k and rotate when it exceeds target."
    ],
    tests: [
      "Every one of 1,000 inserted keys returns contains(key) === true with zero false negatives.",
      "With n=1,000 and p=0.01, the false-positive rate over 10,000 absent keys is under roughly 2%.",
      "contains() on an empty filter returns false for every key.",
      "Serializing and reloading the bitset preserves all previously inserted keys."
    ],
    playground: "bloom",
    xp: 140
  },

  36: {
    summary: "Build a consistent hashing ring that distributes keys across a dynamic set of backend nodes so adding or removing a server moves only about K/N keys instead of nearly all of them. Sharded caches, distributed KV stores, and load balancers rely on this property to scale without cache stampeding. The core challenge is placing virtual nodes for balanced load and resolving key ownership quickly with minimal movement and replica diversity.",
    stack: ["TypeScript or Go", "Hash ring with sorted virtual nodes", "Binary search", "xxHash or MurmurHash", "Redis or etcd for membership", "Vitest"],
    architecture: [
      ["Ring Builder", "Maps each physical node to v virtual node positions via hash(nodeId + '#' + replicaIndex) and stores them sorted."],
      ["Key Locator", "Hashes the key, binary-searches the first virtual node position clockwise with wrap-around, and returns its owner."],
      ["Replica Selector", "Walks clockwise to collect N distinct physical nodes so replicas never land on the same server."],
      ["Membership Watcher", "Adds or removes nodes on topology change and reports the diff of reassigned key ranges."],
      ["Client Router", "Caches the ring snapshot with a version number and routes reads/writes to primary and replica nodes."]
    ],
    dataModel: "RingEntry = { position: uint64, nodeId: string, vnodeIndex: number } in a sorted array; nodeWeights: Map<nodeId, number> controlling virtual node count. API: GET /ring/nodes, POST /ring/nodes { nodeId, weight }, POST /ring/lookup { key, replicas } -> [{ nodeId, position }].",
    steps: [
      ["Choose a uniform hash", "Use a 64-bit non-cryptographic hash such as xxHash or MurmurHash3 for both keys and virtual node labels to spread positions evenly."],
      ["Generate virtual nodes", "For each physical node create v = baseVnodes * weight labels like nodeId#0..nodeId#v-1, hash them, and sort the resulting (position, nodeId) pairs."],
      ["Implement clockwise lookup", "Binary-search for the first ring entry with position >= hash(key), wrapping to index 0 when none exists."],
      ["Collect distinct replicas", "Walk clockwise from the primary entry, skipping duplicate nodeIds, until N distinct owners are found or the ring is exhausted."],
      ["Handle node joins and leaves", "Add or remove only that node's virtual entries, then compute which key ranges changed to verify minimal movement."],
      ["Prevent hot partitions", "Measure per-node key distribution and adjust virtual node count or weight for heterogeneous server capacities."],
      ["Test rebalancing", "With 10 nodes and 100,000 keys, add an 11th node and verify roughly 1/11 of keys moved and no key maps to two primaries."]
    ],
    complexity: {
      time: "O(V log V) to build a ring with V total virtual nodes; O(log V) per key lookup via binary search; O(V) worst-case per replica walk to find distinct physical owners.",
      space: "O(V) for sorted virtual node entries plus O(N) for physical node weights, independent of the number of keys K."
    },
    edgeCases: [
      "Fewer physical nodes than requested replicas: return only the available distinct nodes instead of looping forever or duplicating a primary.",
      "Empty ring: return an explicit 'no nodes available' error rather than dividing by zero or reading index -1.",
      "Hash collisions between virtual nodes: tie-break by (position, nodeId, vnodeIndex) so sort order is deterministic across clients.",
      "Uneven load with few virtual nodes: increase vnode count (e.g. 100-200 per node) to tighten the standard deviation of keys per node."
    ],
    starter: `class ConsistentHashRing {
  constructor(vnodes = 128) { this.vnodes = vnodes; this.ring = [] }
  _hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h }
  addNode(id, weight = 1) {
    for (let i = 0; i < this.vnodes * weight; i++) this.ring.push({ pos: this._hash(id + "#" + i), id })
    this.ring.sort((a, b) => a.pos - b.pos || a.id.localeCompare(b.id))
  }
  removeNode(id) { this.ring = this.ring.filter(e => e.id !== id) }
  lookup(key, replicas = 1) {
    if (!this.ring.length) throw new Error("empty ring")
    const n = this.ring.length, pos = this._hash(key), lo = 0, hi = n - 1; let idx = n
    while (lo <= hi) { const m = (lo + hi) >> 1; if (this.ring[m].pos >= pos) { idx = m; hi = m - 1 } else lo = m + 1 }
    const out = [], seen = new Set()
    for (let i = 0; i < n && out.length < replicas; i++) {
      const id = this.ring[(idx + i) % n].id
      if (!seen.has(id)) { seen.add(id); out.push(id) }
    }
    return out
  }
}`,
    resources: [
      "Karger et al., Consistent Hashing and Random Trees (1997) and the original distributed caching paper",
      "Dynamo: Amazon's Highly Available Key-value Store — virtual nodes and replica selection",
      "Jump Consistent Hash as a memory-efficient alternative and its trade-offs"
    ],
    hints: [
      "Nudge: Map both servers and keys onto the same numeric circle, then assign each key to the first server clockwise from its hash.",
      "Approach: Insert v virtual node hashes per physical server into a sorted array; use binary search with wrap-around for lookup and skip duplicate nodeIds for replicas.",
      "Edge cases / pseudocode: idx = lowerBound(ring, hash(key)) % ring.length; removeNode filters by nodeId; measure moved keys as count(lookupBefore(k) !== lookupAfter(k))."
    ],
    tests: [
      "With 10 nodes and 100,000 keys, adding an 11th node moves between 7% and 12% of keys.",
      "Removing a node reassigns only that node's keys and leaves every other key's owner unchanged.",
      "lookup(key, 3) returns three distinct nodeIds when at least three nodes exist.",
      "lookup on an empty ring throws a clear error and lookup with replicas > node count returns only existing nodes."
    ],
    playground: "hash-ring",
    xp: 200
  },

  37: {
    summary: "Design a chat message ordering service that delivers messages in a consistent order within each conversation even when clients send through different servers and connections. Chat correctness breaks down when messages appear out of causal order, duplicate on retries, or arrive after a reconnect. The core challenge is establishing a per-conversation total order across distributed servers and buffering gaps until missing sequence numbers arrive.",
    stack: ["TypeScript or Go", "Apache Kafka", "PostgreSQL", "Monotonic sequence allocator", "WebSockets", "Redis"],
    architecture: [
      ["Message API", "Accepts client message_id, conversation_id, and body, deduplicating retries before assigning order."],
      ["Partitioned Log", "Kafka partitioned by conversation_id so all messages for one room are serialized through a single partition."],
      ["Sequencer", "Allocates a strictly increasing per-conversation seq number and persists (conversation_id, seq, message_id, body, sender_id, created_at)."],
      ["Delivery Worker", "Reads committed messages in seq order and fans out to connected WebSocket subscribers per conversation."],
      ["Client Reorder Buffer", "Buffers out-of-order seq values in a gap map, flushes contiguous runs, and resumes from last_ack_seq after reconnect."]
    ],
    dataModel: "messages(conversation_id TEXT, seq BIGINT, message_id TEXT UNIQUE, sender_id TEXT, body TEXT, created_at TIMESTAMPTZ, PRIMARY KEY (conversation_id, seq)); idempotency(client_message_id TEXT PK, conversation_id, seq). API: POST /conversations/:id/messages { clientMessageId, body } -> { seq }; GET /conversations/:id/messages?afterSeq=&limit=; WS /conversations/:id?afterSeq=.",
    steps: [
      ["Define ordering scope", "Choose total order per conversation (not global) and partition Kafka by conversation_id so a single consumer preserves partition order."],
      ["Deduplicate client retries", "Store client_message_id with a UNIQUE constraint and return the already-assigned seq when a retry arrives."],
      ["Assign monotonic sequence numbers", "Use an atomic per-conversation counter in PostgreSQL or a single-partition sequencer to allocate dense increasing seq values."],
      ["Persist before acknowledging", "Commit the row with (conversation_id, seq) before returning 201 or publishing to the WebSocket broadcaster."],
      ["Buffer gaps on clients", "Keep a Map<seq, message> and a nextExpectedSeq; emit only contiguous messages and flush buffered ones as holes fill."],
      ["Implement resume and ack", "Track lastAckSeq per client, send it on reconnect, and replay messages with seq > lastAckSeq from the database."],
      ["Test concurrency and failure", "Send from multiple servers at once, kill a sequencer mid-write, and verify no duplicate seq or permanently missing message."]
    ],
    complexity: {
      time: "O(1) average per message for idempotency lookup, sequence assignment, and buffered insertion; O(m) to flush m contiguous buffered messages.",
      space: "O(g) client buffer space for g out-of-order messages in the gap, plus O(M) stored messages per conversation."
    },
    edgeCases: [
      "Retried client sends: deduplicate by client_message_id and return the original seq instead of inserting a second message.",
      "Dropped WebSocket frames leaving sequence gaps: buffer messages with seq > nextExpectedSeq and flush in order when the missing seq arrives.",
      "Reconnect with stale cursor: replay from lastAckSeq via GET ?afterSeq= and reconcile any overlap using seq deduplication.",
      "Multi-server clock skew: never use client timestamps for ordering; order strictly by server-assigned seq."
    ],
    starter: `-- Atomic per-conversation sequenced insert (PostgreSQL)
INSERT INTO idempotency (client_message_id, conversation_id)
VALUES ($1, $2)
ON CONFLICT (client_message_id) DO NOTHING;
-- If 0 rows inserted, SELECT existing seq and return it.
WITH next_seq AS (
  SELECT COALESCE(MAX(seq), 0) + 1 AS seq
  FROM messages WHERE conversation_id = $2
)
INSERT INTO messages (conversation_id, seq, message_id, sender_id, body, created_at)
SELECT $2, next_seq.seq, $1, $3, $4, NOW() FROM next_seq
RETURNING conversation_id, seq, message_id;`,
    resources: [
      "Kafka partitioning and ordering guarantees (Apache Kafka documentation)",
      "Lamport logical clocks and total order broadcast vs per-room sequencing",
      "WebSocket resume patterns with sequence cursors and idempotent client replay"
    ],
    hints: [
      "Nudge: Client timestamps cannot be trusted across devices; let the server assign an increasing number scoped to each conversation.",
      "Approach: Partition by conversation_id, deduplicate clientMessageId, atomically allocate seq = max(seq)+1, and buffer out-of-order frames by seq on the client.",
      "Edge cases / pseudocode: buffer.set(msg.seq, msg); while (buffer.has(nextSeq)) emit(buffer.get(nextSeq++)); on reconnect fetch ?afterSeq=lastAckSeq."
    ],
    tests: [
      "Two messages sent concurrently from different servers receive distinct consecutive seq values in one conversation.",
      "Sending the same clientMessageId twice creates one row and returns the same seq both times.",
      "Delivering seq 1, 3, 2 to the client renders 1, 2, 3 even though 2 arrived last.",
      "After reconnect with afterSeq=5, only messages with seq > 5 are replayed with no duplicates."
    ],
    playground: "ordering",
    xp: 180
  },

  38: {
    summary: "Build a notification fanout service that delivers an actor's event to all of their followers through an efficient push or pull strategy. Feeds, mentions, and live alerts all require fanning one write out to thousands or millions of recipients without overwhelming the database. The core challenge is choosing between fanout-on-write and fanout-on-read, handling celebrity accounts with huge follower graphs, and deduplicating deliveries.",
    stack: ["TypeScript or Go", "Graph adjacency lists", "Apache Kafka", "Redis Sorted Sets", "PostgreSQL", "BullMQ or Celery"],
    architecture: [
      ["Event Ingestor", "Receives post.created or mention events and looks up the actor's follower count and follower graph."],
      ["Fanout Router", "Chooses push-on-write for normal accounts and pull-on-read or hybrid fanout for high-fanout celebrities."],
      ["Delivery Queue", "Partitions recipient jobs by follower_id and enqueues (actor_id, event_id, recipient_id) tasks with retries."],
      ["Inbox Store", "Writes into per-user Redis ZSET inbox:{userId} scored by event timestamp, capping each inbox at N items."],
      ["Read API", "GET /notifications merges pushed inbox items with pull-on-read celebrity events, sorted by timestamp and deduplicated."]
    ],
    dataModel: "follows(follower_id TEXT, followee_id TEXT, created_at TIMESTAMPTZ, PRIMARY KEY (follower_id, followee_id)) with index on followee_id; events(event_id PK, actor_id, type, payload JSONB, created_at); delivered(event_id, recipient_id, status, PRIMARY KEY (event_id, recipient_id)); Redis ZSET inbox:{user_id} -> member event_id, score created_at_ms.",
    steps: [
      ["Model the follow graph", "Store directed edges follower_id -> followee_id with an index on followee_id to fetch an actor's followers efficiently."],
      ["Set a fanout threshold", "Classify actors as normal or celebrity based on follower count (e.g. 10,000) and document the threshold."],
      ["Implement fanout-on-write", "For normal actors, page through followers and enqueue one delivery task per recipient with event_id in the payload."],
      ["Implement fanout-on-read", "For celebrities, store the event once and at read time merge recent celebrity events from followed celebrities with the user's inbox."],
      ["Deduplicate deliveries", "Enforce PRIMARY KEY (event_id, recipient_id) in delivered and use ZADD over Redis ZSETs so retries cannot create duplicate notifications."],
      ["Apply rate limits and trimming", "Skip or batch recipients whose notification quotas are exhausted and ZREMRANGEBYRANK each inbox to keep only the latest N items."],
      ["Test scale and failure", "Simulate a celebrity with 1,000,000 followers to confirm zero per-follower writes, then test worker retries and partial fanout recovery."]
    ],
    complexity: {
      time: "O(F log F) to enqueue push fanout for F followers of a normal actor; O(C log C + M log M) on read for C followed celebrities and M merged inbox items; O(1) write for a celebrity event.",
      space: "O(F) queued messages for a full fanout plus O(U * N) inbox entries for U users retaining N notifications each."
    },
    edgeCases: [
      "Celebrity accounts with millions of followers: switch to pull-on-read so a single post does not generate millions of queue jobs.",
      "Duplicate fanout from retried workers: deduplicate on (event_id, recipient_id) and rely on idempotent ZADD / INSERT ON CONFLICT.",
      "Follow/unfollow during an in-flight fanout: check the current edge at delivery time or accept eventual consistency within one event cycle.",
      "Muted users, blocklists, and notification preferences: filter recipients before enqueueing and again at read time to avoid leaking events."
    ],
    starter: `const CELEBRITY_THRESHOLD = 10000
async function publishEvent(event, db, queue) {
  const count = await db.followers.count(event.actorId)
  if (count > CELEBRITY_THRESHOLD) {
    await db.celebrityEvents.insert({ ...event, fanoutMode: "pull" })
    return { mode: "pull", enqueued: 0 }
  }
  let enqueued = 0
  for await (const page of db.followers.pages(event.actorId, 1000)) {
    await queue.pushBatch(page.map(followerId => ({ eventId: event.id, recipientId: followerId })))
    enqueued += page.length
  }
  return { mode: "push", enqueued }
}
async function deliver(job, db, cache) {
  await db.delivered.insertOnce(job.eventId, job.recipientId)
  await cache.zadd("inbox:" + job.recipientId, job.createdAt, job.eventId)
  await cache.zremrangeByRank("inbox:" + job.recipientId, 0, -201)
}`,
    resources: [
      "Fanout on Write vs Fanout on Read trade-offs (Twitter / Instagram engineering blogs)",
      "Redis Sorted Sets for per-user inboxes and ZREMRANGEBYRANK trimming",
      "Write amplification and hot-key partitioning in social graph systems"
    ],
    hints: [
      "Nudge: Do not blindly write one notification row per follower — decide whether to push at write time or pull at read time based on follower count.",
      "Approach: Use a hybrid: normal actors push into per-user inbox ZSETs via a queue, celebrities store one event merged at read time.",
      "Edge cases / pseudocode: if (followerCount > THRESHOLD) storeOnce(event); else for (const f of followers) enqueue({eventId, recipientId: f}); dedupe with (event_id, recipient_id)."
    ],
    tests: [
      "An actor with 50 followers produces exactly 50 inbox entries, one per follower, with no duplicates on retry.",
      "An actor with 50,000 followers enqueues zero per-follower jobs and appears in readers' notifications via pull-on-read.",
      "A merged inbox for a user following both a normal actor and a celebrity is sorted by createdAt with no duplicate eventIds.",
      "Inboxes are trimmed to the newest 200 notifications after a burst of 500 events."
    ],
    playground: "fanout",
    xp: 170
  },

  39: {
    summary: "Build a social feed ranking pipeline that gathers candidate posts from followed accounts and interests, scores them with engagement and recency signals, and returns the top N in personalized order. Every social product ranks a massive candidate pool into a tiny viewport where ordering directly affects retention. The core challenge is blending multiple normalized signals with time decay and merging sharded top-N results efficiently without re-sorting everything.",
    stack: ["Python or TypeScript", "Binary min-heap top-N merge", "Redis Sorted Sets", "Feature store", "Logistic regression or LightGBM", "Vector embeddings"],
    architecture: [
      ["Candidate Generator", "Collects recent posts from followed users, topic subscriptions, and embedding-similar content into a deduplicated candidate set."],
      ["Feature Extractor", "Computes recency decay, author affinity, author-post interaction history, engagement rate, and content embedding similarity."],
      ["Scoring Model", "Combines weighted features or runs a lightweight trained ranker to produce a calibrated score per candidate."],
      ["Top-N Heap Merger", "Uses a size-N min-heap per shard and a final k-way merge to select the global top N without sorting all candidates."],
      ["Feed API", "Serves GET /feed?userId=&limit=&cursor= with stable pagination via (score, postId) keyset cursors."]
    ],
    dataModel: "posts(post_id PK, author_id, created_at, topic, embedding VECTOR, like_count, reply_count, repost_count); user_affinity(user_id, author_id, interactions FLOAT, last_seen_at); feed_candidates(user_id, post_id, score FLOAT, features JSONB). API: GET /feed?limit=20&cursor=<base64(score,post_id)> -> [{ postId, score, reason }].",
    steps: [
      ["Assemble candidates", "Merge recent posts from the follow graph, liked topics, and approximate nearest-neighbor embeddings, deduplicating by post_id."],
      ["Normalize signals", "Convert raw counts to bounded features using log1p(likes + 2*reposts + 3*replies) and exponentially decay by age: exp(-lambda * hours)."],
      ["Compute affinity", "Track per-(user, author) interaction counts with decay so frequently engaged authors rank above strangers at equal engagement."],
      ["Score with a ranker", "Start with an interpretable weighted linear score, then optionally swap in a trained model calibrated with click-through labels."],
      ["Heap top-N selection", "Maintain a min-heap of size N while scanning scored candidates so memory is O(N) regardless of candidate volume."],
      ["Add diverse re-ranking", "Apply a per-author cap and insert one fresh or exploratory item to prevent a single prolific author from filling the feed."],
      ["Paginate deterministically", "Use keyset pagination on (score DESC, post_id DESC) and cache the ranked page per user with a short TTL invalidated on new posts."]
    ],
    complexity: {
      time: "O(C * F) to extract F features for C candidates, O(C log N) to maintain the size-N top heap, and O(N log S) to merge S sharded top-N lists.",
      space: "O(C) for the deduplicated candidate set and feature vectors, O(N) for the selection heap."
    },
    edgeCases: [
      "Cold-start users with no follows or history: fall back to globally trending or topic-default posts instead of returning an empty feed.",
      "Ties in score: break ties by post_id (or created_at) so keyset pagination never skips or repeats a post across pages.",
      "Viral or spammy engagement: dampen raw like counts with log scaling and cap affinity so one viral post cannot dominate every slot.",
      "Deleted or blocked-author posts: filter candidates before scoring and again at response time to avoid serving stale ids from cache."
    ],
    starter: `import { minHeap } from "./heap.js"
const DECAY_PER_HOUR = 0.08
function scorePost(post, affinity, now = Date.now()) {
  const ageHours = Math.max(0, (now - post.createdAt) / 3_600_000)
  const engagement = Math.log1p(post.likes + 2 * post.reposts + 3 * post.replies)
  const recency = Math.exp(-DECAY_PER_HOUR * ageHours)
  const authorAffinity = Math.log1p(affinity.get(post.authorId) || 0)
  return 0.45 * recency + 0.35 * engagement + 0.20 * authorAffinity
}
function rankFeed(candidates, affinity, limit = 20) {
  const heap = [] // size-limit min-heap of [score, postId, post]
  for (const post of candidates) {
    const score = scorePost(post, affinity)
    if (heap.length < limit) minHeap.push(heap, [score, post.postId, post])
    else if (score > heap[0][0]) {
      minHeap.replaceRoot(heap, [score, post.postId, post])
    }
  }
  return heap.sort((a, b) => b[0] - a[0] || b[1].localeCompare(a[1]))
}`,
    resources: [
      "Learning to Rank for Information Retrieval: point-wise, pair-wise, and list-wise objectives",
      "Top-K retrieval and k-way heap merge algorithms for distributed ranking",
      "Keyset / cursor pagination versus OFFSET for high-write feeds"
    ],
    hints: [
      "Nudge: Separate candidate generation from scoring — you cannot apply an expensive ranker to every post in the database.",
      "Approach: Build a bounded candidate pool, compute normalized recency + engagement + affinity features, then keep the top N in a size-N min-heap.",
      "Edge cases / pseudocode: recency = exp(-lambda * ageHours); engagement = log1p(likes + 2*reposts + 3*replies); tie-break by postId for stable curors."
    ],
    tests: [
      "A recent post with high author affinity outranks an older post with similar raw likes.",
      "With 10,000 candidates and limit=20, the heap never holds more than 20 items and returns the exact same top 20 as a full sort.",
      "Repeated calls with the same inputs and cursor produce identical, non-overlapping pages.",
      "A user with no follow graph still receives a non-empty ranked feed from the trending fallback."
    ],
    playground: "feed-rank",
    xp: 170
  },

  40: {
    summary: "Build a friend suggestion engine that recommends people a user may know by exploring the social graph two hops out and counting mutual friends. 'People You May Know' drives network growth in social and professional apps, where relevance and privacy both matter. The core challenge is traversing the follow/friend graph efficiently, ranking candidates without leaking private connections, and scaling beyond a user's immediate neighborhood.",
    stack: ["TypeScript", "Graph adjacency lists", "Breadth-first search", "React", "Redis cache", "Vitest"],
    architecture: [
      ["Graph Store", "Maintains symmetric friendship edges as adjacency lists plus a blocklist and privacy visibility flags."],
      ["Two-Hop Explorer", "Runs BFS to depth 2 from the requesting user, collecting candidate nodes at the second hop."],
      ["Mutual Counter", "Intersects each candidate's friend set with the requester's direct friends and assigns a mutual-friend count."],
      ["Ranking and Filtering", "Excludes self, existing friends, blocked users, and private profiles, then sorts by mutual count and tie-breakers."],
      ["Suggestions API / UI", "Returns paginated suggestions with shared-friend names and caches the result per user with a short TTL."]
    ],
    dataModel: " friendships(user_id TEXT, friend_id TEXT, created_at TIMESTAMPTZ, PRIMARY KEY (user_id, friend_id)) stored both directions; blocks(blocker_id, blocked_id); users(user_id PK, visibility TEXT, full_name TEXT). In-memory adjacency: Map<userId, Set<userId>>. API: GET /suggestions?userId=&limit=10&offset= -> [{ userId, mutualCount, mutualFriends }].",
    steps: [
      ["Build the adjacency list", "Load symmetric friendship edges into Map<userId, Set<userId>> so neighbor iteration and set intersection are fast."],
      ["Run bounded BFS", "Start from the requesting user, traverse direct friends, then collect their friends at depth 2 without expanding further."],
      ["Exclude invalid candidates", "Skip the user themselves, existing direct friends, blocked or blocking users, and accounts with hidden visibility."],
      ["Count mutual friends", "For each candidate intersect candidateFriends with directFriends and record both the count and up to three shared friend names."],
      ["Rank deterministically", "Sort by mutualCount descending, then by recent mutual connection or user_id ascending so pagination is stable."],
      ["Cache and paginate", "Store the top ~100 ranked suggestions in Redis with a TTL invalidated on friend add/remove, then slice for the requested page."],
      ["Test sparsity and scale", "Handle isolated users with no suggestions, dense clusters, and users with thousands of friends using time-boxed sampling."]
    ],
    complexity: {
      time: "O(E_2) to enumerate two-hop edges where E_2 = sum of degrees of direct friends; O(sum_v min(deg(user), deg(v))) for set-intersection mutual counts, reducible by iterating the smaller set each time.",
      space: "O(V_2) for the two-hop candidate set and adjacency storage O(E) for E undirected friendship edges."
    },
    edgeCases: [
      "Isolated users or users whose friends have no other friends: return an empty suggestion list rather than an error.",
      "Privacy and blocks: hide any candidate whose profile is private and exclude pairs where either side has blocked the other.",
      "High-degree hubs: cap the number of direct friends expanded or sample neighbors so a celebrity's 100,000 edges do not stall BFS.",
      "Stale caches after friendship changes: invalidate the per-user suggestion key on both add and remove edge writes."
    ],
    starter: `function friendSuggestions(graph, userId, limit = 10, blocked = new Set()) {
  const friends = graph.get(userId) || new Set()
  const candidates = new Map() // candidate -> mutual friends
  for (const friend of friends) {
    for (const candidate of graph.get(friend) || []) {
      if (candidate === userId || friends.has(candidate) || blocked.has(candidate)) continue
      if (!candidates.has(candidate)) candidates.set(candidate, [])
      candidates.get(candidate).push(friend)
    }
  }
  return [...candidates.entries()]
    .map(([id, mutuals]) => ({ userId: id, mutualCount: mutuals.length, mutualFriends: mutuals.slice(0, 3) }))
    .sort((a, b) => b.mutualCount - a.mutualCount || a.userId.localeCompare(b.userId))
    .slice(0, limit)
}`,
    resources: [
      "Breadth-first search and breadth-limited graph traversal (CLRS Section 22.2)",
      "Social graph friend-recommendation algorithms: mutual friends, Adamic-Adar, and personalized PageRank",
      "Set intersection strategies (galloping / merge intersection) for sparse vs dense adjacency lists"
    ],
    hints: [
      "Nudge: Friends of friends are exactly two BFS hops away — the interesting part is counting how many paths lead to each candidate.",
      "Approach: Iterate direct friends' adjacency lists into a candidate map of mutual-friend arrays, filter self/friends/blocks, then sort by mutualCount.",
      "Edge cases / pseudocode: skip if (c === userId || friends.has(c) || blocked.has(c)); sort by (mutuals.length DESC, userId ASC); cap expansion for high-degree hubs."
    ],
    tests: [
      "A user with friends A and B, where A knows C and B knows C, receives C with mutualCount = 2.",
      "Existing friends and the user themselves never appear in suggestions.",
      "A user with no friends or with friends who have no other friends receives [].",
      "Blocked and private-profile candidates are absent from the ranked results."
    ],
    playground: "generic",
    xp: 130
  }
}

export default guides
