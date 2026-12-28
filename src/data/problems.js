import part1 from './guides/part1.js'
import part2 from './guides/part2.js'
import part3 from './guides/part3.js'
import part4 from './guides/part4.js'
import part5 from './guides/part5.js'

export const CATEGORIES = [
  "All",
  "System Design",
  "Implementation",
  "Debugging",
  "AI Engineering",
  "DevOps & Cloud",
  "Mobile Engineering",
  "Systems & CLI",
  "DSA - Arrays & Strings",
  "DSA - Hashing & Maps",
  "DSA - Stack & Queue",
  "DSA - Trees & Graphs",
  "DSA - Heap & Sorting"
]

export const PLATFORMS = ["All Platforms", "Web", "Backend", "Mobile", "DevOps", "Systems", "AI/ML", "Data"]

export const DSA_TOPICS = [
  "All DSA", "Array", "String", "Hash", "Stack", "Queue",
  "Heap", "Trie", "Tree", "Graph", "DP", "Sliding Window", "Two Pointers"
]

const GUIDES = { ...part1, ...part2, ...part3, ...part4, ...part5 }

const PALETTE = {
  'System Design': ['#F5B74F', 'rgba(245,183,79,.13)'],
  'Implementation': ['#7FB3FF', 'rgba(127,179,255,.13)'],
  'Debugging': ['#F07C6E', 'rgba(240,124,110,.13)'],
  'AI Engineering': ['#C49BFF', 'rgba(196,155,255,.13)'],
  'DevOps & Cloud': ['#5FD0A4', 'rgba(95,208,164,.13)'],
  'Mobile Engineering': ['#6ED4E8', 'rgba(110,212,232,.13)'],
  'Systems & CLI': ['#F5B74F', 'rgba(245,183,79,.13)'],
  'DSA - Arrays & Strings': ['#6ED4E8', 'rgba(110,212,232,.13)'],
  'DSA - Hashing & Maps': ['#5FD0A4', 'rgba(95,208,164,.13)'],
  'DSA - Stack & Queue': ['#F5B74F', 'rgba(245,183,79,.13)'],
  'DSA - Trees & Graphs': ['#7FB3FF', 'rgba(127,179,255,.13)'],
  'DSA - Heap & Sorting': ['#C49BFF', 'rgba(196,155,255,.13)']
}

const base = [
  [1, "Rate Limiter", "System Design", "Easy", "45 min", "Sliding Window / Queue", "Backend", "Build a rate limiter that guards an LLM API gateway. Real concurrency, two policies."],
  [2, "Comments & Replies", "Implementation", "Easy", "45 min", "Tree", "Web", "Extend live post system with comments and replies. Post -> Comment -> Reply, two levels only."],
  [3, "URL Shortener Service", "System Design", "Medium", "60 min", "Hashing", "Backend", "Design a URL shortener with collision handling, expiry and analytics."],
  [4, "Reservation Service Incident", "Debugging", "Medium", "60 min", "Concurrency", "Backend", "Debug double-booking under concurrency. Find race, fix with locking / idempotency."],
  [5, "File Deduplication", "Implementation", "Medium", "60 min", "Hashing", "Backend", "Deduplicate files by content hash, handle collisions and chunking."],
  [6, "Feature Flag", "System Design", "Medium", "60 min", "Hashing", "Web", "Deterministic flag + A/B assignment. Same user always gets same variant."],
  [7, "Image Transform Pipeline", "Implementation", "Medium", "45 min", "Queue", "Backend", "Queue-based image resize / transform with retries."],
  [8, "Loan Lifecycle & Balance", "Debugging", "Medium", "60 min", "State Machine", "Backend", "Fix balance drift across loan states. Audit transitions."],
  [9, "Return Risk Assessment", "AI Engineering", "Easy", "45 min", "Classification", "AI/ML", "Predict return risk from order signals. Simple classifier + explanation."],
  [10, "Comment Moderation", "Debugging", "Medium", "60 min", "Trie", "Web", "Block banned keywords fast with Trie, avoid false positives."],
  [11, "Retry-Safe Issue Service", "Implementation", "Hard", "75 min", "Idempotency", "Backend", "Make retries safe with idempotency keys."],
  [12, "Personalized Movie Reco", "AI Engineering", "Medium", "60 min", "Embeddings", "AI/ML", "Recommend movies from embeddings / similarity."],
  [13, "Payment Reconciliation", "Implementation", "Medium", "60 min", "Hashing", "Backend", "Match invoices to payments, find unmatched."],
  [14, "Scheduled Banking Ledger", "System Design", "Medium", "60 min", "Transactions", "Backend", "Ledger with scheduled transactions, no double-apply."],
  [15, "Inventory API", "Debugging", "Hard", "75 min", "Concurrency", "Backend", "Fix overselling under concurrent decrements."],
  [16, "Apparel Shopping Cart", "Implementation", "Medium", "60 min", "Hashing", "Web", "Cart with integer-cents totals, no float errors."],
  [17, "Currency Conversion", "Implementation", "Easy", "60 min", "Graph", "Web", "Convert via graph of rates, find best path."],
  [18, "Payment Validation", "Debugging", "Medium", "60 min", "Regex / DP", "Backend", "Validate cards, amounts, formats."],
  [19, "Transactions List", "Implementation", "Medium", "60 min", "Sorting", "Web", "Sort / filter / paginate transactions."],
  [20, "Shipping Cost", "Implementation", "Medium", "60 min", "Greedy", "Web", "Compute shipping by weight / zone / rules."],
  [21, "Sales Reporting", "System Design", "Medium", "60 min", "Aggregation", "Data", "Aggregate sales by day / region."],
  [22, "LRU Cache", "DSA - Hashing & Maps", "Medium", "60 min", "HashMap + DLL", "Backend", "Least Recently Used cache with O(1) get/put."],
  [23, "LFU Cache", "DSA - Hashing & Maps", "Hard", "75 min", "HashMap + Heap", "Backend", "Least Frequently Used cache."],
  [24, "Autocomplete System", "DSA - Trees & Graphs", "Medium", "60 min", "Trie", "Web", "Suggest completions as user types."],
  [25, "Spell Checker", "DSA - Trees & Graphs", "Medium", "60 min", "Trie + DP", "Web", "Suggest corrections with edit distance."],
  [26, "Live Leaderboard", "DSA - Heap & Sorting", "Medium", "60 min", "Heap", "Web", "Top scores live with heap."],
  [27, "Top K Frequent", "DSA - Heap & Sorting", "Medium", "60 min", "Heap + Hash", "Backend", "Top K frequent elements."],
  [28, "Sliding Window Maximum", "DSA - Arrays & Strings", "Hard", "60 min", "Deque", "Backend", "Max in every window of size k."],
  [29, "Valid Parentheses Checker", "DSA - Stack & Queue", "Easy", "45 min", "Stack", "Web", "Check balanced brackets."],
  [30, "Min Stack", "DSA - Stack & Queue", "Easy", "45 min", "Stack", "Backend", "Stack with O(1) getMin."],
  [31, "Browser History", "DSA - Stack & Queue", "Medium", "60 min", "DLL + Stack", "Web", "Back / forward navigation."],
  [32, "Undo / Redo Editor", "DSA - Stack & Queue", "Medium", "60 min", "Stack", "Web", "Undo / redo with two stacks."],
  [33, "Job Scheduler", "DSA - Heap & Sorting", "Medium", "60 min", "Heap + Queue", "Backend", "Schedule jobs by priority / deadline."],
  [34, "Token Bucket vs Leaky Bucket", "System Design", "Medium", "60 min", "Queue", "Backend", "Compare two rate limit shapes."],
  [35, "Bloom Filter", "DSA - Hashing & Maps", "Medium", "60 min", "Bitset + Hash", "Backend", "Probabilistic membership."],
  [36, "Consistent Hashing Ring", "System Design", "Hard", "75 min", "Hashing", "Backend", "Distribute keys with minimal movement."],
  [37, "Chat Message Ordering", "System Design", "Medium", "60 min", "Queue", "Backend", "Order messages across servers."],
  [38, "Notification Fanout", "System Design", "Medium", "60 min", "Graph", "Backend", "Fanout to followers efficiently."],
  [39, "Social Feed Ranking", "AI Engineering", "Medium", "60 min", "Heap", "AI/ML", "Rank feed by score."],
  [40, "Friend Suggestions", "DSA - Trees & Graphs", "Medium", "60 min", "BFS Graph", "Web", "Suggest friends via mutuals."],
  [41, "Shortest Path Delivery", "DSA - Trees & Graphs", "Hard", "75 min", "Dijkstra", "Backend", "Fastest delivery route."],
  [42, "Course Scheduler", "DSA - Trees & Graphs", "Medium", "60 min", "Topological Sort", "Backend", "Order courses with prerequisites."],
  [43, "Word Ladder", "DSA - Trees & Graphs", "Hard", "75 min", "BFS", "Backend", "Shortest word transformation."],
  [44, "Longest Substring Without Repeat", "DSA - Arrays & Strings", "Medium", "60 min", "Sliding Window", "Backend", "Longest substring with unique chars."],
  [45, "Two Sum Variants", "DSA - Arrays & Strings", "Easy", "45 min", "Hashing", "Backend", "Find pair summing to target."],
  [46, "Merge Intervals", "DSA - Arrays & Strings", "Medium", "60 min", "Sorting", "Backend", "Merge overlapping intervals."],
  [47, "Meeting Rooms", "DSA - Heap & Sorting", "Medium", "60 min", "Heap", "Backend", "Min rooms needed."],
  [48, "Kth Largest in Stream", "DSA - Heap & Sorting", "Medium", "60 min", "Heap", "Backend", "Kth largest in live stream."],
  [49, "Median Finder", "DSA - Heap & Sorting", "Hard", "75 min", "Two Heaps", "Backend", "Median of stream."],
  [50, "Text Editor with Search", "Implementation", "Medium", "60 min", "Trie", "Web", "Editor + fast search."],
  [51, "Spam Detector", "AI Engineering", "Medium", "60 min", "NLP", "AI/ML", "Classify spam with NLP signals."],
  [52, "Semantic Search", "AI Engineering", "Medium", "60 min", "Vector Search", "AI/ML", "Search by meaning, not keywords."],
  [53, "RAG Chatbot", "AI Engineering", "Hard", "75 min", "Retrieval + LLM", "AI/ML", "Answer from docs with retrieval."],
  [54, "Prompt Evaluator", "AI Engineering", "Medium", "60 min", "LLM Eval", "AI/ML", "Score prompts for quality / safety."],
  [55, "Anomaly Detection", "AI Engineering", "Medium", "60 min", "Statistics", "AI/ML", "Detect outliers in metrics."],
  [56, "Offline Sync Queue", "Mobile Engineering", "Medium", "60 min", "Queue + Versioning", "Mobile", "Persist offline mutations, flush FIFO safely, and resolve conflicts."],
  [57, "Live Rider Location Tracker", "Mobile Engineering", "Medium", "60 min", "Geohash", "Mobile", "Track moving riders in real time using spatial Geohash cells."],
  [58, "Feed Image Prefetcher", "Mobile Engineering", "Medium", "60 min", "LRU + Priority", "Mobile", "Byte-bounded LRU cache with prefetch cancellation on fast scroll."],
  [59, "Circuit Breaker", "DevOps & Cloud", "Medium", "45 min", "State Machine", "DevOps", "Prevent cascading failures with Closed/Open/Half-Open state transitions."],
  [60, "Webhook Delivery Engine", "DevOps & Cloud", "Hard", "75 min", "Heap + HMAC", "DevOps", "Sign webhook payloads, retry with jittered backoff, and route to DLQ."],
  [61, "Canary Traffic Router", "DevOps & Cloud", "Medium", "45 min", "Consistent Hash", "DevOps", "Sticky percentage rollouts with automatic error-rate rollback."],
  [62, "Distributed Lock & Lease", "DevOps & Cloud", "Hard", "75 min", "Fencing Tokens", "DevOps", "Stop split-brain writes with TTL leases and monotonic fencing tokens."],
  [63, "Virtualized 100k List", "Implementation", "Medium", "60 min", "Binary Search", "Web", "Render 100,000+ rows at 60fps using windowing and prefix sums."],
  [64, "Collaborative CRDT Set", "Implementation", "Hard", "75 min", "CRDT + Lamport", "Web", "Converge offline peer edits conflict-free using LWW-Element-Set."],
  [65, "Mini-Git Content Store", "Systems & CLI", "Hard", "75 min", "Merkle DAG", "Systems", "Content-addressable blobs, tree snapshots, commits and merge-base BFS."],
  [66, "Billing & Subscription Engine", "System Design", "Hard", "4 hrs", "State Machine + Ledger", "Backend", "Full SaaS billing core: plans, integer-cent proration, idempotent invoices & webhooks."],
  [67, "Real-Time Team Chat Core", "System Design", "Hard", "4 hrs", "PubSub + Ordering", "Web", "Full Slack-lite core: monotonic channel seq, threads, TTL presence & optimistic sync."],
  [68, "Kanban Issue Tracker", "Implementation", "Hard", "3.5 hrs", "Fractional Index + Stack", "Web", "Full Linear-lite board: O(1) drag-and-drop fractional indexing & Undo/Redo."],
  [69, "Local-First Knowledge Base", "Implementation", "Medium", "3.5 hrs", "Graph + Trie", "Web", "Full Obsidian-lite vault: [[wikilinks]], live backlinks graph & cycle-safe BFS."],
  [70, "Distributed Task Queue", "DevOps & Cloud", "Hard", "4 hrs", "Heap + DLQ", "DevOps", "Full job broker: delayed Min-Heap, visibility leases, reaper & Dead Letter Queue."],
  [71, "End-to-End RAG Studio", "AI Engineering", "Hard", "4 hrs", "Vector Index + Eval", "AI/ML", "Full RAG pipeline: overlapping chunker, TF-IDF cosine search, citations & eval."],
  [72, "JWT Refresh & RBAC Auth", "Implementation", "Medium", "60 min", "Hashing + Rotation", "Backend", "Rotating refresh token families with reuse theft detection and RBAC."],
  [73, "In-Memory SQL Query Engine", "Systems & CLI", "Hard", "75 min", "Parser + Hash Join", "Data", "Execute WHERE, O(N+M) Hash Join, GROUP BY aggregation & ORDER BY."],
  [74, "Live Cursors & Presence", "Implementation", "Medium", "60 min", "Throttling + LERP", "Web", "Throttled 15Hz cursor broadcast with smooth 60fps LERP interpolation."],
  [75, "Cron Parser & Job Runner", "Systems & CLI", "Medium", "60 min", "Bitmask + Heap", "Systems", "Parse cron expressions, compute next wall-clock tick & guard overlaps."]

]

const TOPICS_BY_ID = {
  1: ['Sliding Window', 'Queue'], 2: ['Tree'], 3: ['Hash', 'String'], 5: ['Hash', 'String'],
  6: ['Hash', 'String'], 7: ['Queue'], 10: ['Trie', 'String'], 11: ['Hash'],
  12: ['Hash', 'Array'], 13: ['Hash', 'String'], 14: ['Queue', 'Heap'], 15: ['Hash'],
  16: ['Hash', 'Array'], 17: ['Graph', 'Heap'], 18: ['String', 'DP'], 19: ['Array', 'Heap'],
  20: ['Array'], 21: ['Hash', 'Array'], 22: ['Hash', 'Tree'], 23: ['Hash', 'Heap'],
  24: ['Trie', 'Heap', 'String'], 25: ['Trie', 'DP', 'String'], 26: ['Heap', 'Hash'],
  27: ['Heap', 'Hash', 'Array'], 28: ['Sliding Window', 'Queue', 'Array'], 29: ['Stack', 'String'],
  30: ['Stack'], 31: ['Stack', 'Queue'], 32: ['Stack'], 33: ['Heap', 'Queue'],
  34: ['Queue', 'Hash'], 35: ['Hash', 'Array'], 36: ['Hash', 'Tree'], 37: ['Queue', 'Array'],
  38: ['Graph', 'Queue'], 39: ['Heap', 'Array'], 40: ['Graph', 'Queue'], 41: ['Graph', 'Heap'],
  42: ['Graph', 'Queue'], 43: ['Graph', 'String', 'Queue'], 44: ['Sliding Window', 'String', 'Hash'],
  45: ['Hash', 'Array', 'Two Pointers'], 46: ['Array'], 47: ['Heap', 'Array'], 48: ['Heap', 'Array'],
  49: ['Heap', 'Array'], 50: ['Trie', 'String'], 51: ['String', 'Hash'], 52: ['Array', 'Hash'],
  53: ['Array', 'String'], 54: ['String', 'Array'], 55: ['Sliding Window', 'Array'],
  56: ['Queue', 'Hash'], 57: ['Hash', 'Graph'], 58: ['Heap', 'Hash', 'Queue'],
  59: ['Queue', 'Sliding Window'], 60: ['Heap', 'Queue', 'Hash'], 61: ['Hash', 'Sliding Window'],
  62: ['Hash', 'Queue'], 63: ['Array', 'Sliding Window'], 64: ['Hash', 'Tree'], 65: ['Graph', 'Hash', 'Tree'],
  66: ['Hash', 'Queue'], 67: ['Queue', 'Hash', 'Tree'], 68: ['Stack', 'Array'],
  69: ['Graph', 'Trie', 'String'], 70: ['Heap', 'Queue', 'Hash'], 71: ['Array', 'Hash', 'String'],
  72: ['Hash'], 73: ['Hash', 'Array'], 74: ['Sliding Window', 'Hash'], 75: ['Array', 'Heap']
}

export const PROBLEMS = base.map(([id, title, category, difficulty, time, dsa, platform, description]) => {
  const g = GUIDES[id] || {}
  const [accent, soft] = PALETTE[category] || ['#7FB3FF', 'rgba(127,179,255,.13)']
  const steps = g.steps || []
  const stack = g.stack || []
  const icon = title.split(/\s+/).filter(w => /[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase()
  return {
    id, title, category, difficulty, time, dsa, platform, description,
    icon, accent, soft,
    summary: g.summary || description,
    scenario: g.scenario || '',
    scale: g.scale || null,
    tradeoffs: g.tradeoffs || [],
    breakIt: g.breakIt || [],
    followUps: g.followUps || [],
    background: g.summary || description,
    task: `Work through the build plan: ${steps.map(([t]) => t).join(' → ')}. Then test your implementation in the interactive Playground and verify each acceptance test.`,
    stack,
    architecture: g.architecture || [],
    dataModel: g.dataModel || '',
    steps,
    complexity: g.complexity || { time: 'Depends on implementation', space: 'Depends on implementation' },
    edgeCases: g.edgeCases || [],
    starter: g.starter || '',
    resources: g.resources || [],
    hints: g.hints || [],
    tests: g.tests || [],
    checklist: [...steps.map(([t]) => t), 'Handle documented edge cases', 'Verify in playground & acceptance tests'],
    playground: g.playground || 'generic',
    isFull: !!g.isFull,
    fileTree: g.fileTree || [],
    xp: g.xp || 120,
    topics: g.topics || TOPICS_BY_ID[id] || [],
    tags: [category, platform, dsa, ...(g.topics || TOPICS_BY_ID[id] || []), ...stack.slice(0, 3)]
  }
})