import part1 from './guides/part1.js'
import part2 from './guides/part2.js'
import part3 from './guides/part3.js'

export const CATEGORIES = ["All", "System Design", "Implementation", "Debugging", "AI Engineering", "DSA - Arrays & Strings", "DSA - Hashing & Maps", "DSA - Stack & Queue", "DSA - Trees & Graphs", "DSA - DP & Greedy", "DSA - Heap & Sorting", "AI/ML", "Backend", "Frontend"]
export const PLATFORMS = ["All Platforms", "Web", "Backend", "Mobile", "AI/ML", "Data"]
export const DSA_TOPICS = ["All DSA", "Array", "String", "Hash", "Stack", "Queue", "Heap", "Trie", "Tree", "Graph", "DP", "Sliding Window", "Two Pointers"]

const GUIDES = { ...part1, ...part2, ...part3 }

const PALETTE = {
  'System Design': ['#F5B74F', 'rgba(245,183,79,.13)'],
  'Implementation': ['#7FB3FF', 'rgba(127,179,255,.13)'],
  'Debugging': ['#F07C6E', 'rgba(240,124,110,.13)'],
  'AI Engineering': ['#C49BFF', 'rgba(196,155,255,.13)'],
  'AI/ML': ['#C49BFF', 'rgba(196,155,255,.13)'],
  'Backend': ['#7FB3FF', 'rgba(127,179,255,.13)'],
  'Frontend': ['#6ED4E8', 'rgba(110,212,232,.13)'],
  'Data': ['#F5B74F', 'rgba(245,183,79,.13)']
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
  [55, "Anomaly Detection", "AI Engineering", "Medium", "60 min", "Statistics", "AI/ML", "Detect outliers in metrics."]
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
  53: ['Array', 'String'], 54: ['String', 'Array'], 55: ['Sliding Window', 'Array']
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
    xp: g.xp || 120,
    topics: g.topics || TOPICS_BY_ID[id] || [],
    tags: [category, platform, dsa, ...(g.topics || TOPICS_BY_ID[id] || []), ...stack.slice(0, 3)]
  }
})

export const LEADERBOARD = [
  { name: 'Aarav P.', solved: 42, xp: 4820 },
  { name: 'Meera S.', solved: 38, xp: 4410 },
  { name: 'Kabir D.', solved: 34, xp: 3980 },
  { name: 'Ananya R.', solved: 31, xp: 3620 },
  { name: 'Rohan K.', solved: 28, xp: 3210 }
]
