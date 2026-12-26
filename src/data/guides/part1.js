// BuildLab project build guides — Part 1 (projects 1-20).
// Every field is tailored to the specific project's domain, failure modes, and data flow.

const guides = {
  1: {
    summary: "Build a rate limiter that sits in front of an LLM API gateway and enforces two independent policies: a per-API-key sliding window of requests per minute and a token bucket for bursty token consumption. This is the guardrail that keeps one tenant from exhausting shared GPU capacity or driving up inference bills. The hard part is making the check-and-update atomic under concurrent requests across multiple gateway instances.",
    stack: ["Node.js", "Express", "Redis", "Lua", "PostgreSQL", "Docker"],
    architecture: [
      ["API Gateway", "Authenticates the API key, resolves the tenant's plan limits, and forwards the request only after the limiter approves it"],
      ["Rate Limit Middleware", "Evaluates the sliding-window request count and token bucket for the key, returning 429 with Retry-After and X-RateLimit-* headers on rejection"],
      ["Redis Atomic Evaluator", "Runs a Lua script that trims expired window entries, checks the quota, and consumes a token in one round trip"],
      ["Usage Ledger", "Records accepted calls and prompt/completion tokens in PostgreSQL for billing and quota audits"],
    ],
    dataModel: "Redis key rl:win:{keyId} is a sorted set whose member is a unique request ID and whose score is the request timestamp in milliseconds; the Lua script uses ZREMRANGEBYSCORE, ZCARD and ZADD. Redis key rl:bucket:{keyId} is a hash with fields tokens and last_refill for token-bucket burst control. PostgreSQL table api_keys(key_id PK, tenant_id, tier, rpm_limit, tpm_limit, burst_tokens, revoked_at) and usage_events(id, key_id, model, prompt_tokens, completion_tokens, created_at).",
    steps: [
      ["Define policy limits", "Model per-key rpm_limit and tpm_limit in api_keys and decide which policy rejects first (requests-per-minute hard cap, then token budget). Include Retry-After derived from the oldest timestamp in the window."],
      ["Implement sliding window", "Store each accepted request in a Redis sorted set with the millisecond timestamp as score, trim entries older than now - 60000, and compare ZCARD against rpm_limit before inserting."],
      ["Add token bucket", "Refill tokens continuously as (now - last_refill) * refill_rate, cap at burst_tokens, and deduct the estimated token cost atomically so short bursts are allowed without exceeding the sustained rate."],
      ["Make checks atomic", "Move both policies into one Redis Lua script so trimming, counting, and consuming cannot interleave between two concurrent gateway processes; return allowed, remaining, and retry_after_ms in one reply."],
      ["Wire gateway middleware", "Attach the check before the LLM proxy call, set X-RateLimit-Limit / Remaining / Reset and RFC 6585 Retry-After on 429 responses, and avoid charging tokens for rejected calls."],
      ["Reconcile token usage", "After the upstream inference response, record actual prompt_tokens and completion_tokens in usage_events and deduct any token overage from the bucket so under-estimated prompts are accounted for."],
      ["Load test concurrency", "Run a burst of parallel requests with k6 against a single key and assert that accepted requests never exceed the configured limit, with Redis as the single source of truth."],
    ],
    complexity: {
      time: "O(log N) per decision, where N is the number of requests in the active 60-second window for that key, due to Redis ZREMRANGEBYSCORE and ZADD; the token-bucket check is O(1)",
      space: "O(N) per key in Redis for the sorted-set window plus O(1) for the bucket hash, with entries expiring automatically as the window slides",
    },
    edgeCases: [
      "Clock skew across gateway nodes: use Redis TIME inside the Lua script instead of local Date.now() so all instances share one clock.",
      "Retry storm after 429: return Retry-After equal to the oldest window entry's expiry and add small jitter to avoid synchronized thundering herds.",
      "Redis failure or timeout: choose a documented fail-closed policy for paid LLM endpoints (or a bounded local in-process fallback counter) rather than silently allowing unlimited spend.",
      "Long-running streaming completions: reserve an estimated token cost up front and reconcile with actual usage at stream end, clamping negative balances so aborted streams do not mint free tokens.",
    ],
    starter: `// Single atomic Lua script executed via EVAL on Redis\n\
const LUA = [\n\
  'local now = redis.call(\\"TIME\\")',\n\
  'local ms = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)',\n\
  'local win = KEYS[1]',\n\
  'redis.call(\\"ZREMRANGEBYSCORE\\", win, 0, ms - tonumber(ARGV[1]))',\n\
  'if redis.call(\\"ZCARD\\", win) >= tonumber(ARGV[2]) then',\n\
  '  local oldest = redis.call(\\"ZRANGE\\", win, 0, 0, \\"WITHSCORES\\")[2]',\n\
  '  return {0, math.ceil((tonumber(oldest) + tonumber(ARGV[1]) - ms) / 1000)}',\n\
  'end',\n\
  'redis.call(\\"ZADD\\", win, ms, ARGV[3])',\n\
  'redis.call(\\"PEXPIRE\\", win, tonumber(ARGV[1]) + 1000)',\n\
  'return {1, 0}',\n\
].join('\\n');\n\
\n\
export async function allowRequest(redis, keyId, limit, windowMs, requestId) {\n\
  const [ok, retryAfter] = await redis.eval(LUA, 1, 'rl:win:' + keyId, windowMs, limit, requestId);\n\
  return { allowed: ok === 1, retryAfter };\n\
}`,
    resources: [
      "Redis ZADD / ZREMRANGEBYSCORE and server-side Lua scripting for atomic rate limiting",
      "RFC 6585 (429 Too Many Requests) and Retry-After response semantics",
      "Token bucket vs sliding window trade-offs in distributed API gateways",
    ],
    hints: [
      "Nudge: A check followed by an increment in two separate Redis calls has a race. What primitive lets you perform both steps as one indivisible operation?",
      "Approach: Use a Redis sorted set scored by timestamp for the exact sliding window and a Lua script to trim expired entries, count, and insert. Add a second hash-based token bucket for burst allowance.",
      "Edge cases / pseudocode: TIME = redis.TIME(); ZREMRANGEBYSCORE(key, 0, TIME - window); if ZCARD >= limit return 429 with retry = oldestScore + window - TIME; else ZADD(key, TIME, uuid) and PEXPIRE(key, window + 1000). Compute refill from the shared Redis clock, never local time.",
    ],
    tests: [
      "With a limit of 5 req/min, sending 8 sequential requests returns exactly 5 successes and 3 responses with HTTP 429 and a positive Retry-After header.",
      "50 concurrent requests against a limit of 10 admit exactly 10 requests when executed through the atomic Lua script.",
      "Requests from two different API keys are limited independently; exhausting key A never throttles key B.",
      "After the 60-second window elapses (or with a shortened test window), the same key is allowed again and no stale sorted-set members remain.",
    ],
    playground: "rate-limiter",
    xp: 110,
  },

  2: {
    summary: "Extend a live post feed with threaded comments and replies constrained to exactly two levels: Post -> Comment -> Reply. This is the interaction model behind product feedback threads, issue trackers, and social feeds where deep nesting hurts readability. The core challenge is storing a flat, index-friendly table while assembling a stable tree and keeping optimistic UI updates consistent.",
    stack: ["React", "TypeScript", "Node.js", "PostgreSQL", "TanStack Query", "Tailwind CSS"],
    architecture: [
      ["Comment API", "Validates parent depth, enforces the two-level cap, and persists comments with an author and post foreign key"],
      ["PostgreSQL Comment Table", "Stores a self-referential parent_id plus a CHECK-constrained depth column and an index on (post_id, created_at, id)"],
      ["Tree Assembler", "Converts a flat page of rows into top-level comments with nested replies using an in-memory hash map"],
      ["Live Feed UI", "Renders optimistic comment inserts via TanStack Query and rolls back on server rejection"],
    ],
    dataModel: "Table comments(id BIGSERIAL PK, post_id BIGINT REFERENCES posts(id), parent_id BIGINT REFERENCES comments(id) NULL, depth SMALLINT NOT NULL CHECK (depth IN (0, 1)), author_id BIGINT, body TEXT NOT NULL, deleted_at TIMESTAMPTZ, created_at TIMESTAMPTZ). A comment has depth 0 and parent_id = post root sentinel or NULL; a reply has depth 1 and parent_id pointing to a depth-0 comment. Endpoints: GET /posts/:postId/comments?sort=top|new&cursor=..., POST /posts/:postId/comments {parentId, body}, DELETE /comments/:id.",
    steps: [
      ["Design two-level schema", "Create the self-referential comments table with parent_id and a depth CHECK constraint of 0 or 1, plus a partial unique index or trigger so a reply can never target another reply."],
      ["Implement create endpoint", "On POST, resolve the parent's depth in one query, reject parentId that points to a reply with 400, and insert with depth = parent ? 1 : 0 inside a transaction."],
      ["Build tree assembly", "Fetch a flat list of comments ordered deterministically, index every row by id in a Map, then attach depth-1 rows to their parent's replies array in O(n); keep orphaned replies attached to a tombstone when their parent is deleted."],
      ["Add cursor pagination", "Paginate top-level comments using a (created_at, id) keyset cursor and load all replies for that page in a second query so replies are never split across pages."],
      ["Wire optimistic UI", "Use TanStack Query mutate with an onMutate cache insert of a temporary negative-id comment, then replace it with the server row or roll back on error."],
      ["Handle soft deletion", "Set deleted_at and replace body with '[deleted]' while leaving child replies intact, and hide the delete action for non-authors."],
      ["Verify depth invariants", "Write integration tests that attempt a reply-to-a-reply, cross-post parent IDs, and duplicate optimistic submissions to confirm the API and database both reject invalid trees."],
    ],
    complexity: {
      time: "O(C) to build the comment tree for C returned rows using a hash map of id -> node, and O(1) amortized to insert a new comment once the parent's depth is checked",
      space: "O(C) for the id-to-node map and assembled tree, plus O(C) for the flat result set fetched from PostgreSQL",
    },
    edgeCases: [
      "A user tries to reply to a reply: the API must reject with 400 (or clamp by re-parenting to the root comment) and the CHECK constraint/trigger must enforce this at the database level.",
      "A top-level comment is deleted while replies exist: use a tombstone rather than cascading deletion so the conversation stays coherent.",
      "Double-clicking Submit creates two optimistic nodes: dedupe by a client-generated request UUID and reconcile against the server response before invalidating the query.",
      "Pagination boundary splits a comment from its replies: always page top-level rows only and fetch replies by parent_id IN (pageIds) in a single follow-up query.",
    ],
    starter: `export function buildCommentTree(rows) {\n\
  const byId = new Map(rows.map(r => [r.id, { ...r, replies: [] }]));\n\
  const roots = [];\n\
  for (const r of rows) {\n\
    const node = byId.get(r.id), parent = byId.get(r.parent_id);\n\
    if (r.depth === 0 || !parent) roots.push(node);\n\
    else parent.replies.push(node);\n\
  }\n\
  for (const root of roots) root.replies.sort((a, b) => a.created_at.localeCompare(b.created_at));\n\
  return roots;\n\
}\n\
export async function createComment(db, { postId, parentId, body, authorId }) {\n\
  if (parentId != null) {\n\
    const { rows } = await db.query('SELECT depth FROM comments WHERE id=$1 AND post_id=$2', [parentId, postId]);\n\
    if (rows[0]?.depth !== 0) throw new Error('Replies limited to one level');\n\
  }\n\
  return db.query('INSERT INTO comments (post_id,parent_id,depth,body,author_id) VALUES ($1,$2,$3,$4,$5) RETURNING *',\n\
    [postId, parentId, parentId ? 1 : 0, body, authorId]);\n\
}`,
    resources: [
      "PostgreSQL self-referential foreign keys and CHECK constraints for tree depth",
      "Keyset pagination with (created_at, id) composite cursors",
      "TanStack Query optimistic mutations and cache rollback",
    ],
    hints: [
      "Nudge: You do not need a nested-set or materialized-path structure for a fixed two-level tree. What does the depth column buy you?",
      "Approach: Store every comment in one flat table with parent_id and depth IN (0,1), then assemble the tree in O(n) with a Map keyed by comment id during response serialization.",
      "Edge cases / pseudocode: On POST, SELECT depth FROM comments WHERE id = parentId AND post_id = postId; reject unless depth === 0. On DELETE, set deleted_at rather than CASCADE, and page only depth-0 rows while loading replies by parent_id IN (...).",
    ],
    tests: [
      "Posting a top-level comment and then a reply to it renders the reply nested under the correct parent in the UI.",
      "Attempting to reply to a depth-1 reply returns HTTP 400 and inserts no row.",
      "Soft-deleting a parent comment displays '[deleted]' with its replies still visible and correctly ordered.",
      "Creating 30 comments across two pages shows every comment with its complete reply list and no duplicate or missing rows.",
    ],
    playground: "comments",
    xp: 90,
  },

  3: {
    summary: "Design a URL shortener that maps long URLs to compact Base62 slugs with collision handling, optional link expiry, and click analytics. Variants of this service power every campaign link, QR code, and share sheet, so redirects must be sub-millisecond while writes stay safe under concurrency. The core challenge is generating collision-free slugs at scale without losing link metadata or analytics fidelity.",
    stack: ["Node.js", "Fastify", "PostgreSQL", "Redis", "Base62 encoding", "Docker"],
    architecture: [
      ["Shortener API", "Validates the destination scheme, generates a candidate slug, and persists the link with an optional expires_at"],
      ["PostgreSQL Link Store", "Enforces slug uniqueness with a primary key and stores long_url, owner_id, expires_at, and click counters"],
      ["Redis Redirect Cache", "Caches active slug -> long_url mappings with a TTL bounded by the link expiry and negative-caches missing slugs"],
      ["Analytics Collector", "Buffers click events asynchronously with referrer, user agent, and timestamp for rollups"],
    ],
    dataModel: "Table links(id BIGSERIAL PK, slug VARCHAR(12) UNIQUE NOT NULL, long_url TEXT NOT NULL, owner_id BIGINT, expires_at TIMESTAMPTZ NULL, clicks_count BIGINT DEFAULT 0, created_at TIMESTAMPTZ). Table click_events(id BIGSERIAL PK, link_id BIGINT REFERENCES links(id), clicked_at TIMESTAMPTZ, referrer TEXT, country CHAR(2), user_agent TEXT). Redis keys url:{slug} -> {longUrl, expiresAt} and miss:{slug} -> 1 (short TTL). API: POST /links {longUrl, customAlias?, expiresAt?}, GET /:slug, GET /links/:slug/stats.",
    steps: [
      ["Validate target URLs", "Allow only http and https schemes with a valid host, reject javascript:, data:, and internal/private addresses to prevent open-redirect and SSRF abuse."],
      ["Generate slugs", "Bijectively Base62-encode a monotonically increasing PostgreSQL sequence ID (or hash long_url + salt and truncate) to produce compact, URL-safe slugs."],
      ["Handle collisions safely", "Rely on the UNIQUE constraint on slug: on SQLSTATE 23505, retry with a different candidate (hash salt or next ID sequence) up to a bounded number of attempts; support optional custom aliases with the same check."],
      ["Implement redirect path", "Serve GET /:slug from Redis first, falling back to PostgreSQL on a miss; return 302 Found for standard links (so analytics and link edits work), 410 Gone for expired links, and 404 for unknown slugs."],
      ["Cache with expiry awareness", "Set the Redis TTL to min(default_ttl, expires_at - now) so an expired link cannot be served from a stale cache entry, and invalidate the cache when a link is deleted or updated."],
      ["Record analytics asynchronously", "Increment clicks_count and enqueue a click_events row (or batch insert) with referrer and timestamp; never let analytics write latency block the redirect response."],
      ["Test concurrent creation", "Fire parallel POST requests for both identical URLs and custom alias collisions, confirming every returned slug is unique and every link resolves to its own destination."],
    ],
    complexity: {
      time: "O(1) average for slug generation, insert, and redirect lookup (indexed unique slug in Postgres or Redis GET); analytics rollup over E events for a link is O(E)",
      space: "O(L) for L stored links plus O(E) for click events, and O(H) for the hot set of H cached slugs in Redis",
    },
    edgeCases: [
      "Two clients request the same custom alias simultaneously: the database UNIQUE index must reject one with 409 Conflict rather than silently overwriting the existing link.",
      "A link expires while still cached in Redis: bound the cache TTL by expires_at and also check expires_at on redirect before issuing the 302.",
      "Hash-derived slug collides with an existing different URL: verify the mapped long_url on collision and probe with a new salt or sequence value instead of overwriting.",
      "High-traffic 'hot' slug misses the cache at once: use single-flight loading or a short negative-cache lock so a burst of redirects does not hammer PostgreSQL.",
    ],
    starter: `const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';\n\
export function toBase62(n) {\n\
  let out = '';\n\
  do { out = ALPHABET[n % 62] + out; n = Math.floor(n / 62); } while (n > 0);\n\
  return out;\n\
}\n\
export async function createShortLink(db, longUrl, expiresAt = null) {\n\
  for (let attempt = 0; attempt < 5; attempt++) {\n\
    const { rows } = await db.query("SELECT nextval('link_id_seq') AS id");\n\
    const id = Number(rows[0].id), slug = toBase62(id + attempt * 1000003);\n\
    try {\n\
      await db.query('INSERT INTO links (id,slug,long_url,expires_at) VALUES ($1,$2,$3,$4)',\n\
        [id, slug, longUrl, expiresAt]);\n\
      return slug;\n\
    } catch (err) { if (err.code !== '23505') throw err; }\n\
  }\n\
  throw new Error('Could not allocate a unique slug');\n\
}`,
    resources: [
      "Bijective Base62 encoding and hash truncation collision probability",
      "PostgreSQL unique constraint violation handling (SQLSTATE 23505) and sequences",
      "HTTP redirect status codes 302 vs 301 vs 410 Gone and Cache-Control for short links",
    ],
    hints: [
      "Nudge: A 7-character Base62 slug has 62^7 possibilities, but generating random slugs still needs a uniqueness check. Which database guarantee makes retries safe?",
      "Approach: Base62-encode a monotonically increasing ID for collision-free generation (or hash + probe), enforce UNIQUE(slug) in Postgres, and cache slug -> long_url in Redis with TTL bounded by expires_at.",
      "Edge cases / pseudocode: On POST, validate URL scheme in {http, https}; INSERT slug; on 23505 retry with next candidate. On GET /:slug, check Redis then DB; if expires_at <= now return 410, else 302 with Location and enqueue a click event.",
    ],
    tests: [
      "Creating 1000 links produces 1000 distinct slugs and every GET /:slug redirects to the exact original URL.",
      "Creating two links with the same custom alias returns 201 for the first and 409 for the second without modifying the first.",
      "A link with expires_at in the past returns 410 Gone even if its slug was previously cached in Redis.",
      "The click analytics endpoint reports the number, referrers, and timestamps of redirects for a given slug, and non-http schemes are rejected with 400.",
    ],
    playground: "url",
    xp: 140,
  },

  4: {
    summary: "Investigate and fix a reservation service that double-books the last slot when two users check out at the same instant. In ticketing, salons, and meeting-room booking, an oversold slot means refunds and broken trust. The bug is a classic read-then-write race: two transactions both read remaining capacity before either commits, then both insert a reservation. You will reproduce it under concurrency and eliminate it with database locking plus request idempotency.",
    stack: ["Node.js", "PostgreSQL", "Redis", "Jest", "k6", "Docker"],
    architecture: [
      ["Reservation API", "Accepts POST /reservations with an Idempotency-Key header and validates the requested slot and user"],
      ["Slot Locking Layer", "Begins a transaction and acquires a row lock on the target slot before checking remaining capacity"],
      ["PostgreSQL Reservation Store", "Enforces capacity with a guarded UPDATE or SELECT ... FOR UPDATE and stores reservations with a unique idempotency key"],
      ["Load Harness", "Fires simultaneous bookings for the final seat with k6 and checks that the database count never exceeds capacity"],
    ],
    dataModel: "Table slots(id PK, resource_id, starts_at, ends_at, capacity INT CHECK (capacity >= 0), booked_count INT DEFAULT 0 CHECK (booked_count <= capacity)). Table reservations(id BIGSERIAL PK, slot_id REFERENCES slots(id), user_id, idempotency_key TEXT UNIQUE NOT NULL, status TEXT, created_at TIMESTAMPTZ). Table reservation_audit(id, reservation_id, action, actor, created_at). API: POST /reservations {slotId, userId} with Idempotency-Key, GET /slots/:id/availability.",
    steps: [
      ["Reproduce the race", "Write a failing concurrency test that launches N parallel POST /reservations against a slot with capacity 1 and assert that exactly one succeeds; observe both requests reading booked_count = 0 before either writes."],
      ["Locate the read-then-write gap", "Inspect the handler for SELECT availability followed by a separate UPDATE/INSERT outside a single transaction with no lock; this gap is where the second transaction sneaks in."],
      ["Lock the slot row", "Wrap availability check, booked_count increment, and reservation insert in one transaction that begins with SELECT ... FROM slots WHERE id = $1 FOR UPDATE so concurrent requests serialize on that row."],
      ["Add a capacity guard", "Change the increment to UPDATE slots SET booked_count = booked_count + 1 WHERE id = $1 AND booked_count < capacity and verify rowCount = 1, keeping the CHECK constraint as a backstop."],
      ["Make retries idempotent", "Check or insert the Idempotency-Key inside the same transaction; if a request with the same key already exists, return the stored reservation instead of incrementing capacity again."],
      ["Handle cancellation cleanly", "Implement DELETE /reservations/:id as a transaction that marks the reservation cancelled and decrements booked_count exactly once, guarded by a status transition check."],
      ["Re-run concurrency suite", "Replay the k6 burst plus retry tests, asserting that no slot exceeds capacity, no user gets duplicate reservations, and cancelled capacity becomes bookable again."],
    ],
    complexity: {
      time: "O(log S) per booking for the primary-key row lock and guarded update on S slots, plus O(1) idempotency lookup on the unique key index",
      space: "O(R) for R stored reservations and audit rows, with O(1) extra workspace per transaction beyond the lock",
    },
    edgeCases: [
      "Two requests hit the last seat at the same millisecond: the FOR UPDATE row lock forces the second to wait and re-read the committed booked_count, so it receives 409 Conflict.",
      "A client retries after a network timeout using the same Idempotency-Key: return the original 201 payload rather than creating a second reservation or double-incrementing booked_count.",
      "Same key reused with a different slotId or userId: compare a hash of the request body and reject with 422 Idempotency conflict before touching capacity.",
      "Cancellation races with another booking: both serialize on the same slot row, so the freed unit is visible only after the cancelling transaction commits.",
    ],
    starter: `-- Buggy pattern: two separate statements let concurrent requests both pass the check\n\
-- SELECT capacity, booked_count FROM slots WHERE id = $1;\n\
-- INSERT INTO reservations (...) VALUES (...);\n\
\n\
-- Fixed atomic transaction in application code\n\
BEGIN;\n\
SELECT id, capacity, booked_count FROM slots WHERE id = $1 FOR UPDATE;\n\
-- if booked_count >= capacity -> ROLLBACK and return 409\n\
INSERT INTO reservations (slot_id, user_id, idempotency_key, status)\n\
  VALUES ($1, $2, $3, 'confirmed')\n\
  ON CONFLICT (idempotency_key) DO NOTHING\n\
  RETURNING id;\n\
UPDATE slots SET booked_count = booked_count + 1\n\
  WHERE id = $1 AND booked_count < capacity;\n\
COMMIT;`,
    resources: [
      "PostgreSQL SELECT ... FOR UPDATE row-level locking and transaction isolation levels",
      "Idempotency-Key design with unique constraints and request fingerprinting",
      "k6 or Jest concurrent load testing to reproduce lost-update races",
    ],
    hints: [
      "Nudge: The bug is not in the arithmetic — it is the time gap between checking availability and writing the reservation. What database primitive prevents two transactions from crossing that gap together?",
      "Approach: Open one transaction, lock the slot row with SELECT ... FOR UPDATE (or do a single guarded UPDATE ... WHERE booked_count < capacity), then insert the reservation with a unique idempotency key before committing.",
      "Edge cases / pseudocode: BEGIN; SELECT * FROM slots WHERE id=$1 FOR UPDATE; if booked_count >= capacity ROLLBACK + 409; INSERT reservations ... ON CONFLICT (idempotency_key) DO NOTHING RETURNING id; if no row returned, SELECT the existing reservation instead; UPDATE slots SET booked_count = booked_count + 1; COMMIT.",
    ],
    tests: [
      "Firing 20 simultaneous bookings for a slot with capacity 1 results in exactly 1 confirmed reservation and 19 conflict responses.",
      "Re-sending the identical request with the same Idempotency-Key 5 times returns the same reservation ID and does not increase booked_count.",
      "Reusing an Idempotency-Key with a different slot or user payload returns a 422 conflict error without mutating any slot.",
      "Cancelling the confirmed reservation lowers booked_count to 0 and a subsequent booking for that slot succeeds.",
    ],
    playground: "reservation",
    xp: 150,
  },

  5: {
    summary: "Build a content-addressed file deduplication service that stores each unique blob once and reuses it across uploads. Backup systems, container registries, and sync engines rely on this to cut storage costs dramatically. The challenge is combining cryptographic content hashing with chunk-level deduplication so small edits do not force re-uploading an entire multi-gigabyte file, while still defending against hash collisions and reference-count races.",
    stack: ["Node.js", "crypto (SHA-256)", "PostgreSQL", "S3-compatible Object Storage", "Content-Defined Chunking", "Worker Threads"],
    architecture: [
      ["Upload API", "Streams incoming bytes through a chunker instead of buffering whole files in memory"],
      ["Chunking & Hashing Worker", "Splits the stream into content-defined chunks and computes SHA-256 per chunk plus a root hash over the ordered chunk digests"],
      ["Chunk Store", "Checks PostgreSQL for existing chunk hashes and writes only missing blobs to object storage, incrementing ref_count atomically"],
      ["Manifest Service", "Persists the file's ordered list of chunk hashes so downloads can reassemble blobs in order"],
    ],
    dataModel: "Table files(id UUID PK, name TEXT, mime TEXT, total_size BIGINT, root_hash CHAR(64) UNIQUE, created_at). Table chunks(hash CHAR(64) PK, size INT, storage_key TEXT, ref_count INT DEFAULT 0 CHECK (ref_count >= 0)). Table file_chunks(file_id UUID REFERENCES files(id), chunk_hash CHAR(64) REFERENCES chunks(hash), ordinal INT, PRIMARY KEY(file_id, ordinal)). API: POST /files (multipart stream), GET /files/:id (ordered chunk stream), DELETE /files/:id (decrement ref_count).",
    steps: [
      ["Implement fixed or content-defined chunking", "Split the upload stream into variable-size chunks using a rolling hash (Rabin fingerprinting) anchored on a target average chunk size so inserting bytes at the front does not shift every later boundary."],
      ["Compute content hashes", "Calculate SHA-256 for each chunk and a root hash over the concatenation of the ordered chunk digests to identify the whole file uniquely."],
      ["Persist chunks idempotently", "For each chunk hash, INSERT INTO chunks ... ON CONFLICT (hash) DO UPDATE SET ref_count = chunks.ref_count + 1 RETURNING storage_key; upload the blob to object storage only when the row was newly inserted."],
      ["Verify collisions before reuse", "When reusing an existing chunk hash, compare the stored size and a sampled or full byte digest against the incoming chunk; on mismatch, quarantine and fall back to a second hash (SHA-512) or a salted storage key."],
      ["Write the file manifest", "Insert the files row and the ordered file_chunks rows in one transaction; if a chunk upload fails midway, roll back ref_count increments and delete orphaned blobs."],
      ["Implement download and deletion", "Stream file_chunks in ordinal order from object storage, and on DELETE decrement each chunk's ref_count and garbage-collect rows (and objects) whose count reaches zero."],
      ["Benchmark dedupe ratio", "Upload the same file twice and a slightly edited copy, asserting the second upload stores zero new chunks and the edited copy reuses all unchanged middle chunks."],
    ],
    complexity: {
      time: "O(F) where F is the file size in bytes for chunking and SHA-256 hashing, plus O(C) database lookups for C chunks; download is O(F) to stream the manifest",
      space: "O(B) streaming buffer for maximum chunk size B (independent of total file size), plus O(C) unique chunks × chunk size in storage",
    },
    edgeCases: [
      "Two distinct chunks produce the same SHA-256 digest: verify exact bytes (and size) against the stored blob before declaring a hit, and namespace storage keys by hash algorithm to avoid silent corruption.",
      "Two clients upload the same new chunk concurrently: use ON CONFLICT DO UPDATE for the ref_count increment and only write the object when the INSERT won the race; write to a temp key then rename to avoid partial reads.",
      "Empty files (0 bytes): define a deterministic root hash of SHA-256('') with an empty file_chunks list, and ensure GET streams an empty body without errors.",
      "Small edit near the start of a file: fixed-size chunking shifts every boundary and destroys dedupe; content-defined chunking keeps most later chunk hashes stable.",
    ],
    starter: `import { createHash } from 'node:crypto';\n\
export function sha256(buf) { return createHash('sha256').update(buf).digest('hex'); }\n\
export async function dedupeFile(db, objectStore, stream, metadata, chunkSize = 64 * 1024) {\n\
  const chunkRefs = [];\n\
  let ordinal = 0;\n\
  for await (const chunk of streamChunks(stream, chunkSize)) {\n\
    const hash = sha256(chunk);\n\
    const { rows } = await db.query(\n\
      'INSERT INTO chunks (hash, size, storage_key, ref_count) VALUES ($1,$2,$3,1) ' +\n\
      'ON CONFLICT (hash) DO UPDATE SET ref_count = chunks.ref_count + 1 RETURNING storage_key, (xmax = 0) AS inserted',\n\
      [hash, chunk.length, 'chunks/' + hash]);\n\
    if (rows[0].inserted) await objectStore.put('chunks/' + hash, chunk);\n\
    chunkRefs.push({ hash, ordinal: ordinal++ });\n\
  }\n\
  const rootHash = sha256(Buffer.from(chunkRefs.map(c => c.hash).join(''), 'utf8'));\n\
  await db.saveFileAndManifest(metadata, rootHash, chunkRefs);\n\
  return { rootHash, chunks: chunkRefs.length };\n\
}`,
    resources: [
      "SHA-256 collision resistance and why byte-level verification is still required",
      "Content-defined chunking (Rabin rolling hash / FastCDC) for delta-efficient deduplication",
      "Reference counting and garbage collection in content-addressed storage systems",
    ],
    hints: [
      "Nudge: If you upload the exact same bytes twice, what value is identical both times and can serve as a storage key? Now think about what happens when only the first 10 bytes change.",
      "Approach: Hash chunks with SHA-256 and store each unique chunk once in an object store keyed by its digest; keep a PostgreSQL manifest of (file_id, ordinal, chunk_hash) and a ref_count per chunk. Use content-defined chunk boundaries to survive small edits.",
      "Edge cases / pseudocode: for each chunk -> hash; INSERT ... ON CONFLICT (hash) DO UPDATE SET ref_count = ref_count + 1 RETURNING (xmax = 0) AS inserted; upload object only if inserted; on DELETE decrement ref_count and remove objects at zero; always verify stored bytes on a hash hit.",
    ],
    tests: [
      "Uploading two byte-identical files with different names creates two file rows but zero duplicate chunk objects and ref_count = 2 per chunk.",
      "Deleting one of the duplicate files leaves the chunks intact with ref_count = 1 and downloads of the remaining file still succeed.",
      "Deleting the last file referencing a chunk removes its object and chunk row during garbage collection.",
      "Uploading a file with a small insertion near the beginning reuses the majority of unchanged content-defined chunks rather than storing the whole file again.",
    ],
    playground: "hashing",
    xp: 130,
  },

  6: {
    summary: "Implement a deterministic feature flag and A/B assignment engine where the same user always receives the same variant for a given flag. Product teams need sticky experiments to trust conversion metrics and safe percentage rollouts to ship features gradually. The core challenge is bucketing users consistently across every client and server language while allowing ramp-ups without reshuffling existing assignments.",
    stack: ["React", "TypeScript", "Node.js", "Redis", "MurmurHash3", "PostgreSQL"],
    architecture: [
      ["Flag Admin API", "Manages flag definitions, rollout percentages, variant weights, and per-subject overrides in PostgreSQL"],
      ["Ruleset Cache", "Publishes the active flag configuration to Redis and local SDK memory with a version/etag for fast local evaluation"],
      ["Evaluation SDK", "Hashes flagKey + salt + subjectId into a 0-99 bucket and maps it to a variant deterministically with zero network calls per flag"],
      ["Exposure Logger", "Records which subject saw which variant and rule version so analysts can compute experiment metrics and SRM"],
    ],
    dataModel: "Table flags(key TEXT PK, description TEXT, enabled BOOLEAN, salt TEXT, rollout_pct INT CHECK (0..100), variants JSONB e.g. [{'name':'control','weight':50},{'name':'treatment','weight':50}]). Table flag_overrides(flag_key TEXT, subject_id TEXT, variant TEXT, scope TEXT, PRIMARY KEY(flag_key, subject_id, scope)). Table flag_exposures(flag_key, subject_id, variant, rule_version, evaluated_at). SDK endpoint GET /flags?subjectId=...&attributes=... returns evaluated map; POST /flags/:key/exposure logs one exposure.",
    steps: [
      ["Define flag and variant schema", "Model enabled, a per-flag immutable salt, rollout_pct, and weighted variants in PostgreSQL, and add a table for explicit subject/tenant overrides that take precedence over bucketing."],
      ["Implement stable hashing", "Compute bucket = murmur3_32(flagKey + ':' + salt + ':' + subjectId) % 100 (or SHA-256 truncated to a 32-bit int) so evaluation is identical across server and browser SDKs."],
      ["Map bucket to variant", "First check overrides, then check disabled/rollout_pct (bucket < rollout_pct means eligible), then split eligible buckets across cumulative variant weights so a 50/50 split assigns 0-49 and 50-99."],
      ["Cache the ruleset locally", "Load the published ruleset from Redis into process memory at boot and on version change; expose evaluate(flagKey, subjectId) with no per-request DB or Redis round trip."],
      ["Build the React provider", "Wrap the app in a FlagProvider that fetches evaluations for the logged-in subjectId, memoizes the variant map, and logs an exposure once per flag per session."],
      ["Support safe rollout ramps", "Increase rollout_pct monotonically while keeping the flag's salt fixed so users already in the rollout stay in the same variant as new users are added."],
      ["Test determinism and split", "Evaluate 10,000 synthetic subject IDs twice and in two runtimes, asserting 100% identical assignments and an approximately 50/50 variant distribution within statistical tolerance."],
    ],
    complexity: {
      time: "O(1) per flag evaluation (one 32-bit hash and a short weighted-variant scan), and O(F) to fetch rules for F flags once per session",
      space: "O(F + O) in memory for F flag definitions and O overrides, with O(1) working space per evaluation",
    },
    edgeCases: [
      "Changing the salt or hash function mid-experiment re-randomizes every subject and corrupts results: keep salt immutable per flag and version the evaluator instead.",
      "Switching bucket key from user ID to session ID makes a user flip variants between sessions: standardize on a stable subjectId and pass it explicitly everywhere.",
      "Different integer/hash semantics between JavaScript and Python SDKs cause server/client disagreement: specify an exact byte encoding (UTF-8), a single hash algorithm, and unsigned 32-bit arithmetic, then cross-test vectors.",
      "A new user has no stored assignment: deterministic hashing means no database write is needed to be sticky, but exposures should still be logged for analysis.",
    ],
    starter: `// Deterministic 32-bit hash (same algorithm in every SDK)\n\
export function hash32(str) {\n\
  let h = 0x811c9dc5;\n\
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }\n\
  return h >>> 0;\n\
}\n\
export function evaluateFlag(flag, subjectId, overrides = {}) {\n\
  const key = flag.key + ':' + subjectId;\n\
  if (overrides[key]) return overrides[key];\n\
  if (!flag.enabled) return 'off';\n\
  const bucket = hash32(flag.key + ':' + flag.salt + ':' + subjectId) % 100;\n\
  if (bucket >= flag.rollout_pct) return 'off';\n\
  let cum = 0;\n\
  for (const v of flag.variants) { cum += v.weight; if (bucket < cum) return v.name; }\n\
  return flag.variants[flag.variants.length - 1].name;\n\
}`,
    resources: [
      "Deterministic consistent bucketing with MurmurHash3 / SHA-256 and unsigned 32-bit arithmetic",
      "Monotonic percentage rollout ramps and immutable flag salts",
      "Sample Ratio Mismatch (SRM) detection in A/B experiments",
    ],
    hints: [
      "Nudge: You want a function f(flagKey, userId) -> [0, 99] that returns the same number on every machine without storing per-user assignments. Which tool gives you that?",
      "Approach: Hash flagKey + immutable salt + subjectId, take modulo 100 for the rollout gate, then map the same bucket onto cumulative variant weights. Put explicit overrides ahead of the hash in the evaluation order.",
      "Edge cases / pseudocode: if (override) return override; if (!enabled) return 'off'; bucket = hash(key + ':' + salt + ':' + userId) % 100; if (bucket >= rolloutPct) return 'off'; walk variants accumulating weights until bucket < cumulative. Never change salt during a ramp.",
    ],
    tests: [
      "Evaluating a flag 100 times for the same subjectId returns the identical variant every time, including across separate server restarts.",
      "With rollout_pct = 100 and a 50/50 variant split, 10,000 distinct subject IDs produce roughly 5,000 in each variant (within a few percent).",
      "Raising rollout_pct from 20 to 50 keeps every previously assigned user in their original variant while adding new users.",
      "An explicit override for a subject wins over both the rollout percentage and variant weights, and disabled flags return 'off' for everyone.",
    ],
    playground: "feature-flag",
    xp: 130,
  },

  7: {
    summary: "Build a queue-based image transform pipeline that resizes, crops, and re-encodes uploaded images into derived variants on demand. Media-heavy apps need this to keep uploads fast and to produce thumbnails reliably even when Sharp or the object store hiccups. The core challenge is making workers idempotent and retry-safe so transient failures self-heal while permanently bad inputs land in a dead-letter queue.",
    stack: ["Node.js", "BullMQ", "Redis", "Sharp", "S3-compatible Object Storage", "Docker"],
    architecture: [
      ["Upload API", "Stores the original object, computes a spec hash for each requested derivative, and enqueues idempotent transform jobs"],
      ["BullMQ Job Queue", "Holds waiting, delayed (retry backoff), completed, and dead-letter job lists keyed by derivative spec"],
      ["Transform Worker", "Downloads the original, applies Sharp operations, and writes the derivative with a deterministic key using a temp-then-rename pattern"],
      ["Derivative Status Store", "Tracks per-asset, per-spec status and error details so the API can return 202 Pending or the finished URL"],
    ],
    dataModel: "PostgreSQL table assets(id UUID PK, owner_id, original_key TEXT, width INT, height INT, mime TEXT, created_at) and derivatives(id UUID PK, asset_id REFERENCES assets(id), spec_hash CHAR(64), ops JSONB, output_key TEXT, status IN ('queued','processing','ready','failed'), attempts INT, last_error TEXT, UNIQUE(asset_id, spec_hash)). BullMQ job data: {assetId, sourceKey, targetKey, ops, specHash, idempotencyKey}. API: POST /assets/:id/transform {ops}, GET /assets/:id/derivatives/:specHash.",
    steps: [
      ["Normalize transform specs", "Canonicalize the operation list (resize width/height/fit, crop, format, quality) into sorted JSON and SHA-256 it into spec_hash so identical requests share one derivative row and job ID."],
      ["Enqueue idempotent jobs", "Insert the derivatives row with ON CONFLICT DO NOTHING and add a BullMQ job whose jobId equals assetId + ':' + spec_hash, preventing duplicate enqueues on repeated API calls."],
      ["Implement the Sharp worker", "Stream the source object into Sharp, apply the ordered operations (with withoutEnlargement for upscaling guards), and write the output to a temporary key before renaming to targetKey."],
      ["Configure retries and backoff", "Set BullMQ attempts (e.g. 5) with exponential backoff for transient errors; catch permanent decode/validation errors and move them straight to the dead-letter queue with the failure reason."],
      ["Update derivative state", "Mark status = ready with dimensions and byte size on success, or status = failed with last_error when attempts are exhausted, and emit a webhook or SSE event to notify the caller."],
      ["Add memoized delivery", "Serve GET /assets/:id/derivatives/:specHash from object storage with immutable Cache-Control headers, and return 202 with a retry hint while status is queued or processing."],
      ["Test poison and retry paths", "Submit a corrupt JPEG (must reach the DLQ without crashing workers) and simulate a transient object-store timeout (must succeed on a later retry with exactly one final object)."],
    ],
    complexity: {
      time: "O(P) per transform where P is the source pixel count, since decoding and resizing are linear in pixels; enqueue/dequeue is O(1) via Redis",
      space: "O(P) for the decoded input and output bitmaps per worker plus O(J) for J queued jobs in Redis",
    },
    edgeCases: [
      "A corrupt or unsupported image fails decoding every time: classify non-retryable Sharp errors and route to the dead-letter queue immediately instead of burning all retry attempts.",
      "Two identical transform requests arrive at once: deterministic jobId and UNIQUE(asset_id, spec_hash) collapse them into one worker execution and one stored derivative.",
      "Worker crashes after uploading the output but before updating the status row: on restart, the job re-runs deterministically and overwrites the same targetKey, so the final state converges.",
      "A partially written object is read by the CDN: write to targetKey + '.tmp:' + jobId and atomically rename to targetKey only after Sharp finishes successfully.",
    ],
    starter: `import sharp from 'sharp';\n\
import { createHash } from 'node:crypto';\n\
export function specHash(ops) { return createHash('sha256').update(JSON.stringify(ops)).digest('hex'); }\n\
export async function processImageJob(job, store, db) {\n\
  const { assetId, sourceKey, targetKey, ops, idempotencyKey } = job.data;\n\
  const input = await store.get(sourceKey);\n  if (!input) throw new Error('Missing source object');\n  let pipeline = sharp(input, { failOn: 'error' }).rotate();\n  for (const op of ops) {\n\
    if (op.op === 'resize') pipeline = pipeline.resize(op.width, op.height,\n\
      { fit: op.fit || 'cover', withoutEnlargement: true });\n\
    if (op.op === 'format') pipeline = pipeline.toFormat(op.format, { quality: op.quality });\n\
  }\n  const output = await pipeline.toBuffer();\n  await store.put(targetKey + '.tmp:' + idempotencyKey, output);\n  await store.rename(targetKey + '.tmp:' + idempotencyKey, targetKey);\n  await db.markDerivativeReady(assetId, specHash(ops), output.length);\n}`,
    resources: [
      "BullMQ repeatable/delayed jobs, exponential backoff and dead-letter queues",
      "Sharp / libvips resize fit modes, EXIF auto-rotation, and failOn error levels",
      "Idempotent consumers with deterministic job IDs and atomic object-store writes",
    ],
    hints: [
      "Nudge: Repeated clicks on 'generate thumbnail' should not generate two jobs. What can you hash to give a job a stable, deterministic ID?",
      "Approach: Canonicalize and hash the transform ops to build a spec_hash, use it as the BullMQ jobId and as part of the derivative's unique key, then have the worker write via temp key + rename and update status only after success.",
      "Edge cases / pseudocode: try { out = await sharp(input).rotate().resize(...).toBuffer(); await put(tmpKey, out); await rename(tmpKey, targetKey); markReady(); } catch (e) { if (isDecodeError(e)) moveToDLQ(); else throw e for BullMQ backoff retry; }.",
    ],
    tests: [
      "Requesting the same 200x200 WebP thumbnail twice enqueues one job and produces one derivative object.",
      "A job that fails twice due to a simulated storage timeout succeeds on retry and leaves no temporary keys behind.",
      "Uploading a truncated/corrupt JPEG routes the job to the dead-letter queue with a recorded error and does not crash the worker.",
      "A 4000x3000 portrait image resized to 200x200 with fit: 'cover' yields exactly 200x200 dimensions and respects EXIF orientation.",
    ],
    playground: "queue",
    xp: 125,
  },

  8: {
    summary: "Debug a loan servicing system where the reported outstanding balance drifts from the true ledger across loan lifecycle states. Loans move through DRAFT, APPROVED, DISBURSED, ACTIVE, PAID, DEFAULTED, and WRITTEN_OFF, and each transition or repayment posts money. The core challenge is making balances derivable from immutable ledger entries and guarding transitions so duplicate webhooks, concurrent payments, and rounding never corrupt state.",
    stack: ["Node.js", "TypeScript", "PostgreSQL", "Decimal.js", "Jest", "Docker"],
    architecture: [
      ["Loan API", "Receives disbursement, repayment, and status-change commands with actor identity and external event IDs"],
      ["State Machine Guard", "Validates allowed from -> to transitions and rejects illegal jumps such as DRAFT -> PAID"],
      ["Append-Only Ledger", "Records every principal, interest, fee, and payment posting with a unique event_id and running balance check"],
      ["Audit & Reconciliation Job", "Replays ledger entries sorted by created_at/id and compares the computed balance against the loans snapshot"],
    ],
    dataModel: "Table loans(id PK, borrower_id, principal_cents BIGINT, apr_bps INT, status TEXT, disbursed_at, closed_at, version INT). Table loan_transitions(id, loan_id, from_status, to_status, reason, actor_id, created_at). Table ledger_entries(id BIGSERIAL PK, loan_id, entry_type IN ('principal','interest','fee','payment','writeoff'), amount_cents BIGINT, balance_after_cents BIGINT, event_id TEXT UNIQUE NOT NULL, created_at). Table repayments(id, loan_id, amount_cents, external_ref TEXT UNIQUE, status). API: POST /loans/:id/transition {toStatus, reason}, POST /loans/:id/repayments {amountCents, externalRef}.",
    steps: [
      ["Map the state machine", "Write down the explicit allowed transition table (DRAFT -> APPROVED -> DISBURSED -> ACTIVE -> PAID/DEFAULTED -> WRITTEN_OFF) and identify where the current code mutates status without checking it."],
      ["Trace where balance drifts", "Reproduce with a test that applies the same repayment event twice and one that posts an accrued-interest entry after PAID; assert that the derived ledger sum and loans.balance_cents disagree."],
      ["Make the ledger authoritative", "Stop storing an independently mutated balance column as the source of truth: insert immutable ledger_entries rows with a unique event_id and compute outstanding balance as SUM(signed amount_cents)."],
      ["Guard transitions atomically", "Wrap status checks and status updates in one transaction using UPDATE loans SET status = $1, version = version + 1 WHERE id = $2 AND status = $3 AND version = $4 so concurrent transitions cannot both succeed."],
      ["Deduplicate repayments", "Insert repayments with UNIQUE(external_ref) first; if the key already exists, return the original result without posting a second ledger entry."],
      ["Handle interest rounding", "Compute periodic interest with integer cents and carry the fractional remainder to the next period; allocate each payment to interest before principal and never overpay past zero."],
      ["Add a reconciliation check", "Implement a nightly audit that replays every ledger entry for each loan in (id) order, verifies balance_after_cents continuity and that PAID loans have zero balance, and flags discrepancies."],
    ],
    complexity: {
      time: "O(1) amortized per guarded transition or ledger insert (indexed unique event_id and primary key); replaying a loan's audit history is O(E) for E entries",
      space: "O(E) for the immutable ledger and transition audit records, with O(1) working space per posting",
    },
    edgeCases: [
      "The same repayment webhook arrives twice: UNIQUE(external_ref) on repayments and event_id on ledger_entries makes the second delivery a no-op returning the original outcome.",
      "A repayment arrives before DISBURSED or after WRITTEN_OFF: the state guard rejects it with 409 rather than silently crediting an invalid state.",
      "Two staff members approve and cancel the same loan concurrently: optimistic version check (WHERE version = expected) ensures only one transition commits and the other retries against fresh state.",
      "Interest rounding drift over 36 monthly periods: keep integer cents and carry sub-cent remainders forward instead of rounding each period independently.",
    ],
    starter: `const ALLOWED = {\n\
  DRAFT: ['APPROVED', 'CANCELLED'],\n\
  APPROVED: ['DISBURSED', 'CANCELLED'],\n\
  DISBURSED: ['ACTIVE'],\n\
  ACTIVE: ['PAID', 'DEFAULTED'],\n\
  DEFAULTED: ['WRITTEN_OFF', 'PAID'],\n\
  PAID: [], WRITTEN_OFF: [], CANCELLED: [],\n\
};\n\
\n\
export async function transition(db, loanId, toStatus, expectedVersion) {\n\
  return db.transaction(async tx => {\n\
    const { rows } = await tx.query('SELECT status, version FROM loans WHERE id=$1 FOR UPDATE', [loanId]);\n\
    const loan = rows[0];\n\
    if (loan.version !== expectedVersion) throw new Error('Stale version: retry');\n\
    if (!ALLOWED[loan.status]?.includes(toStatus)) throw new Error('Illegal transition');\n\
    await tx.query('UPDATE loans SET status=$1, version=version+1 WHERE id=$2', [toStatus, loanId]);\n\
    await tx.query('INSERT INTO loan_transitions (loan_id, from_status, to_status) VALUES ($1,$2,$3)',\n\
      [loanId, loan.status, toStatus]);\n\
  });\n\
}`,
    resources: [
      "Finite state machine transition guards and illegal-state rejection",
      "Append-only ledger design and deriving balances from SUM of postings",
      "Optimistic concurrency control with version columns and integer-cent rounding carry",
    ],
    hints: [
      "Nudge: If you can compute the balance by summing immutable entries, why does a mutable balance column drift? Find every place that writes the column without an event ID.",
      "Approach: Replace direct balance mutation with append-only ledger_entries keyed by a unique event_id, guard status changes with an explicit ALLOWED transition map and a version check, and derive outstanding balance from the ledger.",
      "Edge cases / pseudocode: BEGIN; SELECT ... FROM loans WHERE id=$1 FOR UPDATE; assert ALLOWED[status].includes(to); INSERT repayment ON CONFLICT (external_ref) DO NOTHING; only if inserted, INSERT ledger_entries (..., event_id=externalRef); COMMIT; audit with SUM(amount_cents).",
    ],
    tests: [
      "Submitting the same repayment external_ref twice credits the ledger exactly once and produces an unchanged outstanding balance.",
      "Attempting DRAFT -> PAID or PAID -> ACTIVE returns 409 and writes no transition or ledger row.",
      "After a full sequence of disbursement, accrued interest, and partial payments, SUM(ledger_entries.amount_cents) equals the reported balance exactly.",
      "Two concurrent status transitions with the same expected version result in exactly one success and one stale-version rejection.",
    ],
    playground: "state-machine",
    xp: 150,
  },

  9: {
    summary: "Build a return-risk classifier that scores incoming orders using signals such as category, price, discount depth, size-variant count, and the customer's prior return history. E-commerce teams use these scores to decide on return-insurance offers, fraud review, or sizing guidance. The core challenge is not only producing a calibrated probability on an imbalanced dataset, but also explaining which signals drove each score in plain language.",
    stack: ["Python", "scikit-learn", "pandas", "FastAPI", "NumPy", "SHAP"],
    architecture: [
      ["Feature Builder", "Turns raw order and customer-history records into a fixed numeric feature vector with explicit defaults for missing values"],
      ["Classifier Service", "Trains a regularized logistic regression model and exposes POST /score for real-time probability prediction"],
      ["Explanation Module", "Computes per-feature log-odds contributions (or SHAP values) and maps the top factors to human-readable reasons"],
      ["Feedback Loop", "Stores scored predictions and later return outcomes so precision-recall and calibration can be monitored over time"],
    ],
    dataModel: "Training table orders(order_id PK, customer_id, category, price_cents INT, discount_pct FLOAT, items_count INT, size_variants INT, days_since_last_return INT, prior_returns INT, returned BOOLEAN, delivered_at). Inference table risk_scores(order_id PK, score FLOAT, band TEXT, model_version TEXT, top_factors JSONB, scored_at TIMESTAMPTZ). API: POST /score {orderFeatures} -> {score, band: 'low'|'medium'|'high', factors: [{feature, contribution, label}]}; POST /feedback {orderId, returned}.",
    steps: [
      ["Assemble labeled features", "Join orders with historical customer returns and encode categorical fields (category) with one-hot encoding, adding a missingness indicator for customers with no return history."],
      ["Split without leakage", "Split train/test by time (train on older orders, validate on newer ones) so features computed from future returns never leak into training."],
      ["Train a baseline classifier", "Fit a class-weighted logistic regression on standardized numeric features and one-hot categories; tune the decision threshold for the business cost of false positives versus missed returns."],
      ["Evaluate beyond accuracy", "Report PR-AUC, recall at the chosen threshold, and a calibration curve or Brier score; with a 4% return rate, a model that predicts 'no return' always looks 96% accurate but is useless."],
      ["Generate explanations", "For a linear model, contribution_j = coefficient_j * standardized_feature_j in log-odds; sort by absolute contribution and return the top 3 as readable factor labels."],
      ["Serve with validation", "Expose POST /score via FastAPI with Pydantic bounds (price >= 0, 0 <= discount_pct <= 100), a stable model_version, and a fallback score when a required feature is absent."],
      ["Monitor drift and feedback", "Persist scores and observed return outcomes, then track weekly PR-AUC and average predicted vs actual return rate to retrain when calibration drifts."],
    ],
    complexity: {
      time: "O(D) per prediction for D engineered features (one dot product plus explanation sort O(D log D)); training logistic regression with L-BFGS is roughly O(I * D * k) for I orders and k iterations",
      space: "O(N * D) for the N-row training feature matrix and O(D) for the serialized model weights",
    },
    edgeCases: [
      "Imbalanced labels (~4% returns): use class_weight='balanced', PR-AUC and recall@threshold instead of accuracy, and calibrate probabilities with isotonic or Platt scaling.",
      "Unseen category or first-time customer with no prior_returns: apply a fixed imputation value plus a has_history flag and a 'no prior return history' explanation factor rather than crashing or returning NaN.",
      "Extreme outlier orders (bulk purchase, 95% discount): clip numeric features to training percentiles (e.g. 1st-99th) before standardization so one order cannot dominate the score.",
      "Concept drift after a policy change (e.g. free returns removed): version the model, log model_version with each score, and trigger retraining when calibration error exceeds a threshold.",
    ],
    starter: `import numpy as np\n\
from sklearn.linear_model import LogisticRegression\n\
\n\
FEATURES = ['price_cents', 'discount_pct', 'size_variants', 'prior_returns', 'cat_apparel']\n\
\n\
def vectorize(order):\n\
    return np.array([[\n\
        min(order.get('price_cents', 0), 500000),\n\
        order.get('discount_pct', 0.0),\n\
        order.get('size_variants', 1),\n\
        order.get('prior_returns', 0),\n\
        1.0 if order.get('category') == 'apparel' else 0.0,\n\
    ]], dtype=float)\n\
\n\
def score_with_reasons(model, scaler, order):\n\
    x = scaler.transform(vectorize(order))[0]\n\
    prob = float(model.predict_proba([x])[0, 1])\n\
    contribs = sorted(zip(FEATURES, model.coef_[0] * x), key=lambda t: -abs(t[1]))[:3]\n\
    return {'score': round(prob, 4), 'factors': [\n\
        {'feature': name, 'contribution': round(float(val), 4)} for name, val in contribs]}`,
    resources: [
      "Logistic regression coefficients as additive log-odds feature contributions",
      "PR-AUC, class weighting, and probability calibration (Brier score / isotonic regression)",
      "SHAP values for explaining tabular model predictions",
    ],
    hints: [
      "Nudge: With only a few percent of orders returned, why is 'accuracy' a trap? Which metric reflects the cost of catching risky orders?",
      "Approach: Engineer numeric + one-hot features with explicit missing-value defaults, fit a class-weighted logistic regression on a time-based split, evaluate PR-AUC and calibration, and turn coefficient × standardized feature into ranked explanation factors.",
      "Edge cases / pseudocode: x = scaler.transform(vectorize(order)); p = sigmoid(dot(w, x) + b); contributions = sorted(zip(featureNames, w * x), key=abs, reverse=True)[:3]; clip outliers; log (orderId, score, modelVersion) for later outcome feedback.",
    ],
    tests: [
      "An order with high price, deep discount, multiple size variants, and 5 prior returns scores higher than an otherwise identical low-risk order.",
      "The top explanation factors are returned as concrete feature names with signed contributions that sum (with intercept) to the predicted log-odds.",
      "An order missing prior_returns and category still returns a valid probability in [0, 1] with no NaN or 500 error.",
      "On a held-out time split, the reported PR-AUC exceeds a fixed baseline and the predicted mean risk is within a small tolerance of the actual return rate.",
    ],
    playground: "classifier",
    xp: 90,
  },

  10: {
    summary: "Debug a comment moderation filter that blocks banned keywords but is both too slow on long comments and riddled with false positives from substring hits. You will replace naive nested .includes() checks with a Trie-based matcher that scans text in one pass and applies word-boundary and normalization rules. This is the same machinery behind chat filters, profanity guards, and policy enforcement at scale.",
    stack: ["TypeScript", "Node.js", "React", "Trie data structure", "Unicode NFKC", "Jest"],
    architecture: [
      ["Term Loader", "Loads enabled banned terms from PostgreSQL, normalizes them, and builds an in-memory Trie at boot and on config change"],
      ["Trie Matcher", "Scans normalized comment text character by character, reporting all terminal-term matches with their original offsets"],
      ["Boundary & Evasion Filter", "Rejects matches embedded inside innocent words and handles leetspeak, repeated characters, and zero-width separators"],
      ["Moderation API", "Decides publish / flag / reject and attaches matched term spans for highlighting in the UI"],
    ],
    dataModel: "Table banned_terms(id PK, term TEXT NOT NULL, category TEXT, severity INT, enabled BOOLEAN, created_at). In-memory TrieNode: { children: Map<string, TrieNode>, isTerminal: boolean, termIds: string[] }. API: POST /comments {postId, body} -> {status: 'published'|'flagged'|'rejected', matches: [{term, category, start, end}]}; POST /moderation/terms {term, category} rebuilds the Trie.",
    steps: [
      ["Reproduce the bugs", "Write failing tests for 'classic' matching 'ass', for a 50-term list on a 100k-character comment timing out, and for 'b.a.n.n.e.d' slipping through separators."],
      ["Normalize without losing offsets", "Apply Unicode NFKC normalization, lowercase, strip zero-width characters, map common leetspeak digits/symbols to letters, and keep an index map from normalized positions back to original character offsets."],
      ["Build the Trie", "Insert every normalized banned term into a Trie whose terminal nodes carry the term IDs and severity, so a single pass detects all K patterns in O(L) regardless of K."],
      ["Enforce word boundaries", "At each terminal match, check that the neighboring characters in the original text are non-word characters (or configured separators) before flagging, eliminating the Scunthorpe problem."],
      ["Apply severity policy", "Auto-reject high-severity matches, flag medium-severity ones for human review, and publish clean comments; return match spans so the UI can highlight them."],
      ["Hot-reload the term list", "Rebuild the Trie atomically and swap the reference when an admin adds or removes a banned term, so requests never observe a half-built Trie."],
      ["Benchmark and harden", "Test 10,000 banned terms against long comments, verify linear scaling in comment length, and add a max comment length to bound worst-case work."],
    ],
    complexity: {
      time: "O(L) to scan a comment of L normalized characters independent of the number K of banned terms; O(T) to insert terms with total length T into the Trie; O(T) to rebuild on config change",
      space: "O(T) nodes for the Trie where T is the sum of normalized term lengths, plus O(L) for the offset mapping of one comment",
    },
    edgeCases: [
      "Substring false positives ('classic' contains 'ass', 'Scunthorpe' contains a banned fragment): require word-boundary delimiters around terminal matches using the original text, not the normalized string.",
      "Obfuscation via leetspeak, repeated letters, or zero-width joiners ('b@nned', 'ba-n-ned', U+200B): normalize NFKC, fold common substitutions, and collapse repeated characters before Trie traversal while preserving an offset map for highlighting.",
      "Two banned terms overlapping at the same position or one contained in another: collect all terminal matches along the traversal path instead of stopping at the first hit.",
      "Unicode normalization changes string length (e.g. ligature 'ﬁ' -> 'fi'): never use normalized indices directly to slice the original body; map each normalized code point back to its original start/end range.",
    ],
    starter: `type Node = { children: Map<string, Node>; terms: string[] };\n\
const makeNode = (): Node => ({ children: new Map(), terms: [] });\n\
export function buildTrie(terms: string[]): Node {\n\
  const root = makeNode(); for (const term of terms) {\n\
    let cur = root; for (const ch of term.toLowerCase()) cur = cur.children.get(ch) || cur.children.set(ch, makeNode()).get(ch)!;\n\
    cur.terms.push(term);\n\
  }\n\
  return root;\n\
}\n\
export function findMatches(text: string, root: Node) {\n\
  const hits: Array<{ term: string; start: number; end: number }> = [];\n\
  const s = text.toLowerCase(), isWord = (ch?: string) => !!ch && /[a-z0-9]/i.test(ch);\n\
  for (let i = 0; i < s.length; i++) {\n\
    let cur = root; for (let j = i; j < s.length && cur.children.has(s[j]); j++) {\n\
      cur = cur.children.get(s[j])!; if (cur.terms.length && !isWord(s[i - 1]) && !isWord(s[j + 1]))\n\
        cur.terms.forEach(term => hits.push({ term, start: i, end: j + 1 }));\n\
    }\n\
  }\n\
  return hits;\n\
}`,
    resources: [
      "Trie and Aho-Corasick multi-pattern string matching",
      "Unicode NFKC normalization, confusable homoglyphs, and zero-width characters",
      "The Scunthorpe problem and word-boundary tokenization for profanity filters",
    ],
    hints: [
      "Nudge: Looping over every banned term for every comment scales as O(K * L). What data structure shares the common prefixes of all terms so one scan checks every term at once?",
      "Approach: Normalize and build a Trie keyed by characters, walk from each start index until no child edge exists, and emit matches only at terminal nodes that satisfy word-boundary rules.",
      "Edge cases / pseudocode: for i in 0..L: node = root; for j from i while node.children[lower[j]]: node = child; if node.terms && !isWord(lower[i-1]) && !isWord(lower[j+1]) emit match; keep a normalized-to-original offset map whenever normalization alters length.",
    ],
    tests: [
      "'This movie is classic' is published with zero matches, while 'banned word' is rejected with the correct term reported.",
      "A comment of 50,000 characters checked against 5,000 banned terms completes in linear time without timeouts.",
      "Obfuscated variants such as 'b.a.n.n.e.d' and 'b@nned' are detected when normalization rules are enabled.",
      "An U+200B zero-width character inserted mid-word is still caught and the reported highlight offsets align with the original text.",
    ],
    playground: "trie",
    xp: 120,
  },

  11: {
    summary: "Make an issue-tracking service safe to retry by introducing idempotency keys on every mutating request. Network timeouts, mobile reconnects, and client retries can otherwise create duplicate issues or double-apply status changes. This is the pattern behind reliable payment and ticketing APIs, and the challenge is handling concurrent requests with the same key, payload mismatches, and side effects that happen after the database commit.",
    stack: ["Node.js", "PostgreSQL", "Redis", "TypeScript", "k6", "Docker"],
    architecture: [
      ["Issue API", "Requires an Idempotency-Key header on POST/PATCH, hashes the canonical request body, and returns stored responses on replay"],
      ["Idempotency Coordinator", "Atomically claims the key in PostgreSQL (or acquires a Redis lock) so only one execution proceeds while duplicates wait or receive 409"],
      ["Issue Store", "Creates or updates issues inside the same transaction that records the idempotency outcome"],
      ["Outbox Dispatcher", "Publishes notification events from a transactional outbox so retries never send duplicate emails or webhooks"],
    ],
    dataModel: "Table issues(id BIGSERIAL PK, project_id BIGINT, title TEXT, body TEXT, status TEXT, reporter_id BIGINT, created_at, updated_at). Table idempotency_keys(key TEXT PRIMARY KEY, scope TEXT NOT NULL, request_hash CHAR(64) NOT NULL, resource_id BIGINT, response_status INT, response_body JSONB, state IN ('in_progress','completed','failed'), expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ), with an index on expires_at for cleanup. API: POST /issues and PATCH /issues/:id both require Idempotency-Key; responses include Idempotency-Key echo.",
    steps: [
      ["Define key scope and fingerprint", "Require Idempotency-Key on every write, scope it to (method, route, authenticated user or project), and compute a SHA-256 hash of the canonicalized JSON body so payload drift is detectable."],
      ["Claim the key atomically", "Begin a transaction and INSERT INTO idempotency_keys (...) ON CONFLICT (key) DO NOTHING RETURNING *; if no row returns, SELECT the existing row FOR UPDATE to see whether it is in_progress, completed, or failed."],
      ["Handle in-progress collisions", "If the existing key is in_progress, either wait briefly with bounded polling for the completed response or return 409 Idempotency-In-Progress with Retry-After so the client does not hammer the service."],
      ["Reject payload reuse", "For a completed key, compare the stored request_hash with the new hash; if they differ, return 422 Idempotency-Key-Reused with a different payload before touching the issues table."],
      ["Persist the response atomically", "Execute the issue INSERT/UPDATE and UPDATE idempotency_keys SET state='completed', response_status, response_body, resource_id in the same transaction so a crash never leaves a committed issue with no replay record."],
      ["Isolate side effects", "Insert notification rows into an outbox table inside the same transaction; a separate dispatcher sends each event once, keyed by idempotency_key + event_type."],
      ["Load test retries", "With k6, send 100 parallel requests sharing one key (assert exactly one issue created and identical responses) and repeat with 100 distinct keys (assert 100 issues)."],
    ],
    complexity: {
      time: "O(1) average for the key claim, hash comparison, and response replay via primary-key lookup; a fresh issue creation adds one O(log I) indexed insert into I issues",
      space: "O(K) for K live idempotency records including cached response bodies, cleaned up by expiry sweeps",
    },
    edgeCases: [
      "Same key sent concurrently by two requests: ON CONFLICT DO NOTHING lets exactly one win the claim; the loser waits on SELECT ... FOR UPDATE and either replays or gets 409 with Retry-After.",
      "Client reuses a key with a different title or status: request_hash mismatch returns 422 rather than silently returning the wrong issue.",
      "Process crashes after committing the issue but before responding: the completed idempotency row holds the exact status and JSON body so the retried request replays the original response.",
      "Key expires while the original request is still running or while the client is offline: set TTL comfortably longer than the max request + retry window, and refuse to delete rows whose state is in_progress.",
    ],
    starter: `import { createHash } from 'node:crypto';\n\
const hashBody = body => createHash('sha256').update(JSON.stringify(body)).digest('hex');\n\
export async function createIssueIdempotent(db, key, scope, body, actorId) {\n\
  const requestHash = hashBody(body);\n\
  return db.transaction(async tx => {\n\
    const claimed = await tx.query(\n\
      'INSERT INTO idempotency_keys (key,scope,request_hash,state,expires_at) VALUES ($1,$2,$3,\\'in_progress\\',now()+interval \\'24 hours\\') ON CONFLICT (key) DO NOTHING RETURNING key',\n\
      [key, scope, requestHash]);\n\
    if (!claimed.rowCount) {\n\
      const { rows } = await tx.query('SELECT * FROM idempotency_keys WHERE key=$1 FOR UPDATE', [key]);\n\
      if (rows[0].request_hash !== requestHash) throw new Error('422 key reused with different payload');\n\
      if (rows[0].state === 'completed') return { replay: true, status: rows[0].response_status, body: rows[0].response_body };\n\
      throw new Error('409 idempotency in progress');\n\
    }\n\
    const issue = await tx.query('INSERT INTO issues (project_id,title,body,reporter_id) VALUES ($1,$2,$3,$4) RETURNING *', [body.projectId, body.title, body.body, actorId]);\n\
    await tx.query('UPDATE idempotency_keys SET state=\\'completed\\',resource_id=$2,response_status=201,response_body=$3 WHERE key=$1',\n\
      [key, issue.rows[0].id, issue.rows[0]]);\n\
    return { status: 201, body: issue.rows[0] };\n\
  });\n\
}`,
    resources: [
      "Stripe idempotency key design: request fingerprint, in-progress lock, response replay and TTL",
      "PostgreSQL INSERT ... ON CONFLICT DO NOTHING combined with SELECT ... FOR UPDATE",
      "Transactional outbox pattern for side effects that must not duplicate on retry",
    ],
    hints: [
      "Nudge: A unique index on the key prevents duplicate inserts, but how do you return the exact original 201 response to a client that lost the network reply?",
      "Approach: Store the request hash, state, status code, and response JSON in an idempotency_keys row claimed in the same transaction as the issue write; on conflict, lock the row, validate the hash, and replay or wait.",
      "Edge cases / pseudocode: INSERT ... ON CONFLICT DO NOTHING RETURNING key; if empty -> SELECT ... FOR UPDATE; if hash differs 422; if state=completed return stored response; if in_progress 409 + Retry-After; commit issue + completed response atomically and dispatch notifications via outbox.",
    ],
    tests: [
      "Sending the same POST /issues with one Idempotency-Key 20 times in parallel creates exactly one issue and every 201 response has the same id.",
      "Re-sending a completed key with an altered title returns 422 and does not modify the existing issue.",
      "A simulated failure after inserting the issue but before sending the HTTP response still replays the original 201 body on the next request with the same key.",
      "Two requests with different keys create two distinct issues, and an expired key can be reused with a fresh payload without conflict.",
    ],
    playground: "idempotency",
    xp: 200,
  },

  12: {
    summary: "Build a personalized movie recommender that turns a user's ratings into an aggregate taste vector and ranks unseen films by cosine similarity against movie embeddings. This is the retrieval core of streaming catalogs and semantic search. The core challenge is producing relevant, diverse recommendations with sensible behavior for new users, new titles, and franchise duplicates that would otherwise crowd the top-K list.",
    stack: ["Python", "sentence-transformers", "pgvector (PostgreSQL)", "FastAPI", "NumPy", "Redis"],
    architecture: [
      ["Embedding Indexer", "Generates a vector for each movie from title, genres, and overview text and stores it in pgvector with an HNSW index"],
      ["Profile Builder", "Computes a user taste vector as a rating-weighted mean of embeddings of movies they liked, caching it in Redis"],
      ["Candidate Retriever", "Queries pgvector for nearest neighbors to the profile vector and excludes already-watched titles"],
      ["Re-Ranker & Explainer", "Applies MMR diversity and returns top-K movies with a human-readable reason based on the nearest liked title"],
    ],
    dataModel: "Table movies(id PK, title TEXT, genres TEXT[], overview TEXT, year INT, embedding vector(384)). Table ratings(user_id BIGINT, movie_id BIGINT, rating SMALLINT CHECK (1..5), created_at, PRIMARY KEY(user_id, movie_id)). Table user_profiles(user_id PK, embedding vector(384), updated_at). Table recommendations(user_id, movie_id, score FLOAT, reason TEXT, generated_at). API: GET /recommendations/:userId?limit=20&excludeSeen=true -> [{movieId, title, score, reason}]; POST /ratings updates the profile incrementally.",
    steps: [
      ["Generate movie embeddings", "Encode each movie's title + genres + overview with a sentence-transformers model, L2-normalize the vectors, and store them in a vector(384) column with an HNSW cosine index."],
      ["Build user taste profiles", "For each user, take the rating-weighted average of embeddings for movies rated >= 4, subtract a lightly weighted average of low-rated movies if desired, then L2-normalize the result."],
      ["Retrieve nearest candidates", "Query pgvector with ORDER BY embedding <=> $profile LIMIT 200 using the cosine distance operator, filtering out movie IDs the user has already rated."],
      ["Apply diversity re-ranking", "Run Maximal Marginal Relevance over the 200 candidates to trade relevance against similarity to already-selected items, preventing five sequels from filling the top 5."],
      ["Attach explanations", "Find the highest-rated liked movie most similar to each recommendation and generate a reason such as 'Because you liked Inception' alongside the numeric score."],
      ["Handle cold start", "For users with fewer than 3 ratings, blend the profile with popularity and genre-prior signals (or prompt a genre onboarding step) so recommendations are never empty or random."],
      ["Evaluate ranking quality", "Hold out a user's recent likes, measure precision@K and reciprocal rank of the held-out items, and compare the MMR re-ranked list against raw cosine ranking."],
    ],
    complexity: {
      time: "O(M * d) to score M candidate movies of dimension d with exact cosine similarity, or O(log M) approximate retrieval via HNSW plus O(K * M * d) for MMR over K selected items; profile build is O(R * d) for R ratings",
      space: "O(M * d) for the movie embedding index and O(U * d) for cached user profiles",
    },
    edgeCases: [
      "New user with zero ratings (cold start): fall back to popularity plus top genres chosen at signup instead of returning an all-zero vector, which yields meaningless ties.",
      "Newly added movie with no embedding yet: queue an async embedding job and fall back to genre-based similarity until the vector exists.",
      "User has rated nearly the entire catalog: widen the candidate pool to include lower-rated items with a 'different from your usual picks' note, or return an empty list with an explicit code rather than repeating seen movies.",
      "Near-duplicate franchise entries dominate top-K: L2-normalize vectors, apply MMR diversity penalties, and deduplicate by franchise/series metadata before returning.",
    ],
    starter: `import numpy as np\n\
\n\
def build_profile(liked_vectors, ratings, dim=384):\n\
    if not liked_vectors:\n\
        return None  # trigger cold-start strategy\n\
    weights = np.array([max(r - 3, 1) for r in ratings], dtype=float)\n\
    vec = np.average(np.vstack(liked_vectors), axis=0, weights=weights)\n\
    return vec / (np.linalg.norm(vec) + 1e-12)\n\
\n\
def rank_candidates(profile, candidates, seen_ids, limit=20, diversity=0.3):\n\
    scored = [(mid, float(np.dot(profile, v))) for mid, v in candidates if mid not in seen_ids]\n\
    scored.sort(key=lambda t: -t[1])\n\
    chosen = []\n\
    while scored and len(chosen) < limit:\n\
        best = max(scored, key=lambda t: t[1] - diversity * max(\n\
            [float(np.dot(t[1] if False else vecs[t[0]], vecs[c[0]])) for c in chosen] or [0]))\n\
        chosen.append(best)\n\
        scored.remove(best)\n\
    return chosen`,
    resources: [
      "Cosine similarity, L2 normalization, and rating-weighted user profile vectors",
      "HNSW approximate nearest neighbor indexing with pgvector (<=>, <#>)",
      "Maximal Marginal Relevance (MMR) for diverse top-K recommendation lists",
    ],
    hints: [
      "Nudge: If every movie is a vector and a user's likes are also vectors, which single geometric query finds the most similar unseen movies?",
      "Approach: Build a normalized weighted-average embedding from a user's highly rated movies, retrieve nearest neighbors via pgvector cosine distance excluding seen IDs, then apply MMR diversity and attach a 'because you liked X' explanation.",
      "Edge cases / pseudocode: profile = normalize(sum(rating_weight * movie_vec) / sum(weights)); if ratings < 3 use popularity prior; candidates = ORDER BY embedding <=> profile LIMIT 200; MMR score = lambda * sim(item,profile) - (1-lambda) * max sim(item, chosen).",
    ],
    tests: [
      "A user who rates only sci-fi films 5 stars receives sci-fi titles in the top 5 and no already-rated movies.",
      "Calling GET /recommendations twice for the same user without new ratings returns identical ordering (deterministic profile).",
      "A brand-new user with zero ratings receives a non-empty popularity/genre-based list with an explicit cold-start reason.",
      "Top-K results contain at most 2 movies from the same franchise when MMR diversity is enabled on a catalog with many sequels.",
    ],
    playground: "embeddings",
    xp: 145,
  },

  13: {
    summary: "Build a payment reconciliation engine that matches incoming bank payment lines to outstanding invoices and reports every unmatched exception. Finance teams depend on this daily close process to catch missing deposits, duplicate charges, and partial settlements before they become accounting errors. The core challenge is deterministic, auditable matching across exact references, amount-plus-date fuzzy matches, splits, and partial payments without ever double-allocating an invoice.",
    stack: ["Python", "pandas", "PostgreSQL", "FastAPI", "Decimal", "pytest"],
    architecture: [
      ["Data Ingest", "Loads invoices and bank statement lines into PostgreSQL using integer minor units and normalized currency codes"],
      ["Exact Matcher", "Buckets by (currency, amount_cents) and matches unique invoice-reference pairs with high confidence"],
      ["Fuzzy & Split Allocator", "Matches remaining lines within a date tolerance and allocates one payment across multiple invoices or one invoice across several payments"],
      ["Exception Reporter", "Emits unmatched invoices, unmatched payments, overpayments, and duplicates with reasons and a reconciliation summary"],
    ],
    dataModel: "Table invoices(id PK, invoice_no TEXT UNIQUE, amount_cents BIGINT, currency CHAR(3), due_date DATE, status IN ('open','partial','settled')). Table payments(id PK, bank_ref TEXT, amount_cents BIGINT, currency CHAR(3), paid_at DATE, status). Table matches(id PK, invoice_id, payment_id, matched_cents BIGINT, match_type IN ('exact','fuzzy','split'), confidence FLOAT, UNIQUE(invoice_id, payment_id)). Table exceptions(id, entity_type, entity_id, reason). API: POST /reconcile runs the matching pass; GET /reconciliation/report?from=&to= returns matches, exceptions and totals.",
    steps: [
      ["Normalize money and references", "Store all amounts as integer minor units (cents), uppercase currency codes, and strip whitespace from invoice numbers and bank references before indexing."],
      ["Build amount buckets", "Index open invoices and unmatched payments in hash maps keyed by (currency, amount_cents) so exact candidates are found in O(1) per line."],
      ["Run exact matching first", "Match pairs where bank_ref contains the invoice_no and amount matches exactly, or where a (currency, amount_cents) bucket has exactly one invoice and one payment within the date window; insert match rows with confidence 1.0."],
      ["Allocate partial and split payments", "For leftover amounts, sort open invoices by due_date and greedily allocate remaining payment cents to the oldest invoice first, updating status to partial or settled and recording each matched_cents."],
      ["Detect duplicates and exceptions", "Flag repeated bank_ref values as duplicate deposits, flag remaining open invoices past due_date as missing payments, and flag leftover payments as unapplied credits rather than guessing."],
      ["Make runs replayable", "Give each reconciliation run a run_id, scope matching to unmatched rows, and wrap each allocation in a transaction so re-running the job is idempotent and produces an auditable trail."],
      ["Verify totals", "Assert that for every matched invoice SUM(matched_cents) <= amount_cents and for every payment SUM(matched_cents) <= amount_cents, and that total matched + exception cents equals total ingested cents."],
    ],
    complexity: {
      time: "O(I + P + M) expected for I invoices, P payments, and M match rows using (currency, amount_cents) hash buckets, plus O(P_w log P_w) to sort candidates within a fuzzy date window",
      space: "O(I + P + M) for the hash buckets, match records, and exception report",
    },
    edgeCases: [
      "One bank payment covers three invoices: split allocation across invoices ordered by due_date while capping total allocated cents at the payment amount.",
      "One invoice is paid by two partial payments: allow multiple match rows per invoice as long as SUM(matched_cents) never exceeds amount_cents, then mark status = settled.",
      "Duplicate bank statement lines with the same bank_ref and amount: match only once and raise a duplicate-payment exception for the second line instead of settling another invoice.",
      "Currency mismatch or processing fees (e.g. EUR invoice settled 2 EUR short after fees): never cross-match different currencies; route shortfalls to a partial-payment or fee exception with the residual cents recorded.",
    ],
    starter: `from collections import defaultdict\n\
\n\
def exact_match(invoices, payments, date_window_days=5):\n\
    buckets = defaultdict(list)\n\
    for inv in invoices:\n\
        buckets[(inv['currency'], inv['amount_cents'])].append(inv)\n\
    matches, used_invoices, unmatched = [], set(), []\n\
    for pay in payments:\n\
        key = (pay['currency'], pay['amount_cents'])\n\
        candidates = [i for i in buckets.get(key, [])\n\
                      if i['id'] not in used_invoices\n\
                      and abs((pay['paid_at'] - i['due_date']).days) <= date_window_days]\n\
        if len(candidates) == 1:\n\
            inv = candidates[0]\n\
            used_invoices.add(inv['id'])\n\
            matches.append({'invoice_id': inv['id'], 'payment_id': pay['id'],\n\
                            'matched_cents': inv['amount_cents'], 'match_type': 'exact'})\n\
        else:\n\
            unmatched.append(pay)\n\
    return matches, unmatched`,
    resources: [
      "Hash-bucket exact matching and greedy many-to-many allocation",
      "Integer minor units / Decimal for lossless financial arithmetic",
      "Double-entry reconciliation exceptions and auditable match trails",
    ],
    hints: [
      "Nudge: Before doing any fuzzy date matching, which composite key lets you find exact amount-and-currency candidates in constant time?",
      "Approach: Bucket invoices and payments by (currency, amount_cents), resolve unambiguous exact pairs first, then run a time-window fuzzy pass and greedy oldest-due-first allocation for remaining residuals, logging all leftovers as exceptions.",
      "Edge cases / pseudocode: for pay in payments: bucket = invoices[(currency, amount_cents)]; if exactly 1 unused candidate within window -> match; else defer to fuzzy/split; always assert sum(matched_cents) <= invoice.amount_cents and <= payment.amount_cents; never guess across currencies.",
    ],
    tests: [
      "An invoice of 12,500 cents and an identical bank payment with a matching reference are marked settled with one exact match row.",
      "A 10,000-cent payment against two 6,000-cent invoices allocates 6,000 to the older invoice and 4,000 to the newer one, leaving 2,000 open.",
      "Two identical bank lines for the same invoice produce one match and one duplicate-payment exception.",
      "A USD invoice and an EUR payment of the same numeric amount are never matched and both appear in the exception report.",
    ],
    playground: "reconciliation",
    xp: 135,
  },

  14: {
    summary: "Design a scheduled banking ledger that executes future-dated transfers such as bill payments and recurring savings exactly once. Every execution must produce balanced double-entry journal postings even if multiple scheduler workers run concurrently or a worker crashes between debiting and recording completion. The core challenge is combining a due-schedule claim mechanism with a deterministic idempotency key so retries cannot double-apply money.",
    stack: ["Node.js", "PostgreSQL", "Redis", "TypeScript", "Jest", "Cron worker"],
    architecture: [
      ["Schedule API", "Creates future-dated transfer schedules with source/destination accounts, amount in cents, frequency, and timezone"],
      ["Scheduler Worker", "Polls for due schedules and claims rows with FOR UPDATE SKIP LOCKED so parallel workers never process the same due instance"],
      ["Double-Entry Posting Engine", "Writes paired debit and credit journal entries in one transaction and updates account balances only when funds are sufficient"],
      ["Audit & Replay Service", "Verifies that SUM(debits) = SUM(credits) per transfer and that each (schedule_id, run_date) appears at most once"],
    ],
    dataModel: "Table accounts(id PK, owner_id, currency CHAR(3), balance_cents BIGINT CHECK (balance_cents >= 0), version INT). Table schedules(id PK, from_account_id, to_account_id, amount_cents BIGINT CHECK (amount_cents > 0), frequency TEXT, next_run_at TIMESTAMPTZ, timezone TEXT, status IN ('active','paused','cancelled'), version INT). Table transfers(id PK, schedule_id, run_date DATE, idempotency_key TEXT UNIQUE NOT NULL, status IN ('posted','failed'), created_at). Table journal_entries(id BIGSERIAL PK, transfer_id REFERENCES transfers(id), account_id, direction IN ('debit','credit'), amount_cents BIGINT, created_at, UNIQUE(transfer_id, account_id, direction)).",
    steps: [
      ["Model double-entry postings", "Define each transfer as exactly two journal_entries rows — a debit from the source account and an equal credit to the destination — and enforce SUM(debit) = SUM(credit) with checks in the posting transaction."],
      ["Create the due-work query", "Index schedules(status, next_run_at) and claim batches with SELECT ... FROM schedules WHERE status='active' AND next_run_at <= now() FOR UPDATE SKIP LOCKED LIMIT 100 so workers partition work safely."],
      ["Derive a deterministic idempotency key", "Build idempotency_key = sha256(schedule_id + ':' + run_date) so even if a worker crashes after committing the transfer but before advancing next_run_at, a retry hits the unique key and does not post twice."],
      ["Post atomically", "Inside one transaction, check the transfer key first (replay if already posted), verify source balance_cents >= amount_cents with a conditional UPDATE, insert both journal rows, insert the transfer row, and advance next_run_at."],
      ["Handle insufficient funds", "If the debit guard fails, write a failed transfer attempt with a reason and either pause the schedule or retry per policy, but never write a half-posted journal pair."],
      ["Compute next_run_at safely", "Advance recurring dates in the schedule's IANA timezone (not UTC offsets) to handle daylight-saving transitions, and mark one-off schedules completed after their final run."],
      ["Test concurrency and crashes", "Run 5 scheduler workers simultaneously over 50 due schedules and simulate a crash after commit; assert every (schedule_id, run_date) has exactly one transfer and balanced entries."],
    ],
    complexity: {
      time: "O(log S) to claim S due schedules via the (status, next_run_at) index with SKIP LOCKED, and O(1) per journal pair/account update; a balance audit over J entries is O(J)",
      space: "O(S + J) for active schedules and immutable journal entries, plus O(B) for a claim batch of size B",
    },
    edgeCases: [
      "Two workers poll at the same instant: FOR UPDATE SKIP LOCKED hands disjoint schedule rows to each worker, and UNIQUE(schedule_id, run_date) on transfers is the final backstop.",
      "Worker crashes after posting the journal but before marking the schedule done: the deterministic idempotency key causes the retry to detect the existing transfer and only advance next_run_at.",
      "Insufficient funds on due date: conditional UPDATE accounts SET balance_cents = balance_cents - $1 WHERE id = $2 AND balance_cents >= $1 fails cleanly with zero journal rows written, and a failed-run exception is recorded.",
      "DST transition shifts local wall-clock time: compute next_run_at with an IANA timezone library (e.g. Luxon) rather than adding a fixed 86400 seconds each period.",
    ],
    starter: `-- Claim due schedules without blocking other workers\n\
SELECT id, from_account_id, to_account_id, amount_cents, next_run_at\n\
FROM schedules\n\
WHERE status = 'active' AND next_run_at <= now()\n\
ORDER BY next_run_at\n\
FOR UPDATE SKIP LOCKED LIMIT 50;\n\
\n\
-- Inside the posting transaction, guard the debit and enforce idempotency\n\
INSERT INTO transfers (schedule_id, run_date, idempotency_key, status)\n\
  VALUES ($1, $2, $3, 'posted') ON CONFLICT (idempotency_key) DO NOTHING RETURNING id;\n\
UPDATE accounts SET balance_cents = balance_cents - $1\n\
  WHERE id = $2 AND balance_cents >= $1;\n\
-- if rowCount = 0 -> ROLLBACK, record failed run\n\
UPDATE accounts SET balance_cents = balance_cents + $1 WHERE id = $2;\n\
INSERT INTO journal_entries (transfer_id, account_id, direction, amount_cents) VALUES\n\
  ($4, $2, 'debit', $1), ($4, $3, 'credit', $1);`,
    resources: [
      "PostgreSQL SELECT ... FOR UPDATE SKIP LOCKED as a concurrent work queue",
      "Double-entry bookkeeping: balanced debit/credit journal entries and immutable audit records",
      "Deterministic idempotency keys for exactly-once financial effects",
    ],
    hints: [
      "Nudge: If two cron workers wake up at midnight, how do you stop both from executing the same due schedule without a global mutex?",
      "Approach: Claim due rows with FOR UPDATE SKIP LOCKED, derive an idempotency key from (schedule_id, run_date), and post debit + credit + transfer + next_run_at in one transaction guarded by a balance condition.",
      "Edge cases / pseudocode: BEGIN; SELECT ... WHERE next_run_at <= now() FOR UPDATE SKIP LOCKED; key = hash(scheduleId + ':' + runDate); INSERT transfers ON CONFLICT DO NOTHING; if no row -> skip (already applied); UPDATE from_account WHERE balance_cents >= amount; if 0 rows -> record failure; INSERT debit + credit; UPDATE next_run_at; COMMIT.",
    ],
    tests: [
      "Running 5 workers concurrently against 50 due schedules executes each schedule exactly once with 50 transfers and 100 balanced journal entries.",
      "Simulating a crash after journal commit but before status update and re-running the scheduler produces no second debit or credit.",
      "A schedule whose source account has insufficient funds creates a failed-run record, leaves both balances unchanged, and writes zero journal entries.",
      "After a full posted run, SUM(debit amount_cents) equals SUM(credit amount_cents) and equals the sum of source balance decreases.",
    ],
    playground: "ledger",
    xp: 165,
  },

  15: {
    summary: "Debug an inventory API that oversells products when many orders decrement stock at the same time. Overselling creates cancelled orders, support escalations, and broken warehouse promises. The fix requires replacing the non-atomic read-modify-write path with conditional database updates or row locks, plus a reservation model with expiry so cart holds do not leak stock forever.",
    stack: ["Node.js", "PostgreSQL", "Redis", "TypeScript", "k6", "Docker"],
    architecture: [
      ["Inventory API", "Exposes reserve, confirm, release, and adjust operations keyed by order_id and product_id"],
      ["Atomic Decrement Layer", "Executes a single guarded UPDATE (or SELECT ... FOR UPDATE) so two concurrent buyers can never both claim the last unit"],
      ["Reservation Expiry Worker", "Releases unconfirmed reservations whose TTL elapsed and restores available_qty exactly once"],
      ["Concurrency Test Harness", "Drives k6 bursts on a 1-unit SKU to prove no negative stock or oversell can occur"],
    ],
    dataModel: "Table products(id PK, sku TEXT UNIQUE, name TEXT). Table inventory(product_id PK REFERENCES products(id), available_qty INT NOT NULL CHECK (available_qty >= 0), reserved_qty INT NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0)). Table stock_reservations(id BIGSERIAL PK, order_id TEXT UNIQUE NOT NULL, product_id INT, qty INT CHECK (qty > 0), status IN ('held','confirmed','released','expired'), expires_at TIMESTAMPTZ). Table stock_movements(id, product_id, delta INT, reason TEXT, order_id TEXT, created_at). API: POST /inventory/reserve {orderId, items:[{productId, qty}]}, POST /inventory/confirm/:orderId, POST /inventory/release/:orderId.",
    steps: [
      ["Reproduce overselling", "Write a concurrency test that fires 50 parallel reserve requests for qty 1 against a SKU with available_qty = 1, asserting exactly one succeeds and available_qty never goes negative."],
      ["Find the race condition", "Inspect the handler for SELECT available_qty followed by UPDATE ... SET available_qty = available_qty - n with no guard or lock; both transactions read the same pre-decrement value and both write."],
      ["Replace with a conditional UPDATE", "Use UPDATE inventory SET available_qty = available_qty - $1, reserved_qty = reserved_qty + $1 WHERE product_id = $2 AND available_qty >= $1 and treat rowCount = 0 as 409 OutOfStock."],
      ["Make multi-SKU orders atomic", "Wrap all line items in one transaction, lock product rows in sorted product_id order to avoid deadlocks between overlapping baskets, and roll back every decrement if any line fails."],
      ["Add idempotent reservations", "Insert stock_reservations with UNIQUE(order_id) in the same transaction; if the order_id already exists, return the existing reservation instead of decrementing stock a second time."],
      ["Expire abandoned carts", "Run a worker that selects held reservations WHERE expires_at <= now() FOR UPDATE SKIP LOCKED and moves reserved_qty back to available_qty only when status is still 'held'."],
      ["Re-run load and reconcile", "Replay the k6 burst, mix reserve/confirm/release/expire operations, and assert available_qty + reserved_qty + SUM(confirmed movements) equals the initial stock minus shipped units."],
    ],
    complexity: {
      time: "O(1) per single-SKU guarded decrement on the primary-key row; O(k log P) for a k-item order when locking rows in sorted order, and O(log R) per reservation lookup",
      space: "O(P + R + M) for P product stock rows, R active reservations, and M stock movement audit rows",
    },
    edgeCases: [
      "Two buyers request the final unit simultaneously: the conditional UPDATE ... WHERE available_qty >= 1 and its row-level lock serialize them so only one gets rowCount = 1.",
      "A client retries POST /reserve with the same orderId after a timeout: UNIQUE(order_id) lets you detect the existing held reservation and replay it without decrementing twice.",
      "An expiry worker and a checkout confirm race on the same reservation: both lock the reservation row FOR UPDATE and only one transitions status from 'held', preventing both release and confirm.",
      "Two orders lock overlapping SKUs in different orders and deadlock: always acquire product row locks in ascending product_id order within a transaction.",
    ],
    starter: `-- Atomic single-SKU decrement: no separate SELECT needed\n\
UPDATE inventory\n\
SET available_qty = available_qty - $1, reserved_qty = reserved_qty + $1\n\
WHERE product_id = $2 AND available_qty >= $1\n\
RETURNING available_qty, reserved_qty;\n\
-- rowCount = 0 means insufficient stock -> return 409\n\
\n\
-- Multi-SKU transaction: lock rows in deterministic order to avoid deadlocks\n\
BEGIN;\n\
SELECT product_id FROM inventory WHERE product_id = ANY($1::int[]) ORDER BY product_id FOR UPDATE;\n\
-- verify every line has available_qty >= requested qty, else ROLLBACK\n\
INSERT INTO stock_reservations (order_id, product_id, qty, status, expires_at)\n\
  VALUES ($2, $3, $4, 'held', now() + interval '15 minutes')\n\
  ON CONFLICT (order_id) DO NOTHING RETURNING id;\n\
COMMIT;`,
    resources: [
      "Atomic conditional UPDATE and row-level locks in PostgreSQL",
      "Deadlock prevention through deterministic lock ordering",
      "Reservation-with-TTL inventory patterns and idempotent order IDs",
    ],
    hints: [
      "Nudge: Reading stock and then subtracting it in two separate statements lets two transactions pass the same check. Can you make the check part of the UPDATE itself?",
      "Approach: Use UPDATE inventory SET available_qty = available_qty - n WHERE product_id = p AND available_qty >= n and check rowCount; for multi-item orders, lock all involved rows in sorted product_id order inside one transaction and store an order_id-keyed reservation.",
      "Edge cases / pseudocode: BEGIN; SELECT product_id FROM inventory WHERE product_id = ANY(ids) ORDER BY product_id FOR UPDATE; if any available_qty < qty ROLLBACK + 409; UPDATE each row; INSERT reservation ON CONFLICT (order_id) DO NOTHING; COMMIT; expiry worker locks reservation FOR UPDATE and only releases if status='held'.",
    ],
    tests: [
      "50 concurrent reservations of 1 unit on a SKU with stock 1 produce exactly 1 success and 49 HTTP 409 responses, with available_qty = 0.",
      "Retrying the same orderId 10 times creates one reservation and decrements stock only once.",
      "A two-SKU order where one SKU is out of stock rolls back the other SKU's decrement completely.",
      "After a held reservation expires and the expiry worker runs, available_qty returns to its original value and a new order can reserve the unit.",
    ],
    playground: "inventory",
    xp: 205,
  },

  16: {
    summary: "Build an apparel shopping cart that handles variants (size and color), quantity edits, promotions, tax, and shipping using integer cents throughout. Cart math is where floating-point bugs quietly erase pennies and where guest carts must merge cleanly into logged-in accounts. The core challenge is deterministic money arithmetic and conflict-free cart merging without duplicating variant lines or exceeding stock.",
    stack: ["React", "TypeScript", "Node.js", "Redis", "PostgreSQL", "Zod"],
    architecture: [
      ["Cart API", "Maintains cart and line-item state for a session or authenticated user and validates variant IDs and quantities"],
      ["Variant & Pricing Catalog", "Looks up current price_cents and stock_qty for each (productId, size, color) variant"],
      ["Pricing Calculator", "Computes subtotal, line-level discounts, tax, and shipping in integer cents with explicit rounding"],
      ["Merge Service", "Combines a guest cart into the user cart on login by summing quantities per variant and clamping to stock"],
    ],
    dataModel: "Table carts(id UUID PK, user_id BIGINT NULL, session_id TEXT NULL, currency CHAR(3), updated_at). Table cart_items(cart_id UUID, variant_id BIGINT, qty INT CHECK (qty > 0), unit_price_cents BIGINT, PRIMARY KEY(cart_id, variant_id)). Table product_variants(id PK, product_id BIGINT, size TEXT, color TEXT, price_cents BIGINT, stock_qty INT). Table promotions(code TEXT PK, type IN ('percent','fixed'), value INT, min_subtotal_cents BIGINT, expires_at). API: GET /cart, POST /cart/items {variantId, qty}, PATCH /cart/items/:variantId {qty}, POST /cart/promo {code}, POST /cart/merge {guestSessionId}.",
    steps: [
      ["Key cart lines by variant", "Key each cart line by (cart_id, variant_id) so adding the same size/color twice increments qty instead of creating duplicate rows, and store unit_price_cents at add time for price-change transparency."],
      ["Implement integer-cent math", "Represent every price, discount, tax, and total as BIGINT cents; for a 20% discount compute Math.round(subtotalCents * discountBps / 10000) once per line with round-half-up semantics and never use floats."],
      ["Validate quantities and stock", "On add/update, check qty >= 1 and qty <= product_variants.stock_qty, delete the line when qty reaches 0, and return 409 with the available quantity when a size is sold out."],
      ["Apply promotion rules", "Verify the promo is active, not expired, and cart subtotal >= min_subtotal_cents; compute fixed discounts capped at subtotal and percent discounts in basis points to avoid fractional cents."],
      ["Compute the cart breakdown", "Return structured totals {subtotalCents, discountCents, taxableCents, taxCents, shippingCents, totalCents} with an invariant that totalCents = subtotalCents - discountCents + taxCents + shippingCents."],
      ["Implement guest-to-user merge", "On login, load both carts, sum quantities for matching variant_ids, clamp each to stock_qty, carry over promo codes with higher benefit, and delete the guest cart atomically."],
      ["Test money edge cases", "Verify a 3-item cart at 19.99 with a 15% discount sums exactly to expected cents with no 0.01 drift, and that duplicate merge lines collapse into one."],
    ],
    complexity: {
      time: "O(I) to compute all totals for I distinct cart lines in one pass, with O(1) average lookup per add/update using the (cart_id, variant_id) primary key",
      space: "O(I) for I line items in the cart plus O(V) for the variant/stock lookup map",
    },
    edgeCases: [
      "Percentage discounts on fractional cents (e.g. 15% of 1999 cents = 299.85): use integer basis points and round once at the line level with a documented half-up rule rather than accumulating float errors.",
      "Guest cart and user cart both contain the same size/color variant: merge by summing qty, clamping to available stock, and surfacing a warning if the clamp reduced quantity.",
      "A variant goes out of stock after being added: GET /cart must re-check stock and mark the line unavailable with an actionable message instead of letting checkout fail silently.",
      "Negative, zero, or non-integer quantities and expired promo codes: reject with 400/422 via schema validation and never let a discount exceed the subtotal (clamp total >= 0).",
    ],
    starter: `export function calculateTotals(items, promo, taxBps = 825, shippingCents = 799) {\n\
  let subtotalCents = 0;\n\
  let discountCents = 0;\n\
  for (const item of items) {\n\
    const lineCents = item.unitPriceCents * item.qty;\n\
    subtotalCents += lineCents;\n\
    if (promo?.type === 'percent' && subtotalCents >= promo.minSubtotalCents) {\n\
      discountCents += Math.round(lineCents * promo.value / 10000);\n\
    }\n\
  }\n\
  if (promo?.type === 'fixed' && subtotalCents >= promo.minSubtotalCents) {\n\
    discountCents = Math.min(promo.value, subtotalCents);\n\
  }\n\
  const taxableCents = subtotalCents - discountCents;\n\
  const taxCents = Math.round(taxableCents * taxBps / 10000);\n\
  const totalCents = taxableCents + taxCents + (items.length ? shippingCents : 0);\n\
  return { subtotalCents, discountCents, taxCents, shippingCents: items.length ? shippingCents : 0, totalCents };\n\
}`,
    resources: [
      "Integer minor units (cents), basis points, and round-half-up currency arithmetic",
      "Composite primary keys for cart line identity by (cart_id, variant_id)",
      "Guest-to-authenticated cart merge and stock reconciliation semantics",
    ],
    hints: [
      "Nudge: Why does 0.1 + 0.2 break checkout totals? What representation makes addition and percentage discounts exact?",
      "Approach: Store all money as integer cents, apply percent promotions using basis points with a single rounding step per line, and key cart items by (cart_id, variant_id) so merges sum quantities cleanly.",
      "Edge cases / pseudocode: lineCents = unitPriceCents * qty; discount = Math.round(lineCents * bps / 10000); taxable = subtotal - Math.min(discount, subtotal); assert total = taxable + tax + shipping; on merge group by variant_id and clamp qty to stock_qty.",
    ],
    tests: [
      "A cart with three items at 1999 cents each and a 15% percent promo produces exact expected integer-cent subtotal, discount, tax, and total.",
      "Adding the same variant twice yields one line with qty = 2, and adding qty exceeding stock returns 409 without changing the cart.",
      "Merging a guest cart and a user cart that both contain the same variant produces one line with the summed (stock-clamped) quantity.",
      "An empty cart returns all totals as 0 with zero shipping, and an expired promo code is ignored with a clear validation error.",
    ],
    playground: "cart",
    xp: 120,
  },

  17: {
    summary: "Build a currency conversion service that finds the best exchange path through a graph of currency pairs instead of relying on a single direct quote. Cross-rate routing is how trading desks and travel apps get better rates through intermediate currencies. The core challenge is modeling multiplicative rates as additive weights so shortest-path algorithms work, while detecting arbitrage cycles and respecting bid/ask spreads and differing minor-unit exponents.",
    stack: ["TypeScript", "Node.js", "React", "Graph algorithms (Bellman-Ford / Dijkstra)", "PostgreSQL", "Vitest"],
    architecture: [
      ["Rate Feed Ingest", "Loads bid/ask quotes for currency pairs into a directed weighted graph with timestamps"],
      ["Graph Builder", "Adds forward and inverse edges per pair using log(rate) weights and executable ask/bid rates"],
      ["Best-Path Finder", "Runs Bellman-Ford from the source currency to maximize the product of rates and detect negative (arbitrage) cycles"],
      ["Conversion API", "Converts minor units along the winning path with per-currency exponent handling and returns the path plus effective rate"],
    ],
    dataModel: "Table fx_rates(base_currency CHAR(3), quote_currency CHAR(3), bid NUMERIC(18,8), ask NUMERIC(18,8), rate NUMERIC(18,8), as_of TIMESTAMPTZ, PRIMARY KEY(base_currency, quote_currency, as_of)). In-memory adjacency list: Map<from, Array<{to, weight: -Math.log(executableRate), rate, pair}>>. API: GET /convert?from=USD&to=JPY&amountMinor=10000 -> {amountMinor, path: ['USD','EUR','JPY'], effectiveRate, sourceExponent, targetExponent}.",
    steps: [
      ["Model rates as a graph", "Create a directed edge for each quoted pair (and its inverse quote) whose weight is -ln(rate), so maximizing the product of rates equals minimizing the sum of edge weights."],
      ["Choose executable rates", "Decide whether you quote mid-market or executable conversion and use ask when buying the target currency and bid when selling, adding the corresponding edge weights."],
      ["Implement Bellman-Ford with path tracking", "Relax all E edges V-1 times from the source currency while storing predecessor pointers, then run one extra pass: if any edge still relaxes, an arbitrage cycle exists."],
      ["Reconstruct and apply the path", "Walk predecessors backwards from the target to build the currency path, multiply the edge rates, and convert amountMinor using ISO 4217 minor-unit exponents (JPY = 0, USD = 2, KWD = 3)."],
      ["Reject arbitrage results", "If a negative cycle is reachable between source and target, return an explicit 422 Arbitrage-Detected error rather than an unbounded 'best rate', or flag it for the ops feed."],
      ["Handle missing and stale quotes", "Filter out quotes older than a freshness threshold, report 422 No-Path when no route exists, and prefer direct quotes when the multi-hop gain is within the spread."],
      ["Test rates and precision", "Assert USD->JPY via a 2-hop path beats a deliberately poor direct quote, that USD->USD returns amount unchanged, and that rounding respects the target exponent."],
    ],
    complexity: {
      time: "O(V * E) for Bellman-Ford over V currencies and E directed rate edges (also detects negative/arbitrage cycles); switching to Dijkstra with -ln(rate) weights is O((V + E) log V) once arbitrage is ruled out",
      space: "O(V + E) for the adjacency list, distance array, and predecessor pointers",
    },
    edgeCases: [
      "An arbitrage cycle (USD -> EUR -> GBP -> USD product > 1) creates a negative cycle in -log space and makes 'best rate' unbounded: detect it in the V-th relaxation pass and reject or flag the quote set.",
      "Missing direct pair: use inverse edges from quoted pairs (EUR/USD implies USD/EUR) or route through a hub currency, and return 422 No-Path only when the graph is genuinely disconnected.",
      "Bid/ask spread means buying and selling at the same mid-rate is impossible: use executable ask/bid rates per direction instead of a single symmetric rate.",
      "Currencies with different minor-unit exponents (JPY 0 vs USD 2 vs KWD 3): scale by 10^exponent at the boundaries and round only once at the target, not at every hop.",
    ],
    starter: `export function bestConversionPath(rates, from, to) {\n\
  const dist = Object.fromEntries(rates.map(r => [r.base, Infinity])), prev = {};\n\
  const edges = rates.flatMap(r => [\n\
    { from: r.base, to: r.quote, w: -Math.log(r.ask) },\n\
    { from: r.quote, to: r.base, w: -Math.log(1 / r.bid) },\n\
  ]);\n\
  dist[from] = 0;\n\
  for (let i = 0; i < edges.length - 1; i++) for (const e of edges)\n\
    if (dist[e.from] + e.w < dist[e.to]) { dist[e.to] = dist[e.from] + e.w; prev[e.to] = e; }\n\
  for (const e of edges) if (dist[e.from] + e.w < dist[e.to]) throw new Error('Arbitrage cycle detected');\n\
  const path = [to];\n\
  for (let cur = to; cur !== from; cur = prev[cur].from) path.unshift(cur);\n\
  return { path, effectiveRate: Math.exp(-dist[to]) };\n\
}`,
    resources: [
      "Bellman-Ford shortest paths and negative-cycle (arbitrage) detection",
      "Log-transformed multiplicative weights: -ln(a*b) = -ln(a) + -ln(b)",
      "ISO 4217 currency minor-unit exponents and FX bid/ask spread conventions",
    ],
    hints: [
      "Nudge: Multiplying rates along a path is not something Dijkstra or Bellman-Ford natively minimizes. What mathematical transform turns products into sums?",
      "Approach: Take -ln(rate) as the edge weight, run Bellman-Ford to find the minimum-weight path from source to target, check the extra pass for negative cycles (arbitrage), and reconstruct the path via predecessor pointers.",
      "Edge cases / pseudocode: dist[from]=0; repeat V-1 times: for each edge (u,v,rate): if dist[u] - log(rate) < dist[v] update dist and prev[v]; extra pass -> if relaxable throw arbitrage; if dist[to] === Infinity return No-Path; convert with 10^(expTarget - expSource).",
    ],
    tests: [
      "With USD/EUR = 0.90 and EUR/JPY = 150 and a poor direct USD/JPY = 120, converting 100 USD selects the USD -> EUR -> JPY path and yields the higher JPY amount.",
      "A deliberate arbitrage cycle (rates whose product exceeds 1) is detected and returns an arbitrage error instead of an infinite amount.",
      "Converting from a currency back to itself returns the exact input amount with a single-element path.",
      "Converting 1000 USD minor units (10.00 USD) to JPY (0 decimals) returns an integer yen amount using the correct exponents, and an unreachable currency returns 422 No-Path.",
    ],
    playground: "graph",
    xp: 110,
  },

  18: {
    summary: "Debug a payment validation service that accepts bad card numbers, mis judges expiry dates, and uses unsafe regular expressions vulnerable to ReDoS. This validator is the boundary before tokenization, so malformed input must be rejected cleanly without leaking PAN or CVV into logs. The core challenge is implementing Luhn, brand-specific IIN/CVV rules, expiry windows, and integer-cent amount checks with linear-time, predictable behavior.",
    stack: ["TypeScript", "Node.js", "Express", "Zod", "Jest", "Supertest"],
    architecture: [
      ["Validation API", "Accepts raw payment fields over TLS, strips formatting characters, and never persists or logs PAN/CVV"],
      ["Normalizer & Brand Detector", "Removes spaces and dashes, validates digit length, and resolves card brand from IIN/BIN prefixes"],
      ["Rule Engine", "Runs Luhn checksum, brand-specific length/CVV rules, expiry month/year window, and amount/currency exponent checks"],
      ["Tokenization Boundary", "Forwards only a transient token plus last4 and brand to downstream payment processing"],
    ],
    dataModel: "Request schema: {cardNumber: string, expMonth: int 1..12, expYear: int, cvv: string, amountMinor: int > 0, currency: 'USD'|'EUR'|'JPY'|...}. Response: {valid: boolean, brand, last4, errors: [{field, code, message}]}. Persisted table payment_methods(id PK, customer_id, brand, last4, exp_month, exp_year, tokenized_ref, created_at) — no PAN or CVV columns. POST /payments/validate returns 200 with validation errors or 422 for schema-level failures.",
    steps: [
      ["Reproduce the validation failures", "Write tests showing that a Luhn-invalid number passes, a card expired last month is accepted, '19.99' is treated as 19.99 minor units, and a nested-quantifier regex hangs on adversarial input."],
      ["Normalize input safely", "Strip spaces and hyphens from cardNumber, enforce a digit-only string of 12-19 digits, and parse amountMinor strictly as a positive integer so floats and strings are rejected."],
      ["Implement Luhn checksum", "Walk digits from right to left, double every second digit, subtract 9 when the product exceeds 9, and require total % 10 === 0; keep the full digit string because leading zeros matter for length checks."],
      ["Add brand-specific rules", "Detect Visa (4, 13/16/19 digits), Mastercard (51-55 or 2221-2720, 16 digits), Amex (34/37, 15 digits, 4-digit CID), and validate CVV length and expiry against the last day of the expiry month in the cardholder's timezone."],
      ["Validate money and currency", "Check amountMinor bounds (e.g. 50..99,999,999) and currency support; reject negative, zero, NaN, and non-integer amounts before any downstream call."],
      ["Eliminate ReDoS risk", "Replace nested-quantifier patterns like (a+)+ with anchored linear checks (e.g. /^[0-9]{12,19}$/) and hand-written state machines for reference formats, capping input length early."],
      ["Enforce PCI boundaries", "Return only brand and last4, mask PAN in any error message, and add logging middleware that redacts cardNumber and cvv fields from request bodies."],
    ],
    complexity: {
      time: "O(L) for an L-digit card number (single right-to-left Luhn pass plus anchored brand prefix checks), O(1) for expiry and integer-cent amount validation",
      space: "O(1) additional space beyond the normalized input string and the error list",
    },
    edgeCases: [
      "Card number with spaces or dashes and leading zeros: strip separators before Luhn but validate the resulting digit length, since dropping leading zeros can hide an invalid length.",
      "Luhn-valid number with wrong brand/CVV length or expired last month: Luhn is only a checksum, so brand rules, CVV length, and expiry <= current month must all be enforced independently.",
      "Amount passed as float 19.99 or string '100': reject with a field-level error requiring positive integer minor units, preventing silent 100x or rounding mistakes.",
      "ReDoS from unanchored nested quantifiers: reject inputs over a fixed max length and use anchored linear regexes or manual character scans for all field formats.",
    ],
    starter: `export function luhnValid(digits) {\n\
  let sum = 0, double = false;\n\
  for (let i = digits.length - 1; i >= 0; i--) {\n\
    let d = digits.charCodeAt(i) - 48;\n\
    if (d < 0 || d > 9) return false;\n\
    if (double) { d *= 2; if (d > 9) d -= 9; }\n\
    sum += d; double = !double;\n\
  }\n\
  return sum % 10 === 0;\n\
}\n\
export function validatePayment(input, now = new Date()) {\n\
  const errors = [], digits = String(input.cardNumber || '').replace(/[ -]/g, '');\n\
  const brand = /^4/.test(digits) ? 'visa' : /^3[47]/.test(digits) ? 'amex' : /^5[1-5]/.test(digits) ? 'mastercard' : null;\n\
  if (!/^[0-9]{12,19}$/.test(digits) || !luhnValid(digits)) errors.push({ field: 'cardNumber', code: 'INVALID_LUHN' });\n\
  const exp = new Date(Date.UTC(2000 + Number(input.expYear), Number(input.expMonth), 0, 23, 59, 59));\n\
  if (!(input.expMonth >= 1 && input.expMonth <= 12) || exp < now) errors.push({ field: 'expiry', code: 'EXPIRED' });\n\
  if (!new RegExp('^[0-9]{' + (brand === 'amex' ? 4 : 3) + '}$').test(String(input.cvv || ''))) errors.push({ field: 'cvv', code: 'INVALID_CVV' });\n\
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) errors.push({ field: 'amountMinor', code: 'INVALID_AMOUNT' });\n\
  return { valid: errors.length === 0, brand, last4: digits.slice(-4), errors };\n\
}`,
    resources: [
      "Luhn algorithm (ISO/IEC 7812-1) and card IIN/BIN brand ranges",
      "PCI DSS requirements on storing and logging PAN/CVV",
      "ReDoS-safe regular expressions and linear-time input validation",
    ],
    hints: [
      "Nudge: A checksum catches typos, not validity. What separate checks must pass besides Luhn before you can trust a card payload?",
      "Approach: Strip separators into a digit string, run a single right-to-left Luhn pass, resolve brand by IIN prefix to pick CVV length and allowed card length, check expiry against the last day of the month, and validate amount as a positive integer in minor units.",
      "Edge cases / pseudocode: sum = 0; double = false; for i from end: d = digit; if double d = d*2 - (d>9?9:0); sum += d; double = !double; valid = sum % 10 === 0; expiryEnd = lastDayOfMonth(expYear, expMonth); reject if expiryEnd < now; use anchored linear regexes only.",
    ],
    tests: [
      "Known valid test PANs (e.g. 4242 4242 4242 4242 and 378282246310005) pass Luhn and detect Visa / Amex correctly, while a single-digit alteration fails.",
      "A card expiring in the current month is valid, whereas one expiring in the previous month returns an EXPIRED error.",
      "Amex requires a 4-digit CID while Visa requires 3 digits, and a mismatched CVV length is rejected.",
      "amountMinor = 19.99, -100, or '500' is rejected, and no response or log entry contains the full card number or CVV.",
    ],
    playground: "validation",
    xp: 125,
  },

  19: {
    summary: "Build a transactions list with multi-field filtering, stable sorting, and cursor-based pagination for an account activity screen. Every banking and fintech dashboard needs this, and naive OFFSET pagination breaks visibly when new transactions arrive while a user scrolls. The core challenge is designing composite indexes and opaque cursors that make deep pages fast and keep ordering deterministic even when many rows share the same timestamp.",
    stack: ["React", "TypeScript", "Node.js", "PostgreSQL", "TanStack Table", "TanStack Query"],
    architecture: [
      ["Transactions API", "Parses filter, sort, and cursor parameters and enforces account ownership before querying"],
      ["PostgreSQL Index Layer", "Uses composite B-tree indexes matching (account_id, posted_at DESC, id DESC) and status/type variants for keyset seeks"],
      ["Cursor Codec", "Encodes and signs the last row's sort tuple as an opaque base64url token and rejects tampered or stale cursors"],
      ["Virtualized List UI", "Renders paged rows via TanStack Query infinite loading with summary totals for the active filter"],
    ],
    dataModel: "Table transactions(id BIGSERIAL PK, account_id BIGINT NOT NULL, amount_cents BIGINT NOT NULL, currency CHAR(3), type TEXT, status TEXT, merchant TEXT, posted_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ). Indexes: (account_id, posted_at DESC, id DESC), (account_id, status, posted_at DESC, id DESC), (account_id, posted_at DESC, id DESC) INCLUDE (amount_cents, type). API: GET /transactions?limit=50&sort=posted_at:desc&status=settled&type=debit&from=...&to=...&cursor=... -> {items, nextCursor, summary: {count, totalCents}}.",
    steps: [
      ["Define deterministic sort keys", "Always append id as the final tiebreaker in every sort order so transactions sharing a posted_at timestamp have a total, unambiguous ordering across pages."],
      ["Create aligned composite indexes", "Add indexes whose column order matches the most common (account_id, posted_at DESC, id DESC) query and a filtered variant for status/type, avoiding a full table sort for deep pages."],
      ["Implement keyset pagination", "Build WHERE (posted_at, id) < ($cursorPostedAt, $cursorId) for descending order (or the appropriate comparison tuple for ascending) with LIMIT limit + 1 to compute nextCursor without a COUNT query per page."],
      ["Encode opaque cursors", "Serialize {sortKey, filterHash, lastPostedAt, lastId} to base64url with an HMAC signature; on decode, reject mismatched filterHash or invalid signature with 400 Invalid-Cursor."],
      ["Apply filters before the cursor", "Validate date range, status, type, and merchant search parameters with a schema, and apply them identically to both the page query and the summary aggregate so totals match the visible filter."],
      ["Wire infinite scroll UI", "Use TanStack Query useInfiniteQuery keyed by all filter + sort params, append pages by transaction id, and dedupe rows defensively in case of refetch overlap."],
      ["Test pagination under insertion", "Insert a new transaction midway through paging and assert that no previously seen row is duplicated or skipped, unlike OFFSET pagination."],
    ],
    complexity: {
      time: "O(log T + k) to fetch k rows via a composite B-tree index keyset seek, compared with O(offset + k) for OFFSET pagination; computing the filtered summary is O(T_f) over T_f matching rows",
      space: "O(k) for one page of k rows plus O(1) for the encoded cursor token",
    },
    edgeCases: [
      "New transactions inserted while a user pages through results shift OFFSET windows and cause duplicates or gaps: keyset cursors anchored to (posted_at, id) keep subsequent pages stable.",
      "Many transactions share the same posted_at (batch settlement): without the id tiebreaker, rows at the page boundary can be skipped or repeated.",
      "A cursor from one filter/sort reused with different parameters produces incoherent ordering: bind a hash of the filter+sort into the signed cursor and reject mismatches with 400.",
      "Very large date ranges or unindexed merchant search degrade to sequential scans: constrain maximum range, use full-text/trigram indexes for merchant search, and verify query plans with EXPLAIN ANALYZE.",
    ],
    starter: `export function buildCursorQuery({ accountId, limit, cursor, filters }) {\n\
  const params = [accountId], where = ['account_id = $1'];\n\
  if (filters.status) { params.push(filters.status); where.push('status = $' + params.length); }\n\
  if (cursor) {\n\
    params.push(cursor.postedAt, cursor.id);\n\
    where.push('(posted_at, id) < ($' + (params.length - 1) + ', $' + params.length + ')');\n\
  }\n\
  params.push(limit + 1);\n\
  return {\n\
    sql: 'SELECT id, amount_cents, type, status, merchant, posted_at FROM transactions ' +\n\
         'WHERE ' + where.join(' AND ') + ' ORDER BY posted_at DESC, id DESC LIMIT $' + params.length,\n\
    params,\n\
  };\n\
}\n\
export function nextCursor(rows, limit) {\n\
  if (rows.length <= limit) return null;\n\
  const last = rows[limit - 1];\n\
  return encodeSignedCursor({ postedAt: last.posted_at, id: last.id });\n\
}`,
    resources: [
      "Keyset (cursor) pagination vs OFFSET and row-value comparison tuples in PostgreSQL",
      "Composite B-tree index design and EXPLAIN ANALYZE verification",
      "Opaque signed cursor tokens and stable sorting with deterministic tiebreakers",
    ],
    hints: [
      "Nudge: If a new transaction is inserted while someone is on page 2 of an OFFSET query, what happens to the rows on page 3? Which pagination anchor is immune to that?",
      "Approach: Sort by (posted_at DESC, id DESC), store the last row's tuple in a signed base64url cursor, use a row-value predicate (posted_at, id) < ($ts, $id), and fetch limit + 1 rows to detect whether a next page exists.",
      "Edge cases / pseudocode: bind filterHash into the cursor; on decode reject signature/filter mismatch; always include id as tiebreaker; index (account_id, posted_at DESC, id DESC); run the summary aggregate with the identical WHERE clause.",
    ],
    tests: [
      "Paging through 120 transactions with limit 50 yields 3 pages of 50/50/20 unique rows in strictly descending (posted_at, id) order.",
      "Inserting a brand-new transaction after page 1 does not duplicate or omit any row on pages 2 and 3.",
      "A tampered cursor or a cursor generated with different filters returns HTTP 400 Invalid-Cursor.",
      "Combined status + type + date-range filters produce the same rows in the page list and matching count/totalCents in the summary.",
    ],
    playground: "sort-paginate",
    xp: 115,
  },

  20: {
    summary: "Build a shipping cost estimator that picks the cheapest eligible carrier rate for a parcel based on weight, destination zone, package dimensions, and promotional rules. Checkout depends on accurate, explainable quotes that do not overcharge or accidentally apply conflicting discounts. The core challenge is computing chargeable weight and evaluating rule precedence and exclusivity deterministically with greedy selection.",
    stack: ["TypeScript", "Node.js", "React", "PostgreSQL", "Zod", "Vitest"],
    architecture: [
      ["Quote API", "Validates destination postal code, package dimensions, actual weight, and cart subtotal"],
      ["Zone & Rate Resolver", "Maps the postal prefix to a shipping zone and expands tiered carrier rate tables into eligible options"],
      ["Rule Evaluator", "Applies promotional and restriction rules in explicit priority order with mutual-exclusion groups"],
      ["Option Ranker", "Greedily selects the lowest final cost among eligible options and returns a breakdown of base, weight, handling, and discounts"],
    ],
    dataModel: "Table zones(id PK, name TEXT, postal_prefixes TEXT[]). Table shipping_rates(id PK, carrier TEXT, zone_id INT, min_weight_g INT, max_weight_g INT, base_cents INT, per_kg_cents INT, handling_cents INT, est_days INT) with half-open weight tiers [min_weight_g, max_weight_g). Table shipping_rules(id PK, priority INT, condition JSONB, action IN ('free','discount_bps','fixed_discount','exclude'), carrier TEXT NULL, exclusive_group TEXT NULL, active BOOLEAN). Table shipments(id PK, destination_zip TEXT, weight_g INT, length_cm INT, width_cm INT, height_cm INT, subtotal_cents BIGINT). API: POST /shipping/quote -> {selected, options, breakdown, warnings}.",
    steps: [
      ["Resolve zone and chargeable weight", "Match the destination postal prefix to a zone, compute volumetric weight as length_cm * width_cm * height_cm / carrier_divisor, and use max(actual_weight_g, volumetric_weight_g) as chargeable weight."],
      ["Expand eligible rate tiers", "Select all active rates for the zone whose [min_weight_g, max_weight_g) tier contains the chargeable weight, and compute base_cents + ceil(chargeable_kg * per_kg_cents) + handling_cents for each."],
      ["Define rule precedence", "Sort active shipping_rules by ascending priority number, evaluate each rule's conditions (subtotal threshold, zone, carrier, customer tier), and mark rules with the same exclusive_group so only the highest-priority winner applies."],
      ["Apply overrides and exclusions", "Apply 'free' as cost 0, 'discount_bps' or 'fixed_discount' clamped so cost never goes negative, and 'exclude' to remove a carrier from the eligible option set; record which rule produced each final price."],
      ["Greedily pick the best option", "Sort remaining options by final cost ascending, then estimated delivery days ascending, then carrier name for deterministic tie-breaking, and return the winner with its full cost breakdown."],
      ["Guard invalid and unshippable parcels", "Reject non-positive dimensions or weight, flag packages above the carrier's max weight/size as unshippable, and return either a fallback zone quote or 422 Unknown-Zone for unmapped postal codes."],
      ["Test boundary and conflict cases", "Verify exact tier boundaries, dimensional-weight dominance on light-but-bulky boxes, and that two competing free-shipping promos in one exclusivity group never stack."],
    ],
    complexity: {
      time: "O(R + U + R log R) to expand R rate tiers, evaluate U active rules, and sort eligible options greedily; zone lookup via prefix index is O(Z) for Z zones (or O(log Z) with a prefix trie)",
      space: "O(R + U) for the rate table, active rules, and expanded quote options, plus O(1) working space per calculation",
    },
    edgeCases: [
      "A light but oversized box (e.g. 1 kg of foam in a large carton): chargeable weight uses max(actual, dimensional) so the quote reflects the space the parcel occupies rather than scale weight.",
      "Two competing promotions ('free shipping over $50' and '20% off shipping'): explicit priority and exclusive_group ensure the higher-priority rule wins instead of last-write-wins or stacking.",
      "Postal code outside all configured zones: return a clear 422 Unknown-Zone or fall back to a configured default zone, rather than silently charging the cheapest domestic rate.",
      "Weight exactly on a tier boundary (e.g. 1000 g with tiers [0,1000) and [1000,2000)): half-open intervals [min, max) assign the parcel to exactly one tier with no gap or double-charge.",
    ],
    starter: `export function quoteShipping(parcel, zone, rates, rules) {\n\
  const volumetricG = Math.round(parcel.lengthCm * parcel.widthCm * parcel.heightCm / 5000) * 1000;\n\
  const chargeableG = Math.max(parcel.weightG, volumetricG);\n\
  const options = rates.filter(r => r.zoneId === zone.id && chargeableG >= r.minWeightG && chargeableG < r.maxWeightG)\n\
    .map(r => ({ carrier: r.carrier, estDays: r.estDays,\n\
      baseCents: r.baseCents + Math.ceil((chargeableG / 1000) * r.perKgCents) + r.handlingCents, appliedRule: null }));\n\
  const usedGroups = new Set();\n\
  for (const rule of [...rules].sort((a, b) => a.priority - b.priority)) {\n\
    if (rule.exclusiveGroup && usedGroups.has(rule.exclusiveGroup)) continue;\n\
    for (const opt of options) if (rule.action === 'free' && parcel.subtotalCents >= rule.minSubtotalCents) {\n\
      opt.baseCents = 0; opt.appliedRule = rule.id;\n\
      if (rule.exclusiveGroup) usedGroups.add(rule.exclusiveGroup);\n\
    }\n\
  }\n\
  options.sort((a, b) => a.baseCents - b.baseCents || a.estDays - b.estDays);\n\
  return { chargeableG, selected: options[0] || null, options };\n\
}`,
    resources: [
      "Greedy rule evaluation with explicit precedence and mutual-exclusion groups",
      "Dimensional (volumetric) weight formulas used by parcel carriers",
      "Half-open intervals [min, max) for non-overlapping weight tier boundaries",
    ],
    hints: [
      "Nudge: A scale weighing 1 kg does not tell you how much shelf space a huge box uses. Which carrier concept combines actual and dimensional weight?",
      "Approach: Compute chargeable weight = max(actual, L*W*H/divisor), expand all rate rows whose half-open tier contains it, evaluate rules in ascending priority with exclusive groups, then greedily pick the lowest final cost with deterministic tie-breakers.",
      "Edge cases / pseudocode: volG = round(L*W*H/divisor)*1000; chargeable = max(weightG, volG); eligible = rates.filter(chargeable >= min && chargeable < max); for rule in sorted(rules, priority): if exclusiveGroup already used skip; apply free/discount/exclude clamped >= 0; options.sort(cost, estDays, carrier).",
    ],
    tests: [
      "A 1 kg parcel whose dimensions produce 5 kg volumetric weight is quoted using 5 kg chargeable weight.",
      "A parcel weighing exactly 1000 g matches only the [1000, 2000) tier and is never double-charged across adjacent tiers.",
      "Two conflicting free-shipping promotions in the same exclusive_group result in only the higher-priority rule applying.",
      "An unmapped postal code returns 422 Unknown-Zone and an oversized parcel is flagged unshippable with a clear reason.",
    ],
    playground: "shipping",
    xp: 105,
  },
};

export default guides;
