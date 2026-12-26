// BuildLab project build guides — Part 5 (projects 82-90).

const guides = {
  82: {
    summary: "Build the authentication core behind a modern web API: a login endpoint that issues a short-lived signed JWT access token plus a long-lived opaque refresh token, then rotates that refresh token on every use and revokes the whole session family if an old token is replayed. This is the session model used by banks, SaaS dashboards, and OAuth providers, and it tests whether you understand why refresh tokens must be stored hashed and rotated. The core challenge is making rotation and reuse detection atomic under concurrent requests while keeping access-token verification stateless.",
    stack: ["TypeScript", "Node.js", "Fastify", "PostgreSQL", "Redis", "jose"],
    architecture: [
      ["Auth API (Fastify)", "Validates credentials and refresh cookies, rate-limits by IP and account, and returns JSON access tokens while setting the refresh token only as a Secure HttpOnly cookie."],
      ["Token Issuer", "Signs 10-minute ES256 JWTs containing sub, sid, fam, jti, iss, aud and exp, and mints 256-bit random refresh tokens whose SHA-256 digests are the only form stored server-side."],
      ["Session & Refresh Store", "PostgreSQL tables sessions and refresh_tokens hold each token family; row locks and conditional updates make rotation, revocation and reuse detection transactional."],
      ["Reuse Detector", "When a refresh token arrives already marked used_at, revokes its session family, clears the cookie, writes an audit event, and forces re-authentication."],
      ["JWKS & Resource Middleware", "Serves public signing keys at /.well-known/jwks.json, accepts only allowlisted algorithms, verifies issuer/audience/expiry, and checks a Redis jti denylist after logout."]
    ],
    dataModel: "users(id uuid PK, email citext UNIQUE, password_hash text, created_at timestamptz); sessions(id uuid PK, user_id uuid FK, family_id uuid NOT NULL, user_agent text, ip inet, created_at, last_used_at, revoked_at timestamptz NULL, expires_at timestamptz); refresh_tokens(id uuid PK, session_id uuid FK REFERENCES sessions(id), token_hash bytea UNIQUE NOT NULL, parent_id uuid NULL, issued_at timestamptz, expires_at timestamptz, used_at timestamptz NULL, replaced_by uuid NULL); signing_keys(kid text PK, alg text, public_jwk jsonb, private_key_ref text, not_after timestamptz); audit_events(id bigserial PK, user_id uuid, session_id uuid, event text, ip inet, created_at timestamptz). Redis key jwt:denied:{jti} = '1' with TTL equal to the access token's remaining lifetime. Endpoints: POST /auth/login {email,password}; POST /auth/refresh (cookie only) -> {access_token, token_type:'Bearer', expires_in:600}; POST /auth/logout; GET /.well-known/jwks.json. Refresh cookie: __Host-refresh=<opaque>; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000, read only by the /auth/refresh and /auth/logout handlers.",
    steps: [
      ["Model sessions and families", "Create users, sessions and refresh_tokens tables, giving every login a family_id so all rotated descendants can be revoked together. Store each refresh token as a UNIQUE token_hash with parent_id, expires_at and nullable used_at/replaced_by fields."],
      ["Authenticate login securely", "Look up the email, verify the password against an Argon2id hash with a per-user salt, and return the same generic 401 for unknown email and bad password. On success mint a session and the first token pair, and rate-limit attempts by IP and email in Redis before hashing so credential stuffing cannot exhaust CPU."],
      ["Mint JWT and refresh pair", "Sign the access JWT with ES256 using the key selected by kid and include sub, sid, fam, jti (random UUID), iss, aud, iat and an exp roughly 10 minutes out. Generate the refresh token from at least 32 random bytes encoded as base64url, send it to the client, and persist only SHA-256(refresh) so a database dump cannot be replayed."],
      ["Deliver refresh safely", "Set the refresh token in a __Host-refresh cookie with HttpOnly, Secure, SameSite=Strict and Path=/ so JavaScript cannot read it and only the auth handlers act on it. Keep it out of JSON and localStorage, require a same-origin Origin check or CSRF token on refresh and logout, and never accept a refresh token from a request body."],
      ["Rotate atomically and detect reuse", "In one transaction SELECT the token row FOR UPDATE, confirm it is unexpired and its session is not revoked, then mark used_at, set replaced_by, and insert a successor with parent_id = old.id. If the presented token already has used_at, revoke the entire sessions family, commit the audit event, and return 401 invalid_grant."],
      ["Handle concurrent refresh and key rollover", "Two tabs refreshing at once serialize on the row lock: the first rotates, while a used token seen within a 5-second grace window can return 409 refresh_in_progress without revoking so the losing tab retries with the new cookie; any older replay revokes the family. Publish overlapping ES256 keys through JWKS, rotate before not_after, verify only allowlisted alg values plus iss, aud, exp and nbf, and check jwt:denied:{jti} for logged-out access tokens."],
      ["Revoke cleanly and test abuse", "Logout revokes the session, revokes its unexpired refresh tokens, adds the current jti to Redis until exp, and clears the cookie. Add integration tests for replay, expiry, concurrent refresh, key rollover and logout, and write an audit row for every login, rotation, failed refresh and family revocation."]
    ],
    complexity: {
      time: "O(1) indexed work per login or refresh, plus one deliberately expensive Argon2id verification at login (tunable to about 100-300 ms). Refresh rotation is one unique-index lookup and a constant number of row updates in a transaction; JWT verification is O(1) over a fixed-size token.",
      space: "O(1) state per active session and O(T) refresh_tokens rows for T rotations, because used tokens remain as tombstones for reuse detection until expiry. Access-token verification is stateless, with Redis holding only one optional denylist entry per logged-out, unexpired access token."
    },
    edgeCases: [
      "Concurrent refresh from two tabs or a retried request: the row lock makes one request win; treat a used token seen within a 5-second grace window as 409 refresh_in_progress instead of an attack, then revoke the family for any replay after that window.",
      "Expired, revoked or unknown refresh token: always return 401 invalid_grant and clear the cookie without revealing whether the session exists, and never rotate an expired token even if its row has not been cleaned up yet.",
      "Logout must invalidate more than the refresh token: revoke the session and add the access JWT's jti to Redis until exp, because an access token stays cryptographically valid for up to 10 minutes after logout.",
      "Cookie and credential attacks: use the __Host- prefix with Secure, HttpOnly, SameSite=Strict and Path=/ plus an Origin check on refresh to block CSRF, never store refresh tokens in localStorage, and never log raw tokens, cookies or passwords."
    ],
    starter: `// Rotate inside one transaction; a replayed token revokes the session family.
import { createHash, randomBytes } from "node:crypto";
const hashToken = (raw) => createHash("sha256").update(raw).digest();
export async function rotateRefresh(pool, rawToken) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [old] } = await client.query(
      "SELECT id, session_id, used_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE", [hashToken(rawToken)]);
    if (!old) { await client.query("ROLLBACK"); return null; }
    if (old.used_at) {
      await client.query("UPDATE sessions SET revoked_at = now() WHERE id = $1", [old.session_id]);
      await client.query("COMMIT"); return null; // reuse: revoke the family
    }
    const next = randomBytes(32).toString("base64url");
    await client.query("UPDATE refresh_tokens SET used_at = now() WHERE id = $1", [old.id]);
    await client.query("INSERT INTO refresh_tokens (session_id, token_hash, parent_id, expires_at) VALUES ($1, $2, $3, now() + interval '30 days')", [old.session_id, hashToken(next), old.id]);
    await client.query("COMMIT"); return next;
  } catch (err) { await client.query("ROLLBACK"); throw err; } finally { client.release(); }
}`,
    resources: [
      "RFC 9700: OAuth 2.0 Security Best Current Practice (refresh token rotation and replay detection)",
      "RFC 7519 (JWT) and RFC 7517 (JSON Web Key / JWKS) plus RFC 8725 JWT Best Current Practices",
      "OWASP Session Management Cheat Sheet and RFC 9106 (Argon2 memory-hard password hashing)"
    ],
    hints: [
      "Nudge: The database must be able to reject a refresh token that was already exchanged. What do you store instead of the raw token, and what state marks a token as spent?",
      "Approach: Generate a 32-byte random refresh token, store only its SHA-256 digest, and rotate inside one transaction using SELECT ... FOR UPDATE. Mark the old row used_at, insert a child token, and keep the session id as the shared family identifier.",
      "Edge cases / pseudocode: SELECT id, session_id, used_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE; if missing or expired return 401; if used_at is set revoke sessions.revoked_at and all sibling tokens then return 401; otherwise UPDATE used_at = now(), INSERT successor with parent_id, COMMIT, set __Host-refresh cookie and return a fresh 10-minute JWT."
    ],
    tests: [
      "Logging in returns a JWT with sub, sid, fam, jti, iss, aud and exp around 600 seconds, and sets __Host-refresh with HttpOnly, Secure, SameSite=Strict and Path=/ while no refresh token appears in the JSON body.",
      "Refreshing once returns a new access token and a different refresh token, marks the old row used_at, and replaying the old token afterwards returns 401 and revokes the session so the newest refresh token also fails.",
      "Two simultaneous refresh requests with the same token leave the session with exactly one successor row, and neither request creates two live token families.",
      "A JWT signed with an unlisted algorithm, wrong audience or expired exp is rejected with 401, and a logged-out access token is rejected once its jti is added to Redis for the remaining TTL."
    ],
    playground: "auth-tokens",
    xp: 170,
    topics: ["Hash", "String"]
  },

  83: {
    summary: "Build a multi-tenant authorization engine that answers \"can this user do this action in this workspace?\" using role inheritance, segment-aware wildcards and hard tenant isolation. RBAC engines sit inside every B2B product, and getting inheritance, explicit denies and cache invalidation right is what separates a toy permission check from production IAM. The core challenge is resolving permissions through a mutable role DAG in a bounded number of steps while guaranteeing one tenant can never exercise another tenant's role assignment.",
    stack: ["TypeScript", "Node.js", "Fastify", "PostgreSQL", "Redis", "Vitest"],
    architecture: [
      ["Policy API (Fastify)", "Exposes POST /v1/authorize {action, resource} and batch checks; takes userId from the verified session, never from the request body, and rejects callers without an active membership."],
      ["Membership & Binding Store", "Loads the user's tenant-scoped role bindings from PostgreSQL, filtering expired assignments and optional resource scopes such as a single project."],
      ["Role Graph Resolver", "Loads the tenant's role inheritance DAG plus shared system roles, traverses ancestors with cycle-safe DFS, and memoizes each role's effective allow/deny permissions."],
      ["Decision Engine", "Matches action patterns per colon segment, applies explicit-deny-overrides-allow, and defaults to deny when nothing matches."],
      ["Policy Cache & Versioner", "Caches effective permission sets in Redis under a key containing tenants.policy_version; any role, edge, permission or binding change increments the version."]
    ],
    dataModel: "tenants(id uuid PK, slug text UNIQUE, policy_version bigint DEFAULT 1); users(id uuid PK, email citext UNIQUE); memberships(tenant_id uuid, user_id uuid, status text CHECK (status IN ('active','suspended')), PRIMARY KEY (tenant_id, user_id)); roles(id uuid PK, tenant_id uuid NULL REFERENCES tenants(id), key text NOT NULL, name text, UNIQUE NULLS NOT DISTINCT (tenant_id, key)); role_edges(role_id uuid REFERENCES roles(id), inherits_from uuid REFERENCES roles(id), PRIMARY KEY (role_id, inherits_from), CHECK (role_id <> inherits_from)); role_permissions(role_id uuid REFERENCES roles(id), effect text CHECK (effect IN ('allow','deny')), action_pattern text NOT NULL, PRIMARY KEY (role_id, effect, action_pattern)); user_role_bindings(tenant_id uuid, user_id uuid, role_id uuid REFERENCES roles(id), resource_type text NULL, resource_id uuid NULL, granted_by uuid, expires_at timestamptz NULL, PRIMARY KEY (tenant_id, user_id, role_id, resource_type, resource_id)). Action syntax: colon-separated segments such as project:read or billing:invoices:approve; pattern '*' matches one segment, '**' matches zero or more trailing segments. API: POST /v1/authorize {action, resource:{type,id}} -> {allowed, reason, matched_role}; POST /v1/authorize/batch {checks:[...]}. Redis key rbac:v{policy_version}:{tenantId}:{userId}. Graph: role_edges(role_id -> inherits_from).",
    steps: [
      ["Define roles as a DAG", "Store role inheritance in role_edges where role_id inherits every permission of inherits_from, and keep system templates under tenant_id NULL. Before inserting an edge, run a DFS from inherits_from to role_id and reject with 422 if role_id is already reachable, which prevents cycles including self-edges."],
      ["Model scoped bindings", "Attach every user_role_bindings row to a tenant_id and optionally to one resource (resource_type='project', resource_id=uuid) so a user can be project admin on one project without holding tenant-wide power. Exclude suspended memberships and rows with expires_at <= now() at query time, and bump tenants.policy_version in the same transaction as every write."],
      ["Resolve effective permissions", "For a check, load the tenant graph and the user's active bindings for that tenant, keeping bindings that are global or match the exact resource type and id. Traverse inherits_from with an explicit stack and a visited set, deduplicating shared ancestors; a cycle guard must skip already-seen nodes so legacy bad data cannot loop forever."],
      ["Match patterns and decide", "Split pattern and action on ':', let '*' match exactly one segment and '**' match any remaining suffix, then apply deny-overrides: any matching deny from any reachable role returns {allowed:false, reason:'explicit_deny'}; otherwise any matching allow returns true; otherwise default deny. Record the winning role id and matched pattern for debugging without leaking other tenants' role names."],
      ["Enforce tenant isolation", "Always derive tenantId and userId from the authenticated principal, verify an active membership for that tenant, and resolve the target resource with WHERE id = $1 AND tenant_id = $2 before evaluating permissions. Return 404 for resources outside the tenant and never fall back to a global role when a tenant-scoped binding is missing."],
      ["Cache with versioned keys", "Cache the user's effective permission list as rbac:v{policy_version}:{tenantId}:{userId} with a short TTL, and let every mutation to roles, role_edges, role_permissions, bindings or memberships increment tenants.policy_version inside its transaction. Versioned keys make stale entries unreachable immediately without scanning or deleting Redis keys."],
      ["Expose batch checks and audit", "Add POST /v1/authorize/batch that groups checks by tenant and reuses the resolved graph so a UI rendering 50 buttons does not traverse the DAG 50 times. Emit structured decision logs with request id, tenant, user, action, resource, version and outcome, and test wildcard precedence, expiry, scope and cross-tenant attacks."]
    ],
    complexity: {
      time: "O(R + E + P * S * A) per uncached check: DFS visits each reachable role R and inheritance edge E once (memoized across shared ancestors), then scans P permission patterns, each matched in O(S * A) segment work against an action with S pattern segments and A action segments. A cached check costs O(B) to intersect the user's B bindings; cycle validation on edge creation is one O(R + E) reachability search.",
      space: "O(R + E + P) for the tenant role DAG and permission lists, plus O(H) recursion/stack depth for H hierarchy levels. Memoized effective sets hold O(R * P) patterns worst case, and Redis caches O(U * K) permission lists for U active users with K effective permissions."
    },
    edgeCases: [
      "Cross-tenant ID spoofing: a request passes another workspace's projectId or tenantId; always derive the tenant from the authenticated session, verify active membership, and load the resource with tenant_id in the WHERE clause so foreign resources return 404, never 'allowed'.",
      "Inheritance cycles and self-inheritance: adding A inherits B when B already reaches A would make DFS loop; check reachability before commit, reject with 422, and keep a visited set in the resolver so pre-existing bad edges are skipped safely.",
      "Explicit deny versus broad allow: a user with project:* from one role and project:delete from a deny rule on another role must be denied even though the allow is broader; evaluate all reachable roles before returning any allow.",
      "Stale or expired authorization: revoking a role, suspending a membership or passing expires_at must take effect on the next request; bump policy_version in the same transaction and include version in the cache key rather than relying on TTL expiry."
    ],
    starter: `// Deny-overrides RBAC: walk inherited roles once, allow only on an explicit matching allow.
export function can({ graph, bindings, action, resource }) {
  const active = bindings.filter((b) => b.tenantId === resource.tenantId &&
    (!b.resourceId || (b.resourceType === resource.type && b.resourceId === resource.id)));
  if (active.length === 0) return false; // default deny
  const stack = active.map((b) => b.roleId);
  const seen = new Set(); let allowed = false;
  while (stack.length > 0) {
    const roleId = stack.pop();
    if (seen.has(roleId)) continue;
    seen.add(roleId);
    for (const perm of graph.permissions[roleId] ?? []) {
      if (!matchAction(perm.pattern, action)) continue;
      if (perm.effect === "deny") return false; // explicit deny always wins
      allowed = true;
    }
    stack.push(...(graph.inherits[roleId] ?? []));
  }
  return allowed; // false when no allow matched
}`,
    resources: [
      "NIST RBAC standard (INCITS 359) for role hierarchy, assignments and separation-of-duty constraints",
      "Casbin RBAC model documentation and OPA policy patterns for deny-override and scoped role assignments",
      "PostgreSQL composite indexes and NULLS NOT DISTINCT unique constraints for tenant-scoped role tables"
    ],
    hints: [
      "Nudge: A user can hold several roles, and each role can inherit others. Which roles contribute permissions, and what should happen when one path says allow and another says deny?",
      "Approach: Filter bindings by tenant, expiry and resource scope, then collect all reachable roles through inherits_from using a stack plus visited set. Scan every permission in those roles, return false immediately on a matching deny, set an allowed flag on a matching allow, and default to false.",
      "Edge cases / pseudocode: match segmented patterns where '*' is one segment and '**' is a suffix; push ancestors after checking permissions; skip seen role ids; reject edge insertion when role_id reaches inherits_from; version cache keys with tenants.policy_version."
    ],
    tests: [
      "A user with a tenant-global role and a project-scoped role is allowed only on the scoped project where their binding matches, and is denied on other projects in the same tenant.",
      "Adding project:* allow with project:delete deny yields allowed=true for project:read and allowed=false with reason explicit_deny for project:delete, regardless of role order.",
      "Inheritance resolves parent permissions transitively, and inserting an edge that closes a cycle returns 422 without changing tenants.policy_version.",
      "A user with the same role key in tenant A cannot use it to act on a tenant B resource, and revoking a binding makes a cached allow fail immediately after the policy version increments."
    ],
    playground: "rbac",
    xp: 140,
    topics: ["Graph", "Hash", "Tree"]
  },

  84: {
    summary: "Build a horizontally scalable WebSocket gateway that routes chat or collaboration messages between rooms, tracks who is online, and lets clients resume exactly where they left off after a dropped connection. Real-time features fail in production at reconnects and fan-out, so this project mirrors the core of Slack, Discord and multiplayer presence services. The core challenge is combining Redis Pub/Sub fan-out with a per-room ordered event log and presence state so no message is lost or duplicated across nodes during disconnect and replay.",
    stack: ["TypeScript", "Node.js", "uWebSockets.js", "Redis Streams", "Redis Pub/Sub", "PostgreSQL"],
    architecture: [
      ["WS Edge Gateway", "Accepts authenticated upgrades using a short-lived one-time ticket, keeps a local registry of sockets, rooms, last acknowledged stream ID and heartbeat timestamps, and enforces frame-size and backpressure limits."],
      ["Room Router & Authorizer", "Validates room membership on join, resume and send frames, attaches sockets to local per-room subscriber sets, and lazily subscribes or unsubscribes this node to Redis channels as local membership changes."],
      ["Atomic Event Log", "A Redis Lua script appends each message to room:{roomId}:events with MAXLEN ~ 5000 and publishes the returned stream ID to room:{roomId}, so stream order and Pub/Sub order always agree."],
      ["Presence Tracker", "Maintains a Redis sorted set per room scored by last-seen milliseconds, refreshes it on heartbeats, publishes join/leave events, and removes members whose score is older than 45 seconds."],
      ["History Persister & Resume API", "Consumer-group workers drain room streams into PostgreSQL messages for durable history, while the gateway answers resume frames with XRANGE when the cursor is still inside the retained stream and a resync snapshot when it has been trimmed."]
    ],
    dataModel: "PostgreSQL: rooms(id uuid PK, tenant_id uuid, name text, is_private boolean); room_members(room_id uuid, user_id uuid, role text, PRIMARY KEY (room_id, user_id)); messages(id uuid PK, room_id uuid, stream_id text UNIQUE, sender_id uuid, client_msg_id uuid, body jsonb, created_at timestamptz, UNIQUE (sender_id, client_msg_id)). Redis: stream room:{roomId}:events holds fields {senderId, clientMsgId, data, ts} with MAXLEN ~ 5000; channel room:{roomId} publishes the full event including stream ID; presence sorted set presence:room:{roomId} maps member '{connectionId}:{userId}:{nodeId}' to a lastSeen epoch-ms score; idempotency key msg:{userId}:{clientMsgId} stores the stream ID with a 10-minute TTL. WebSocket endpoint: POST /v1/ws-tickets -> {ticket, expiresIn:30}, then wss://api.example.com/ws?ticket=...; client frames {type:'join', roomId} | {type:'resume', roomId, after} | {type:'msg', roomId, clientMsgId, data} | {type:'ack', roomId, id} | {type:'pong'}; server frames {type:'hello', connectionId} | {type:'joined', roomId, presence, lastEventId} | {type:'msg', roomId, id, senderId, clientMsgId, data, ts} | {type:'presence', roomId, joined, left, online} | {type:'resumed', roomId, replayed} | {type:'resync', roomId, snapshot, lastEventId} | {type:'ack', roomId, clientMsgId, id} | {type:'error', code, message}.",
    steps: [
      ["Authenticate upgrades and track sockets", "Issue a 30-second single-use ticket over authenticated HTTP so the browser never puts a long-lived JWT in a URL that access logs record. On upgrade, validate and burn the ticket, register {connectionId, userId, nodeId, rooms, lastAck, lastSeen} locally, enforce a 64 KiB frame cap, and ping every 20 seconds so half-open connections are detected."],
      ["Authorize rooms and manage subscriptions", "Handle join by checking room_members for the user and room before adding the socket to the local room map; if this node's first local socket joins a room, SUBSCRIBE to room:{roomId}, and unsubscribe after the last leaves. Send the current presence list plus lastEventId on joined, re-check membership on resume, and evict users when a membership-revoked event arrives."],
      ["Publish through one atomic script", "For an inbound msg, run a Lua script that checks msg:{userId}:{clientMsgId} with SET NX PX, and if new calls XADD room:{roomId}:events MAXLEN ~ 5000 * senderId, clientMsgId, data, ts, then PUBLISH room:{roomId} with the returned stream ID, and returns that ID. A duplicate clientMsgId returns the existing stream ID and is acknowledged without appending or publishing again."],
      ["Fan out with bounded backpressure", "Each gateway writes every received Pub/Sub event to local sockets subscribed to that room, skipping any socket whose lastAck or replay state already covers the event ID. If a socket's bufferedAmount exceeds about 1 MiB, close it with an application close code so the client reconnects and resumes, and never await slow socket writes inside the shared room loop."],
      ["Resume with subscribe, buffer, replay", "On resume {roomId, after}, subscribe to the room first and buffer live events while issuing XRANGE room:{roomId}:events (after + COUNT 500. Deduplicate replay and buffered events by stream ID, emit them in order, then switch the same subscription to live delivery so no event falls into a gap between replay and live."],
      ["Handle trimmed logs and resync", "If the requested cursor predates the stream's first retained ID, send {type:'resync'} with the last 100 persisted messages from PostgreSQL and the current tail ID instead of silently skipping events. Send resumed after replay, and advance lastAck when the client acknowledges; track per-connection ack gap to bound memory."],
      ["Track presence and persist history", "Heartbeat updates ZADD presence:room:{roomId} with the current millisecond score, and join, leave and stale-sweep paths publish presence diffs with users deduplicated across multiple tabs. A consumer group reads each room stream with XREADGROUP and upserts messages idempotently, and tests run two gateway processes against one Redis to verify cross-node fan-out, resume without gaps or duplicates, duplicate sends, and presence cleanup."]
    ],
    complexity: {
      time: "O(log N + K) per published message, where N is the number of presence members and K is the number of local room subscribers: one Lua round trip performs XADD and PUBLISH, and fan-out does O(K) socket writes. A presence heartbeat costs O(log N) for ZADD; resuming replays O(R) retained entries and merges B buffered live frames, with R capped by the ~5000-entry stream limit.",
      space: "O(C + S) per gateway process for C local connections and S local room subscriptions, plus O(U) for a presence snapshot deduplicated by user. Redis holds O(N) presence members and one capped stream of about 5000 entries per active room; PostgreSQL stores O(M) durable messages plus per-user idempotency keys for 10 minutes."
    },
    edgeCases: [
      "Reconnect race between replay and live traffic: subscribing after replay loses messages that arrive during the query, while replaying after subscribing can duplicate them; subscribe and buffer first, replay with an exclusive XRANGE, dedupe by stream ID, then drain the buffer on the same subscription.",
      "Cursor older than the trimmed stream: MAXLEN eviction removes entries the client still needs; detect that the cursor is below the first retained ID and send resync with a persisted snapshot instead of pretending the resume was complete.",
      "Duplicate send after a lost ack: a client retries the same clientMsgId; reserve it with SET NX PX atomically inside the publish script and keep UNIQUE(sender_id, client_msg_id) in PostgreSQL so retries return the original stream ID without creating a second message.",
      "Ghost or split presence after abrupt disconnects and node crashes: a close frame may never arrive, so rely on heartbeat scores and a 45-second stale cutoff rather than local close handlers; count a user online while any connection entry is fresh, and mark them offline only after the last entry is swept."
    ],
    starter: `// Subscribe first, buffer live events during replay, then switch to live delivery.
export async function resumeRoom(bus, roomId, afterId, send) {
  const seen = new Set([afterId]);
  const buffered = [];
  let live = false;
  const deliver = (ev) => {
    if (seen.has(ev.id)) return;
    seen.add(ev.id);
    send({ type: "msg", ...ev });
  };
  const off = await bus.subscribe("room:" + roomId, (ev) => (live ? deliver(ev) : buffered.push(ev)));
  const replay = await bus.xrange("room:" + roomId + ":events", afterId); // exclusive (afterId
  replay.forEach(deliver);
  buffered.forEach(deliver);
  live = true; // same subscription stays open; later events deliver immediately
  return off;
}`,
    resources: [
      "Redis Streams documentation (XADD MAXLEN, XRANGE exclusive ranges, consumer groups and trimmed-history detection)",
      "RFC 6455 WebSocket protocol (control frames, ping/pong, close codes and bufferedAmount backpressure)",
      "Phoenix Channels and Socket.IO connection state recovery docs for subscribe-before-replay resume patterns"
    ],
    hints: [
      "Nudge: A reconnecting client knows the last message ID it saw, not an offset. Where can the server store a per-room ordered log that clients can replay from an ID, and how does live traffic keep flowing meanwhile?",
      "Approach: XADD each accepted message to a capped Redis stream and PUBLISH it, using the stream ID as the cursor. Subscribe to the room before querying XRANGE (after), buffer arriving Pub/Sub events, emit replay then buffered events with a seen set, and afterwards forward live events directly.",
      "Edge cases / pseudocode: reserve clientMsgId with SET NX inside the same Lua call as XADD+PUBLISH; if after is older than the stream's first ID send resync; keep presence in a ZSET scored by heartbeat time and sweep scores older than now-45000; close slow sockets above a bufferedAmount cap so they resume from lastAck."
    ],
    tests: [
      "Two gateway processes connected to one Redis deliver a message sent on node A to room members on node B exactly once, with the same stream ID and sender-relative order preserved for every client in the room.",
      "A client that disconnects after message 10 and reconnects with after=<id of 10> while messages 11-20 are being published receives 11-20 in order with no duplicates and no gaps.",
      "Resuming with cursors older than the stream's trimmed first entry returns a resync frame containing recent persisted history instead of an incomplete replay.",
      "Sending the same clientMsgId twice within the idempotency TTL produces one stream entry, one ack with the same id, and one persisted message; closing all tabs for a user eventually removes them from the presence list after heartbeats stop."
    ],
    playground: "ws-gateway",
    xp: 160,
    topics: ["Queue", "Hash"]
  },

  85: {
    summary: "Build an observability backend that ingests OpenTelemetry spans and logs from many services, correlates them with one trace ID, reconstructs request waterfalls and derives SLO burn-rate alerts from RED metrics. Every serious backend and SRE role depends on this telemetry loop to answer why a request was slow and whether an error budget is draining too fast. The core challenge is keeping context intact across service boundaries, sampling and clock skew while producing reliable low-cardinality alert signals.",
    stack: ["OpenTelemetry SDK", "OpenTelemetry Collector", "ClickHouse", "Prometheus", "Alertmanager", "TypeScript"],
    architecture: [
      ["Instrumented Services (OTel SDK)", "Create server, client and database spans, propagate W3C traceparent and tracestate in HTTP and queue headers, inject trace_id and span_id into structured logs, and export OTLP batches."],
      ["Collector Gateway Pipeline", "Receives OTLP, applies memory limits, batching and PII redaction, then fans out: all spans feed the spanmetrics connector for RED metrics before sampling, while traces pass through tail sampling that keeps errors, slow outliers and a baseline sample."],
      ["Span & Log Store (ClickHouse)", "Stores spans and logs in partition-by-day MergeTree tables ordered by (trace_id, timestamp) so a single trace lookup fetches every participating span and its correlated log lines."],
      ["Trace API & Explorer", "Queries spans by trace_id, links parent_span_id into a tree, tolerates orphan spans, and returns a waterfall with service breakdown, error counts and matching logs; exemplars jump here from Grafana panels."],
      ["Prometheus SLO Evaluator", "Scrapes RED histograms/counters, records error ratios and burn rates over long and short windows, and sends page or ticket alerts through Alertmanager with runbook links."]
    ],
    dataModel: "Propagation header: traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01 (version-trace_id-span_id-flags) plus optional tracestate; resource attributes service.name, service.version, deployment.environment.name. ClickHouse spans(trace_id String, span_id String, parent_span_id String, service LowCardinality(String), name String, kind LowCardinality(String), start_time DateTime64(9,'UTC'), duration_ns UInt64, status_code LowCardinality(String), attributes Map(String,String)) ENGINE = MergeTree PARTITION BY toDate(start_time) ORDER BY (trace_id, start_time) TTL toDateTime(start_time) + INTERVAL 14 DAY; logs(timestamp DateTime64(9,'UTC'), trace_id String, span_id String, service LowCardinality(String), level LowCardinality(String), body String, attributes Map(String,String)) ORDER BY (trace_id, timestamp) TTL toDateTime(timestamp) + INTERVAL 30 DAY. Prometheus metrics from spanmetrics: calls_total{service,span_name,status_code,span_kind}, duration_milliseconds_bucket{service,span_name,status_code,le}; service counters http_server_requests_total{service,route,method,status}. Recording rules: job:http_error_ratio:rate5m = sum(rate(http_server_requests_total{status=~'5..'}[5m])) / sum(rate(http_server_requests_total[5m])), and job:slo_burn_rate:ratio_1h = job:http_error_ratio:rate1h / (1 - 0.999); equivalent rules exist for 5m/1h, 30m/6h and 6h/3d. API: GET /v1/traces/{traceId} -> {traceId, durationMs, services, spans:[{spanId,parentSpanId,service,name,startTime,durationNs,statusCode,attributes}]}; GET /v1/traces/{traceId}/logs.",
    steps: [
      ["Propagate trace context everywhere", "Add server middleware that parses an incoming traceparent and tracestate, starts a new root only when the header is absent or malformed, and creates a SERVER span with low-cardinality attributes such as http.request.method, url.route and http.response.status_code. Inject traceparent into outgoing HTTP, gRPC and queue message headers, and bind trace_id/span_id into the logger so every log line in every service is correlatable."],
      ["Emit useful spans and log correlation", "Instrument meaningful units such as database queries, cache calls and outbound requests, set StatusCode.ERROR and record exceptions on failures, and never add per-row spans. Use route templates for span names and statement fingerprints for SQL so cardinality stays bounded, then batch-export OTLP with resource attributes service.name, service.version and deployment.environment.name."],
      ["Build collector pipelines in the right order", "Wire otlp receivers through memory_limiter, batch and redaction processors. Route all spans through the spanmetrics connector before sampling and export the resulting metrics to Prometheus, then send traces through tail_sampling and into ClickHouse; deriving RED metrics after sampling would make SLOs lie when slow or failed requests are dropped."],
      ["Configure tail sampling deliberately", "Set a decision_wait of about 30 seconds and policies that keep 100% of traces with errors, 100% above a latency threshold and roughly 10% of healthy traffic as a baseline. Enforce a memory limit and fall back to probabilistic sampling under pressure so the collector degrades instead of being OOM-killed during an incident."],
      ["Store, query and assemble waterfalls", "Batch spans and logs into ClickHouse with daily partitions and TTLs, and query a trace with WHERE trace_id = ? ORDER BY start_time. Build a map span_id -> node, attach children to parent_span_id, promote spans whose parent is missing to roots, and compute trace duration and per-service self time so the API can return a correct waterfall even when spans arrive out of order."],
      ["Correlate logs and metrics", "Fetch logs for the same trace_id and narrow by a time window around the trace, returning them inline with the selected span. Store exemplars carrying trace_id on latency histograms and connect Grafana panels to the trace explorer so an alert or slow bucket links directly to an example failing request."],
      ["Define SLOs and multi-window burn alerts", "For a 99.9% availability SLO, set error budget = 0.001 and burn rate = error_ratio / budget; page when both the 1h and 5m windows exceed 14.4, open a ticket when 6h and 30m exceed 6, and open a low-urgency ticket when 3d and 6h exceed 1. Guard every rule with a minimum request-rate check so zero traffic yields no alert, then verify with synthetic error bursts that pages fire and resolve quickly."]
    ],
    complexity: {
      time: "O(S + L) to process a batch of S spans and L logs in the collector. Reconstructing one trace of k spans costs O(k log k) to sort by start_time plus O(k) hash-map linking. Each SLO rule scans a fixed number of range windows, so alert evaluation is O(W) samples per rule per interval and independent of stored trace volume.",
      space: "O(S + L) bounded in-memory batches and queues in the collector, with tail sampling retaining spans for decision_wait (proportional to arrival rate times wait time). Durable storage is O(total retained spans + logs) with TTL cleanup, and one trace waterfall needs O(k) memory for its k spans."
    },
    edgeCases: [
      "Missing or malformed traceparent: never fail the request; validate version, 32-hex trace ID, 16-hex parent ID and flags, start a fresh root when invalid, and keep a valid tracestate when present so upstream vendors are not dropped.",
      "Clock skew and orphan spans: a child's start_time can precede its parent's on another host, and sampling may drop its parent; link by parent_span_id rather than timestamps, promote orphans to roots, compute durations from local monotonic clocks and clamp only the visual bar.",
      "High-cardinality metric labels: raw URLs, user IDs, order IDs and trace IDs in Prometheus labels multiply time series and can melt the scraper; use normalized route templates and status classes on metrics, and keep high-cardinality fields only in span attributes, logs or exemplars.",
      "Zero traffic and sampling bias in SLO rules: a 0/0 error ratio produces NaN and false pages, so require a minimum request rate; derive metrics before tail sampling, because computing them from sampled traces undercounts errors and quietly breaks the error budget."
    ],
    starter: `// Multi-window burn rate: alert only when long AND short windows exceed the threshold.
const RULES = [
  { id: "fast", long: "1h", short: "5m", threshold: 14.4, severity: "page" },
  { id: "medium", long: "6h", short: "30m", threshold: 6, severity: "ticket" },
  { id: "slow", long: "3d", short: "6h", threshold: 1, severity: "ticket" },
];
export function burnRateAlert({ errLong, totalLong, errShort, totalShort }, slo = 0.999) {
  const budget = 1 - slo;
  if (budget <= 0) throw new Error("SLO must be below 1");
  if (!totalLong || !totalShort) return { burnLong: 0, burnShort: 0, severity: "none" }; // no traffic
  const burnLong = (errLong / totalLong) / budget;
  const burnShort = (errShort / totalShort) / budget;
  const rule = RULES.find((r) => burnLong >= r.threshold && burnShort >= r.threshold);
  return { burnLong, burnShort, rule: rule?.id ?? null, severity: rule?.severity ?? "none" };
}`,
    resources: [
      "W3C Trace Context Recommendation (traceparent and tracestate header formats and propagation rules)",
      "Google SRE Workbook, 'Alerting on SLOs' (multi-window, multi-burn-rate error budget alerts)",
      "OpenTelemetry Collector documentation for tail_sampling, spanmetrics connector, OTLP and Prometheus exporter"
    ],
    hints: [
      "Nudge: A trace is only useful if every hop carries the same context. Which HTTP header carries it, and where do logs and alert annotations get the trace ID from?",
      "Approach: Propagate traceparent through middleware and clients; in the collector, feed spanmetrics before tail sampling, then store spans and logs in ClickHouse ordered by trace_id. Build a tree from parent_span_id, and evaluate SLO burn rate as error_ratio divided by (1 - SLO) across paired long and short windows.",
      "Edge cases / pseudocode: invalid traceparent starts a new root; attach orphan spans at root; guard zero-traffic denominators; burnLong = (errLong/totalLong)/(1-slo), alert if burnLong >= T and burnShort >= T for (1h,5m,14.4), (6h,30m,6), (3d,6h,1); never put trace_id or raw URLs in Prometheus labels."
    ],
    tests: [
      "A request entering with a valid traceparent produces spans in three services and logs that all share the incoming trace ID, while a malformed header still returns a normal response with a newly generated root trace.",
      "GET /v1/traces/{traceId} reconstructs a 3-level waterfall from out-of-order spans with one missing parent, reports the correct root duration and marks spans with StatusCode.ERROR.",
      "With a 99.9% SLO, 0.2% failed requests across both the 1h and 5m windows triggers the page rule at burn rate at least 14.4, while the same 1h error rate with a recovered 5m window triggers no page; zero traffic returns severity none.",
      "Prometheus metric labels exclude trace IDs, user IDs and raw paths, and tail sampling keeps 100% of error traces while the spanmetrics series still reflect all requests before sampling."
    ],
    playground: "tracing",
    xp: 150,
    topics: ["Tree", "Graph", "Hash"]
  },

  86: {
    summary: "Build a CI/CD pipeline runner that parses a workflow into a dependency DAG, executes independent stages in parallel, restores and commits build caches, uploads artifacts and halts safely when a stage fails. GitHub Actions, GitLab CI and Buildkite all revolve around this scheduler, so it is a direct rehearsal for platform-engineering interviews. The core challenge is combining topological scheduling and bounded concurrency with crash-safe job leases, correct failure propagation and cache keys that cannot be poisoned.",
    stack: ["TypeScript", "Node.js", "Docker Engine API", "PostgreSQL", "Redis", "S3-compatible object storage"],
    architecture: [
      ["Workflow Parser & Validator", "Parses YAML stages into a DAG, rejects duplicate IDs, missing needs, self-dependencies and cycles, and computes a critical-path priority for each stage before any job is created."],
      ["Scheduler / Coordinator", "Tracks per-run in-degrees, pushes newly ready stages into a max-heap by critical-path priority, respects per-run and global concurrency limits, and hands work to idle workers."],
      ["Worker Pool & Docker Executor", "Workers claim a lease, pull the pinned image, restore cache mounts, run the stage inside a resource-limited container, stream logs in sequence order, send heartbeats and enforce timeouts."],
      ["Cache & Artifact Service", "Computes content-addressed cache keys, restores archives from S3 before execution, commits new cache entries only after success under a single-flight lock, and stores declared build artifacts with checksums."],
      ["State Store & Run API", "PostgreSQL stage_runs and dependencies are the source of truth for status transitions, leases, logs and cancellation; the API exposes run status and SSE log streaming to the UI."]
    ],
    dataModel: "Workflow YAML: stages: [{id, run, needs?, image?, cache?: {key, path, restoreKeys?}, artifacts?, timeoutMinutes?, when?}], e.g. deps (run: npm ci) -> test and build in parallel -> deploy needing [test, build]. PostgreSQL: pipeline_runs(id uuid PK, repo_id uuid, ref text, commit_sha char(40), workflow_yaml text, status text CHECK (status IN ('queued','running','succeeded','failed','cancelled')), cancel_requested boolean DEFAULT false, max_parallel int, created_at, started_at, finished_at); stage_runs(id uuid PK, run_id uuid FK, stage_key text, command text, image text, status text CHECK (status IN ('pending','ready','queued','running','succeeded','failed','skipped','cancelled')), attempt int DEFAULT 0, worker_id text, lease_expires_at timestamptz, exit_code int, cache_key text, cache_hit boolean, timeout_seconds int, started_at, finished_at, UNIQUE (run_id, stage_key)); stage_dependencies(run_id uuid, stage_key text, depends_on text, PRIMARY KEY (run_id, stage_key, depends_on)); stage_logs(run_id uuid, stage_key text, seq bigint, chunk text, created_at, PRIMARY KEY (run_id, stage_key, seq)); artifacts(id bigserial PK, run_id uuid, stage_key text, name text, s3_key text, sha256 char(64), size_bytes bigint, expires_at timestamptz); cache_entries(cache_key char(64) PK, scope text, s3_key text, size_bytes bigint, last_used_at timestamptz, created_at); outbox_events(id bigserial, topic text, payload jsonb, published_at timestamptz NULL). Redis: ready queue paid:jobs (sorted set scored by negative critical-path priority), cache:lock:{key} NX PX 60000. API: POST /v1/runs -> 202 {runId}; GET /v1/runs/{id} -> stages with status and attempt; POST /v1/runs/{id}/cancel; GET /v1/runs/{id}/logs?stage=test&afterSeq=12 (SSE).",
    steps: [
      ["Parse and validate the DAG", "Parse the workflow YAML, enforce unique stage IDs, confirm every needs entry exists and differs from the stage itself, then run Kahn's algorithm: push zero in-degree stages, decrement dependents as each is processed, and reject the workflow with 422 if fewer than V stages are ordered. Compute each stage's critical-path priority bottom-up as its own weight plus the maximum priority of its dependents so long downstream chains start first."],
      ["Freeze the run snapshot", "In one transaction create pipeline_runs, stage_runs and stage_dependencies from the validated DAG, snapshotting the workflow YAML, commit SHA and image digests so editing the config mid-run cannot affect an in-flight pipeline. Stages with zero in-degree start as ready; everything else is pending, and an outbox row records run-created for the scheduler."],
      ["Schedule with bounded parallelism and priorities", "Pop ready stages from a max-heap ordered by critical-path priority while running_count < max_parallel, persist them as queued, and push job IDs to Redis. Workers claim a queued stage atomically with UPDATE stage_runs SET status='running', worker_id=$1, attempt=attempt+1, lease_expires_at=now() + interval '30 seconds' WHERE id=$2 AND status='queued' RETURNING *."],
      ["Execute with logs, leases and artifacts", "Restore the cache archive into the workspace, create the container with the pinned image and CPU/memory limits, start it, and stream stdout/stderr lines into stage_logs in batches using a per-stage monotonic seq. Heartbeat lease_expires_at every 10 seconds, kill the container when timeout_seconds or cancel_requested trips, and on success upload declared artifact paths to S3 and insert rows with SHA-256 checksums."],
      ["Manage cache keys and poisoning risk", "Build the cache key as SHA-256 of runner OS/arch, image digest, normalized command, explicit key template and hashes of referenced files such as package-lock.json; store archives at cache/{scope}/{key}.tgz. Restore on an exact hit and optionally the newest restoreKeys prefix, guard writes with SET NX cache:lock:{key}, upload to a temp key and commit the row only after a successful stage, and make fork or pull-request runs read-only against caches scoped to their base branch."],
      ["Handle completion, failure and cancellation", "On success, mark the stage succeeded and, in the same transaction, decrement stored remaining_dependencies of each dependent and enqueue those that reach zero. On failure mark the stage failed, mark all transitive dependents skipped via BFS over stage_dependencies, stop scheduling new stages, and when fail_fast is enabled publish cancel signals so running siblings are terminated and marked cancelled instead of hanging."],
      ["Recover from crashes and verify behavior", "A janitor requeues stages whose lease_expires_at has passed and attempt is below max_attempts, incrementing the attempt counter; stale workers completing an old attempt are rejected by a WHERE status='running' AND attempt=$attempt guard. Test a diamond DAG where test and build overlap and deploy waits for both, a failing test that skips deploy and cancels build, lease expiry after killing a worker, and a second run that gets a cache hit from the first."]
    ],
    complexity: {
      time: "O(V + E) to validate the workflow, compute in-degrees and critical-path priorities. Across a run, every stage is inserted into and removed from the ready heap once at O(log V) each and every dependency edge is relaxed once when its source completes, so scheduling overhead is O(V log V + E) plus actual command execution. Hashing cache inputs costs O(B) over the B bytes read.",
      space: "O(V + E) for adjacency lists, remaining dependency counts, critical-path values, heap, BFS queue and visited set. Persisted state is O(V + E) stage rows plus O(L) log chunks, O(A) artifacts and O(C) cache archive bytes, with logs, artifacts and archives stored in object storage."
    },
    edgeCases: [
      "Cycle, self-dependency or unknown needs entry: reject during validation with 422 and the offending cycle or key before creating pipeline_runs or stage_runs; never schedule a partial graph that can deadlock.",
      "Worker crash or network partition mid-stage: the heartbeat lease expires, the janitor requeues the stage with attempt+1, and the old worker's late completion is ignored by the attempt check; cap max_attempts so a crashing command cannot retry forever, and keep commands idempotent or clean up containers.",
      "Failure propagation in a diamond DAG: test fails while build is still running and deploy needs both; deploy must become skipped (not failed), build should be cancelled under fail-fast, the run becomes failed, and the UI must show which stages were cancelled versus skipped.",
      "Cache race and poisoning: two parallel stages with the same key can overwrite each other, and untrusted fork PRs could plant a poisoned archive that protected branches later restore; serialize commits with a per-key lock, publish atomically, never cache failed stages, and isolate cache scopes by trust level."
    ],
    starter: `// Kahn's algorithm: validate dependencies, produce a topological order, reject cycles.
export function topoSort(stages) {
  const ids = new Set(stages.map(s => s.id));
  const indeg = new Map(stages.map(s => [s.id, 0]));
  const next = new Map(stages.map(s => [s.id, []]));
  for (const { id, needs = [] } of stages) for (const dep of needs) {
    if (!ids.has(dep) || dep === id) throw new Error("Bad dependency: " + dep);
    next.get(dep).push(id); indeg.set(id, indeg.get(id) + 1);
  }
  const queue = [...indeg].filter(([, d]) => d === 0).map(([id]) => id);
  for (let i = 0; i < queue.length; i++) for (const to of next.get(queue[i])) {
    indeg.set(to, indeg.get(to) - 1);
    if (indeg.get(to) === 0) queue.push(to);
  }
  if (queue.length !== stages.length) throw new Error("Cycle in pipeline");
  return queue; // valid order; use indegree + priority heap to release ready stages in parallel
}`,
    resources: [
      "Kahn's algorithm for topological sorting and the critical path method for DAG priority scheduling",
      "GitHub Actions workflow syntax: needs, matrix, concurrency, cancel-in-progress and cache key matching",
      "Docker Engine API reference for container create/start/wait/kill and HostConfig CPU, memory and timeout limits"
    ],
    hints: [
      "Nudge: Which stages are runnable right now, and how do you know when a dependent becomes runnable after a parent finishes? What must be detected before a single container starts?",
      "Approach: Validate with Kahn's algorithm, freeze stage rows and edges at run creation, and keep an in-degree count per stage. Push zero in-degree stages into a priority heap, decrement dependents transactionally on success, and on failure BFS through dependents marking them skipped.",
      "Edge cases / pseudocode: ready heap keyed by -(ownWeight + max(child priority)); claim via UPDATE ... WHERE status='queued'; lease updated every 10s; requeue expired leases while attempt < max; stale completion guarded by attempt; cacheKey = sha256(os + arch + imageDigest + command + fileHashes); cache lock SET NX PX 60000; no cache write unless exit code is 0."
    ],
    tests: [
      "A diamond workflow runs deps first, starts test and build concurrently with overlapping timestamps, starts deploy only after both succeed, and a second run restores the deps cache archive from the first run.",
      "A workflow containing a dependency cycle or a needs reference to a missing stage is rejected with 422 and creates no pipeline_runs or stage_runs rows.",
      "When test exits non-zero, the run becomes failed, deploy is marked skipped, build is cancelled under fail-fast with its container stopped, and no cache archive is committed for the failed stage.",
      "Killing a worker mid-stage causes the lease to expire and the stage to be retried with attempt 2; a late completion from attempt 1 is ignored, and the retried attempt finishes the run without duplicate log sequence errors."
    ],
    playground: "pipeline",
    xp: 170,
    topics: ["Graph", "Queue", "Heap"]
  },

  // __APPEND__
};

export default guides;
