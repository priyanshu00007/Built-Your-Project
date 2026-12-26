export default {
  56: {
    summary: "Build a browser pixel-art studio that composites two RGBA layers with per-pixel alpha blending and rotates the canvas in 90-degree steps. Layer compositing and rotation are the two primitives behind every sprite editor, so getting channel math and coordinate mapping right matters more than UI polish. The core challenge is performing a rotation as a transpose plus row reversal while correctly handling non-square canvases, transparent pixels, and reversible history.",
    stack: ["React", "TypeScript", "HTML5 Canvas API", "Vite", "Zustand"],
    architecture: [
      ["EditorCanvas (React)", "Owns the canvas element, renders composited ImageData, and translates pointer strokes into layer pixel coordinates."],
      ["Layer Store (Zustand)", "Holds ordered layers, visibility, opacity, blend mode, selection, and a bounded undo/redo history."],
      ["Compositor", "Iterates pixels of each visible layer bottom-to-top and writes blended RGBA into a single output buffer."],
      ["Transform Engine", "Rotates or flips the active layer or full canvas by remapping indices and swapping dimensions on quarter turns."],
      ["Exporter", "Flattens visible layers to PNG via canvas.toBlob and serializes the project to JSON for reload."]
    ],
    dataModel: "Layer { id: string, name: string, width: number, height: number, pixels: Uint8ClampedArray (width*height*4 RGBA, row-major), visible: boolean, opacity: 0..1, blendMode: 'normal' | 'multiply' }; PixelGrid = number[][][] or flat RGBA buffer; Project { width, height, layers: Layer[], activeLayerId }; rotation API rotate90(grid) -> { grid, width, height }. Persist to localStorage as JSON with pixel buffers base64-encoded.",
    steps: [
      ["Store pixels flat", "Represent every layer as a Uint8ClampedArray of length width*height*4 in row-major order, where pixel (x, y) starts at index (y*width + x)*4. Keep width and height on the layer itself because a 90-degree rotation swaps them."],
      ["Composite layers", "Walk visible layers from bottom to top for each pixel and blend source over destination: outA = srcA + dstA*(1-srcA); outRGB = (srcRGB*srcA + dstRGB*dstA*(1-srcA)) / outA when outA > 0. Multiply by layer opacity and skip pixels with alpha 0."],
      ["Render to canvas", "Create an ImageData of canvas size, write the composited buffer into it, and call ctx.putImageData once per animation frame. Never blend directly onto the visible canvas or repeated strokes will bake in opacity."],
      ["Rotate in 90 steps", "To rotate clockwise, compute rotated[y'][x'] = source[H-1-x'][y'] with newWidth = oldHeight and newHeight = oldWidth. Equivalently transpose the matrix and reverse each row; for counter-clockwise reverse each row first then transpose."],
      ["Handle undo and redo", "Snapshot only the affected layer buffer and dimensions before each stroke or transform, push onto an undo stack capped at about 30 entries, and clear redo on new edits. Rotating must record both the buffer and the swapped width and height."],
      ["Wire the editor", "Bind pointer events to Bresenham line drawing between last and current cell so fast drags leave no gaps, and add layer add/delete/toggle/opacity controls plus rotate CW/CCW buttons for the active layer or whole project."],
      ["Export and persist", "Flatten visible layers at export time, draw to an offscreen canvas, and save with toBlob('image/png'). Serialize layer buffers as base64 in project JSON so reload restores exact pixels and dimensions."]
    ],
    complexity: {
      time: "O(W * H) per composite or rotation pass because every pixel is visited once; a stroke costs O(L) for L cells along the interpolated segment.",
      space: "O(W * H * 4) bytes for each layer and the output buffer. In-place rotation is only possible for square buffers; non-square canvases require a second buffer of the swapped dimensions."
    },
    edgeCases: [
      "Rotating a non-square canvas changes its dimensions: always swap width and height and allocate a new buffer sized H x W; reusing the old array silently truncates rows.",
      "Fully transparent destination pixels make the division by outA undefined: when outA === 0 write zeroed RGBA, and clamp rounded channels with Math.round plus Math.min(255, ...).",
      "The alpha channel is 0-255 in ImageData but 0-1 in the blend formula: normalize by dividing by 255 and re-multiply before writing, or colors come out nearly black.",
      "Four consecutive clockwise rotations must reproduce the original pixels exactly: write a test on both even and odd dimensions and treat it as the guard against off-by-one index math."
    ],
    starter: `// Blend src layer over dst layer in place (RGBA Uint8ClampedArray, 0-255 channels)
export function blendOver(dst, src, opacity = 1) {
  for (let i = 0; i < dst.length; i += 4) {
    const sa = (src[i + 3] / 255) * opacity;
    if (sa === 0) continue;
    const da = dst[i + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA === 0) { dst[i] = dst[i + 1] = dst[i + 2] = dst[i + 3] = 0; continue; }
    for (let c = 0; c < 3; c++) {
      dst[i + c] = Math.round((src[i + c] * sa + dst[i + c] * da * (1 - sa)) / outA);
    }
    dst[i + 3] = Math.round(outA * 255);
  }
  return dst;
}
// Rotate a row-major grid 90 degrees clockwise: new[y][x] = old[H - 1 - x][y]
export function rotate90(grid) {
  const H = grid.length, W = grid[0].length;
  return Array.from({ length: W }, (_, y) => Array.from({ length: H }, (_, x) => grid[H - 1 - x][y]));
}`,
    resources: [
      "Alpha compositing and the Porter-Duff 'source-over' operator (W3C Compositing and Blending spec)",
      "Matrix transposition and clockwise/counter-clockwise index mapping for 90-degree rotations",
      "MDN Canvas API: ImageData, putImageData, toBlob, and requestAnimationFrame rendering"
    ],
    hints: [
      "Nudge: Treat each layer as a flat run of RGBA quads. What is the source-over formula when the source is semi-transparent, and what happens to the coordinate order when width and height swap?",
      "Approach: Blend into a separate output buffer every frame, then rotate with new[y][x] = old[H - 1 - x][y]. Snapshot the old buffer and dimensions before each mutation so undo can restore both.",
      "Edge cases / pseudocode: normalize alpha to 0..1, skip sa === 0, branch on outA === 0, clamp rounded channels; out[y][x] = old[H-1-x][y]; four calls to rotate90 must equal the identity, including on 3x5 and 5x3 grids."
    ],
    tests: [
      "Blending a fully opaque layer over another replaces destination colors exactly, while blending a 50% red layer over blue produces a purple mix with alpha 255.",
      "On a 2x3 grid labeled by coordinates, rotate90 returns a 3x2 grid with the top-left cell receiving the old bottom-left cell, and four rotations restore the original.",
      "Calling rotate90 on a non-square layer updates both layer.width and layer.height rather than keeping the old dimensions.",
      "Saving and reloading a project from localStorage restores identical composited pixels and lets undo revert a rotation cleanly."
    ],
    playground: "matrix",
    xp: 90,
    topics: ["Array"]
  },

  57: {
    summary: "Build a venue analytics tool that stamps hundreds of rectangular VIP seating blocks onto a large concert grid and renders a crowd-density heatmap. Naively adding 1 to every cell in each rectangle costs area times blocks and melts on a 10k-seat arena; a 2D difference array reduces each stamp to four O(1) updates before one prefix-sum pass. The challenge is getting the padded boundary math and the 2D prefix accumulation exactly right.",
    stack: ["TypeScript", "Node.js", "PostgreSQL", "Apache Arrow", "D3.js"],
    architecture: [
      ["Upload/API Handler", "Validates VIP block rectangles (top, left, bottom, right, weight) against grid dimensions and stores them."],
      ["Difference Array Builder", "Allocates a (rows+1) x (cols+1) Int32Array and applies four signed corner updates per rectangle."],
      ["2D Prefix-Sum Pass", "Runs horizontal and vertical cumulative accumulation in place to turn deltas into final per-cell counts."],
      ["Heatmap Payload Service", "Returns the aggregated grid plus min/max metadata and optional row chunks for streaming."],
      ["Heatmap Viewer (D3.js)", "Maps counts to a sequential color scale and renders canvas or SVG cells with hover tooltips."]
    ],
    dataModel: "event_grids(id UUID PK, name TEXT, rows INT, cols INT, created_at); vip_blocks(id BIGSERIAL PK, grid_id UUID FK, top INT, left INT, bottom INT, right INT, weight INT DEFAULT 1) using inclusive coordinates; GET /grids/:id/heatmap returns { rows, cols, data: number[][], max }; POST /grids/:id/blocks accepts [{ top, left, bottom, right, weight }].",
    steps: [
      ["Validate coordinates", "Require 0 <= top <= bottom < rows and 0 <= left <= right < cols for inclusive rectangles, and reject or clamp blocks outside the venue. Reject grids whose rows*cols exceeds a configured memory budget."],
      ["Allocate padded grid", "Create a (rows + 1) x (cols + 1) integer array initialized to 0. The extra row and column absorb subtraction updates at bottom + 1 and right + 1 so no bounds checks are needed during the prefix pass."],
      ["Stamp four corners", "For each block (top, left, bottom, right) with weight w: diff[top][left] += w; diff[top][right + 1] -= w; diff[bottom + 1][left] -= w; diff[bottom + 1][right + 1] += w. Each block is now four O(1) additions regardless of its area."],
      ["Run 2D prefix sum", "First accumulate each row left to right, then accumulate each column top to bottom, or use diff[r][c] += top + left - diag. Both produce the same cell counts in one pass over rows*cols when the padded row and column hold the boundary deltas."],
      ["Derive heatmap metadata", "While accumulating, track max count and total occupancy. Pick the color scale domain from 0 to max and guard against max === 0 so a blank venue never divides by zero."],
      ["Persist and cache", "Store raw blocks in PostgreSQL for editing and cache the computed grid in Redis or a materialized result keyed by grid version. Invalidate the cached grid whenever a block is inserted, updated, or deleted."],
      ["Render the heatmap", "Stream the grid to the frontend, paint cells onto a canvas for large venues using fillRect per cell, and add a legend, hover readout, and colorblind-safe sequential palette."]
    ],
    complexity: {
      time: "O(K + R * C) where K is the number of VIP blocks, R is rows, and C is columns. Each block costs four updates and the final grid is visited once.",
      space: "O(R * C) for the padded difference array, which becomes the output grid in place; O(K) if blocks are streamed without storing them."
    },
    edgeCases: [
      "Inclusive vs exclusive rectangles: if the UI selects cells with bottom/right exclusive, subtract at bottom and right directly instead of adding one; pick one convention and test a single-cell block.",
      "Blocks touching the last row or column write to index rows or cols in the padded array: allocate (rows+1) by (cols+1) and never include the padding row or column in the returned payload.",
      "Zero or negative weights and cancelled overlaps are valid deltas: int32 accumulation handles them, but validate final counts if the domain only allows additive blocks.",
      "A very large venue can exhaust memory or the API response size: cap rows*cols, use Int32Array or Arrow buffers instead of nested JS arrays, and chunk rows for transfer."
    ],
    starter: `// 2D difference array: O(1) per rectangle, O(R * C) final prefix pass
export function buildHeatmap(rows, cols, blocks) {
  const diff = Array.from({ length: rows + 1 }, () => new Int32Array(cols + 1));
  for (const { top, left, bottom, right, weight = 1 } of blocks) {
    diff[top][left] += weight;
    diff[top][right + 1] -= weight;
    diff[bottom + 1][left] -= weight;
    diff[bottom + 1][right + 1] += weight;
  }
  for (let r = 0; r < rows; r++) {
    let rowSum = 0;
    for (let c = 0; c < cols; c++) {
      rowSum += diff[r][c];
      diff[r][c] = rowSum + (r > 0 ? diff[r - 1][c] : 0);
    }
  }
  return diff.slice(0, rows).map((row) => Array.from(row.slice(0, cols)));
}`,
    resources: [
      "2D difference arrays and prefix-sum range updates on matrices",
      "Inclusion-exclusion formula for 2D prefix sums: P[r][c] = D[r][c] + P[r-1][c] + P[r][c-1] - P[r-1][c-1]",
      "D3 sequential color scales and canvas-based heatmap rendering"
    ],
    hints: [
      "Nudge: Updating every cell in a rectangle is the slow part. What four signed numbers, added to a grid of differences, would make one rectangle appear after a prefix sum?",
      "Approach: Use a (rows+1) x (cols+1) buffer, apply +w at top-left, -w at top-(right+1), -(bottom+1)-left, +w at (bottom+1)-(right+1), then accumulate rows left-to-right and columns top-to-bottom.",
      "Edge cases / pseudocode: inclusive coords, padding absorbs +1 writes, exclude padding row/col from the response, handle max === 0, and verify against brute force on a random block set."
    ],
    tests: [
      "A 10x10 grid with a single block covering rows 2..4 and cols 1..3 adds exactly 1 to those 12 cells and 0 elsewhere.",
      "Two overlapping blocks with weights 2 and 3 produce 5 in the overlap, 2 and 3 in non-overlapping parts, and the padding row/column never appears in the response.",
      "A grid with no blocks returns all zeros, max 0, and HTTP 200.",
      "Stamping 1,000 random rectangles on a 500x500 grid matches a brute-force cell-by-cell reference implementation exactly."
    ],
    playground: "heatmap",
    xp: 105,
    topics: ["Array"]
  },

  58: {
    summary: "Build a billboard text packer that run-length encodes shouty slogans like 'AAAAAABBB' into short tokens such as '6A3B', then expands them back to the original text. Run-length encoding is the simplest lossless compression and a clean exercise in scanning state and designing a self-delimiting format. The real challenge is parsing multi-digit counts without ambiguity when the input itself can contain digits and symbols.",
    stack: ["TypeScript", "React", "Vite", "Vitest", "Clipboard API"],
    architecture: [
      ["SloganInput (React)", "Debounces text input, enforces billboard character limits, and displays live compressed size and savings percentage."],
      ["Encoder", "Single left-to-right scan that groups equal consecutive code points and emits count-plus-symbol pairs."],
      ["Streaming Decoder", "Parses digits as a count and the next code point as the symbol, validating that counts are positive and input is well-formed."],
      ["BillboardPreview", "Renders compressed and expanded forms side by side with a fit indicator against physical board capacity."],
      ["Format Helper", "Copies encoded output to the clipboard and shares it as a URL-safe query parameter."]
    ],
    dataModel: "Internal format: each run is encoded as decimal count followed by exactly one symbol, e.g. 12A, 1!, 3. encode(text: string) -> string; decode(encoded: string) -> string | throws DecodeError { index, reason }. Store billboard picks { id, original, encoded, createdAt } in localStorage and enforce a maxDecodedLength before expansion.",
    steps: [
      ["Iterate by code point", "Convert the input with Array.from(text) or a for...of loop so emoji and other astral characters are treated as single symbols. Two UTF-16 code units compared separately would corrupt surrogate pairs."],
      ["Count runs", "Keep a current symbol and count; for each next code point increment count if equal, otherwise flush count + symbol to the output and reset. Flush the final run after the loop and return an empty string for empty input."],
      ["Define unambiguous grammar", "Emit every run as digits followed by exactly one symbol, including runs of length 1, so the decoder always knows a run ends after one code point following the number. Document that encoded input must start with a digit and reject anything else."],
      ["Decode digits then symbol", "Walk the encoded code points with an index: accumulate consecutive digit characters into count, then read one full code point as the symbol, append symbol repeated count times, and continue. Throw with the offending index if digits are missing, count is zero, or trailing input remains."],
      ["Guard output size", "Before expanding, check the sum of counts against a maximum billboard size and reject payloads that would allocate huge strings, preventing decompression bombs."],
      ["Show live stats", "Recompute encoded text on each debounced input change, display original length, encoded length, and percentage saved, and flag when compression makes the slogan longer than the original."],
      ["Round-trip test and share", "Add tests asserting decode(encode(s)) === s for emojis, digits, long runs, and empty strings, then wire copy-to-clipboard and URL sharing of the encoded slogan."]
    ],
    complexity: {
      time: "O(n) for both encoding and decoding, where n is the number of code points in the input because every symbol is visited once. Expanding repeated symbols costs O(output length), which equals n on a valid round trip.",
      space: "O(n) for the encoded or decoded string; the encoder needs O(1) auxiliary space beyond the output builder."
    },
    edgeCases: [
      "Input contains digits such as '111AAA': a naive split on digits breaks. Insist the encoded form always alternates number then one symbol, and test round-tripping strings that are all digits.",
      "Counts reach two or more digits: a 120-character run must encode as '120A' and the decoder must keep consuming digits until the first non-digit symbol.",
      "Emoji and other non-BMP characters occupy two UTF-16 code units: iterate code points so a repeated emoji encodes as '3🙂' and decodes intact instead of splitting surrogate halves.",
      "Empty string, single character, and malformed input like '12' or 'A12B': encode returns '' or '1A' cleanly, and decode throws a descriptive error rather than looping forever."
    ],
    starter: `// Run-length encode by Unicode code point: "AAABB" -> "3A2B"
export function encodeRLE(text) {
  const chars = Array.from(text);
  let out = '', current = chars[0], count = 0;
  for (const ch of chars) {
    if (ch === current) count++;
    else { if (count) out += count + current; current = ch; count = 1; }
  }
  return count ? out + count + current : '';
}
export function decodeRLE(encoded) {
  const chars = Array.from(encoded);
  let out = '', i = 0;
  while (i < chars.length) {
    let digits = '';
    while (i < chars.length && chars[i] >= '0' && chars[i] <= '9') digits += chars[i++];
    if (!digits || i >= chars.length) throw new Error('Malformed RLE at ' + i);
    out += chars[i++].repeat(Number(digits));
  }
  return out;
}`,
    resources: [
      "Run-length encoding fundamentals and round-trip invariants",
      "Unicode code points vs UTF-16 code units in JavaScript (Array.from, for...of)",
      "Decompression bombs and output-size limits when decoding untrusted input"
    ],
    hints: [
      "Nudge: Walk the slogan once while remembering the current character and how many times you have seen it in a row. When does the run end?",
      "Approach: Emit String(count) + symbol on every change and after the loop. Decode by reading all consecutive digits into a number, then taking the next single code point as the symbol to repeat.",
      "Edge cases / pseudocode: use Array.from for surrogate pairs; always write count even for 1; reject missing/zero counts and trailing garbage; cap total expanded length before calling repeat."
    ],
    tests: [
      "encodeRLE('AAAAAABBB') returns '6A3B' and decodeRLE('6A3B') returns 'AAAAAABBB'.",
      "decodeRLE(encodeRLE(s)) === s for strings containing digits, punctuation, emojis, and a 120-character run.",
      "encodeRLE('') returns '' and decodeRLE('') returns '', while decodeRLE('12') throws an error mentioning the index.",
      "A string with no repeated characters encodes to count-prefixed single runs and still round-trips, with the UI reporting negative savings."
    ],
    playground: "run-length",
    xp: 85,
    topics: ["String"]
  },

  59: {
    summary: "Build a comically judgmental password strength panel that decides whether a candidate is a palindrome while ignoring case, spaces, and punctuation. Palindromic passwords are a real weak-password pattern attackers test first, so the meter both demos and mocks them. The core challenge is normalizing input to alphanumeric characters at Unicode-safe boundaries and comparing with two converging pointers in linear time.",
    stack: ["React", "TypeScript", "Vite", "Vitest", "Framer Motion"],
    architecture: [
      ["PasswordField (React)", "Controlled input with show/hide toggle; never logs or persists the raw password."],
      ["Normalizer", "Unicode-normalizes input, lowercases it, and filters to letters and digits using a Unicode-aware regex."],
      ["Palindrome Judge", "Runs the two-pointer check on the normalized array and returns the verdict plus mismatch characters for the UI."],
      ["Strength Scorer", "Scores length, character classes, common-pattern penalties, and the palindrome flag into a 0-4 meter."],
      ["VerdictCard", "Renders snarky copy, the cleaned palindrome skeleton, and concrete suggestions without echoing the raw secret."]
    ],
    dataModel: "In-memory only: JudgeResult { inputLength, normalized: string, isPalindrome: boolean, mismatch: [string, string] | null, score: 0..4, verdict: string }. normalization = Array.from(password.normalize('NFKC').toLowerCase()).filter(ch => /[\\p{L}\\p{N}]/u.test(ch)). No password value leaves the browser or touches storage.",
    steps: [
      ["Normalize safely", "Apply normalize('NFKC') to fold compatibility forms, lowercase with toLowerCase(), then expand into an array of code points with Array.from and keep only characters matching a Unicode letter or number regex. Avoid a plain ASCII [a-z0-9] filter if accented letters should count."],
      ["Check palindrome", "Place left at index 0 and right at normalized.length - 1. While left < right, compare normalized[left] and normalized[right]; if they differ return false immediately, otherwise move both inward. A string of length 0 or 1 is a palindrome."],
      ["Report mismatch details", "Instead of returning only a boolean, collect the first mismatching pair and its indices so the UI can highlight where symmetry breaks. Keep the loop linear and avoid building a reversed copy just to compare."],
      ["Score the password", "Compute length points, bonus for mixing upper, lower, digits, and symbols, and penalties for dictionary words, repeated characters, sequential runs, and the palindrome flag. Cap the score at 0..4 and map each band to a verdict label."],
      ["Build the meter UI", "Update results on each keystroke for short inputs and debounce expensive pattern checks above a length threshold. Render the normalized skeleton with matched characters highlighted so users see exactly what was ignored."],
      ["Add the snark", "Generate verdict copy from score band and palindrome status, such as roasting a 12-character palindrome for reading the same backwards. Keep feedback constructive and never include the password in logs."]
    ],
    complexity: {
      time: "O(n) to normalize and O(n) for the two-pointer scan in the worst case, so O(n) overall for n code points.",
      space: "O(n) to hold the normalized code point array (and optional mismatch data); O(1) auxiliary space for the two pointers themselves."
    },
    edgeCases: [
      "Input with no letters or digits, such as '!!!' or only spaces: normalization yields an empty array, which is trivially a palindrome but should earn zero strength points; show an explicit 'add some characters' state.",
      "Mixed case and punctuation like 'A man, a plan, a canal: Panama' must reduce to 'amanaplanacanalpanama' before comparing, while case-sensitive scoring still rewards the original mix.",
      "Emoji and astral characters are two UTF-16 code units: iterate an Array.from result so pointer indices refer to whole characters and never split a surrogate pair.",
      "Very long pasted strings or non-string values: cap normalization length for scoring, reject non-strings at the boundary, and keep the judge function pure so it is easy to fuzz."
    ],
    starter: `const ALNUM = /[\\p{L}\\p{N}]/u;
export function normalizePassword(input) {
  return Array.from(input.normalize('NFKC').toLowerCase()).filter((ch) => ALNUM.test(ch));
}
export function judgePalindrome(input) {
  const a = normalizePassword(input);
  let left = 0, right = a.length - 1;
  while (left < right) {
    if (a[left] !== a[right]) {
      return { isPalindrome: false, normalized: a.join(''), mismatch: [a[left], a[right]] };
    }
    left++; right--;
  }
  return { isPalindrome: true, normalized: a.join(''), mismatch: null };
}`,
    resources: [
      "Two-pointer technique for palindrome and string symmetry checks",
      "Unicode-aware regular expressions with the u flag and Unicode property escapes (\\p{L}, \\p{N})",
      "JavaScript string normalization forms NFKC/NFC and code point iteration"
    ],
    hints: [
      "Nudge: What is the password after you throw away everything that is not a letter or digit and fold case? Once that cleaned string exists, how do you check symmetry without building a reversed copy?",
      "Approach: Normalize and filter into an array of code points, then converge left and right pointers while they have not crossed; on the first inequality return false with the mismatched pair.",
      "Edge cases / pseudocode: Array.from handles emoji; empty normalized array returns isPalindrome true but score 0; NFKC handles full-width or compatibility characters; two pointers advance together only when equal."
    ],
    tests: [
      "'A man, a plan, a canal: Panama' returns isPalindrome true and normalized 'amanaplanacanalpanama'.",
      "'abcba!' returns true, 'abca' returns false with mismatch ['b', 'c'] and normalized 'abca'.",
      "'!!!' is reported as a palindrome with empty normalized text and a strength score of 0.",
      "A 10,000-character input containing emoji, accents, and combining marks completes without throwing or hanging."
    ],
    playground: "palindrome",
    xp: 90,
    topics: ["String", "Two Pointers"]
  },

  60: {
    summary: "Build a backend endpoint that clusters group-chat members whose nicknames are anagrams, so duplicate jokes and confusing name-twins surface before anyone gets tagged twice. Anagram grouping is a canonical-key hashing problem: every nickname maps to a signature, and equal signatures share a bucket. The challenge is choosing a fast collision-safe signature, normalizing messy Unicode input, and returning only real groups deterministically.",
    stack: ["Node.js", "TypeScript", "Express", "PostgreSQL", "Vitest"],
    architecture: [
      ["Nickname API (Express)", "Accepts ad-hoc nickname lists or reads a chat roster and returns grouped twins with stable ordering."],
      ["Normalizer", "Trims, Unicode-normalizes, lowercases, and strips ignored characters such as spaces and punctuation before grouping."],
      ["Signature Builder", "Produces a canonical anagram key using either sorted code points or a character-count vector."],
      ["Bucket Aggregator", "Maps signature to member entries in a Map, filters buckets with fewer than two members, and sorts output deterministically."],
      ["Roster Store (PostgreSQL)", "Persists chat members and nicknames per chat_id with an index on chat_id for roster fetch."]
    ],
    dataModel: "chat_members(id BIGSERIAL PK, chat_id UUID FK, display_name TEXT, nickname TEXT, joined_at TIMESTAMPTZ); POST /chats/:chatId/name-twins { nicknames: string[] } -> { groups: [{ signature: string, members: [{ index, nickname, normalized }] }] }; GET /chats/:chatId/name-twins reads chat_members where chat_id = $1 ordered by joined_at. Index on chat_members(chat_id, joined_at).",
    steps: [
      ["Normalize nicknames", "For each nickname call normalize('NFC'), trim whitespace, lowercase, and remove characters the product ignores such as spaces and punctuation. Keep the original nickname and member index alongside the normalized text for display."],
      ["Build canonical signature", "Count each code point into a Map, sort entries by code point, and serialize as sorted 'char:count' pairs for arbitrary Unicode. For a fixed Latin alphabet an array of 26 counts joined by commas is faster."],
      ["Group via hash map", "Iterate members, compute the signature, and append to a Map keyed by that signature. Each nickname is inserted once, so grouping is linear in total characters plus the cost of producing signatures."],
      ["Filter and rank groups", "Keep only buckets with at least two members. Expose a readable canonical form such as sorted letters, and sort groups by size descending then canonical key so responses are stable."],
      ["Handle empties and duplicates", "Skip members whose normalized nickname is empty or below the product minimum length, returning them in an ignored list. Exact duplicate nicknames share a signature and should be labeled as identical rather than anagrams."],
      ["Persist and fetch roster", "Load nicknames for the chat in one indexed query ordered by joined_at and compute groups on demand. Avoid N+1 queries if the UI requests twins for many chats at once."],
      ["Expose and test", "Add POST for ad-hoc lists and GET for stored rosters, return member counts, and write tests for accents, mixed case, spaces, empty nicknames, and deterministic ordering."]
    ],
    complexity: {
      time: "O(N * L log L) with comparison sorting of code points per nickname (N nicknames of max length L); O(N * L) expected using counting signatures for bounded alphabets, or O(N * L log L) for arbitrary Unicode.",
      space: "O(N * L) to store normalized strings and bucket entries plus O(N) map overhead."
    },
    edgeCases: [
      "Case, spaces, and punctuation differ between nicknames like 'Chat Bot' and 'chatbot!': define an explicit normalization policy and keep original text for display while grouping by normalized form.",
      "Unicode combining marks and emoji: normalize to NFC so composed and decomposed forms of 'é' match, and iterate code points so emoji are not split into surrogate halves.",
      "Empty or whitespace-only nicknames all produce the same empty signature: exclude them from twin groups and report them separately, otherwise blank nicknames become one giant false group.",
      "Hash collisions must not merge groups: use the full sorted signature string (or sorted character-count pairs) as the Map key rather than a short digest if correctness is required."
    ],
    starter: `export function anagramGroups(nicknames) {
  const buckets = new Map();
  nicknames.forEach((raw, index) => {
    const normalized = raw.normalize('NFC').toLowerCase().replace(/[^\\p{L}\\p{N}]/gu, '');
    if (!normalized) return; // ignore empty normalized nicknames
    const signature = Array.from(normalized).sort().join('');
    if (!buckets.has(signature)) buckets.set(signature, []);
    buckets.get(signature).push({ index, nickname: raw, normalized });
  });
  return [...buckets.entries()]
    .filter(([, members]) => members.length > 1)
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([signature, members]) => ({ signature, members }));
}`,
    resources: [
      "Hash map frequency counting and canonical keys for grouping anagrams",
      "JavaScript Map iteration order and localeCompare for deterministic sorting",
      "Unicode normalization forms NFC/NFD and code point iteration in JavaScript"
    ],
    hints: [
      "Nudge: Two nicknames are twins if one can be rearranged into the other. What single value can you compute for each nickname so twins compute the same value?",
      "Approach: Normalize each nickname, sort its code points into a signature, bucket member objects in a Map by that signature, then keep only buckets of size two or more.",
      "Edge cases / pseudocode: strip punctuation, normalize NFC, skip empties, iterate code points for emoji; sort result groups by size desc then signature for stable output; full signature avoids digest collisions."
    ],
    tests: [
      "POST with ['Dance Bot', 'bot dance', 'quiet kid'] returns one group containing indexes 0 and 1 with signature 'abcdenot' and excludes 'quiet kid'.",
      "'Chat Bot', 'chatbot!', and 'Bot Chat' all land in one group with signature 'abchott'.",
      "Nicknames that normalize to empty strings or only punctuation are excluded from groups and never throw.",
      "Equal-size groups come back in deterministic order, and composed vs decomposed accented nicknames match after NFC normalization."
    ],
    playground: "anagram",
    xp: 95,
    topics: ["Hash", "String"]
  },

  61: {
    summary: "Build a concert gate scanner backend that accepts ticket IDs as fans enter and rejects the first duplicate scan in O(1) average time. The core primitive is a hash set membership test performed atomically so two gates cannot both admit the same ticket. The engineering challenge is combining speed with correctness under concurrent scans, retries, and a stream of forged or malformed IDs.",
    stack: ["Node.js", "TypeScript", "Fastify", "Redis", "PostgreSQL", "Zod"],
    architecture: [
      ["Scanner Client", "Sends signed ticket payloads from handheld scanners with device ID and a retry-safe scan request ID."],
      ["Gate Scan API (Fastify)", "Validates payload shape, verifies ticket signature, and invokes the admission service."],
      ["Admission Service", "Uses Redis SADD on the event's scanned set as the atomic first-seen check, distinguishing new scans from duplicates."],
      ["Audit Store (PostgreSQL)", "Records accepted scans and duplicate attempts with gate, device, and timestamp for reconciliation and stats."],
      ["Stats Stream", "Publishes accepted and duplicate counts to a gate dashboard over WebSocket or SSE."]
    ],
    dataModel: "tickets(ticket_id TEXT PK, event_id UUID, holder_name TEXT, issued_at TIMESTAMPTZ, revoked BOOLEAN DEFAULT false); scans(id BIGSERIAL PK, ticket_id TEXT, event_id UUID, gate_id TEXT, device_id TEXT, result TEXT CHECK (result IN ('accepted','duplicate','invalid')), scanned_at TIMESTAMPTZ); Redis SET event:{eventId}:scanned stores accepted ticket IDs, and event:{eventId}:first:{ticketId} stores JSON metadata. POST /events/:eventId/scan { ticketId, gateId, deviceId, requestId } -> 200 { status: 'accepted', firstScannedAt } or 409 { status: 'duplicate', firstScannedAt, gateId }.",
    steps: [
      ["Validate and verify", "Parse the request with a Zod schema requiring ticketId, gateId, and eventId, then verify the ticket ID format or signature and confirm it was issued for this event before touching the set. Invalid tickets should never pollute the scanned set."],
      ["Make the check atomic", "Run SADD event:{eventId}:scanned ticketId in Redis, which returns 1 for a new member and 0 for a duplicate, and use a small Lua script to also store first-scan metadata in the same round trip. One atomic call replaces separate EXISTS then ADD steps that race under concurrent gates."],
      ["Respond to duplicates", "When SADD returns 0, read first-scan metadata from the companion hash and return 409 with gate, timestamp, and holder name so staff can resolve the conflict. Record the duplicate attempt in the audit table."],
      ["Persist accepted scans", "On a new scan write an accepted row using an idempotent upsert on (event_id, ticket_id) where result = 'accepted'. If the database write fails after Redis accepted it, retry with the same requestId or compensate by removing the set member."],
      ["Recover state", "On service start or Redis eviction, rebuild the event's scanned set from accepted rows in PostgreSQL, and set a TTL slightly longer than the event duration so keys clean themselves up."],
      ["Expose stats and UI", "Return scan latency and duplicate-rate endpoints, and render a gate dashboard that flashes red for duplicates and shows the first-seen gate and time."]
    ],
    complexity: {
      time: "O(1) average per scan for the Redis set membership test and O(1) average for the JS Set fallback; persistence is a single indexed insert. O(n) total for n scans.",
      space: "O(n) in the number of unique tickets scanned for the set plus metadata, with TTL reclaiming memory after the event."
    },
    edgeCases: [
      "The same valid ticket is scanned at two gates simultaneously: only one SADD can return 1, so exactly one gate gets accepted and the other gets 409 with duplicate details; never implement this as a read-then-write pair.",
      "A scanner retries after a timeout on a request that actually succeeded: return the original accepted result for the same requestId using an idempotency record rather than falsely reporting a duplicate.",
      "Forged, revoked, or wrong-event ticket IDs: validate signature and event association before adding to the set, otherwise an attacker can lock out real tickets by pre-scanning their IDs.",
      "Redis restarts or evicts the key mid-event: rebuild from PostgreSQL accepted scans and briefly pause scans or rely on a database unique constraint so duplicates cannot slip through."
    ],
    starter: `export function createGateScanner() {
  const seen = new Map(); // ticketId -> first scan metadata
  return {
    scan(ticketId, meta = {}) {
      if (typeof ticketId !== 'string' || ticketId.length === 0) {
        throw new Error('Invalid ticket ID');
      }
      if (seen.has(ticketId)) {
        return { status: 'duplicate', first: seen.get(ticketId) };
      }
      const record = { ...meta, scannedAt: new Date().toISOString() };
      seen.set(ticketId, record);
      return { status: 'accepted', first: record };
    },
    get size() { return seen.size; }
  };
}`,
    resources: [
      "Hash set membership, collision handling, and average-case O(1) lookup",
      "Redis SADD atomicity, Lua scripts, and TTL for event-scoped sets",
      "Idempotency keys and database unique constraints for retry-safe writes"
    ],
    hints: [
      "Nudge: The first scan of a ticket succeeds and every later scan must fail. Which data structure answers 'have I seen this ID before?' without scanning the whole history?",
      "Approach: Keep a set of admitted IDs. Use Redis SADD because it returns whether the member was newly added atomically; fall back to a JS Map/Set with a first-scan metadata lookup for the local playground.",
      "Edge cases / pseudocode: validate ticket before insertion; make duplicate response include first-scan info; protect retries with requestId; rebuild set from DB if Redis loses data; never do EXISTS followed by ADD."
    ],
    tests: [
      "Scanning ticket 'T-100' twice returns accepted on the first call and duplicate with the original gate metadata on the second.",
      "Two concurrent scan requests for the same ticket produce exactly one 200 accepted and one 409 duplicate, with one accepted row in PostgreSQL.",
      "Malformed, revoked, or wrong-event tickets return 4xx and never appear in the scanned set or block a later valid scan.",
      "After flushing Redis, scanning a previously accepted ticket is still rejected as duplicate because the set rebuilds from accepted database rows."
    ],
    playground: "duplicate-scan",
    xp: 90,
    topics: ["Hash", "Array"]
  },

  62: {
    summary: "Build an interactive Reverse Polish Notation calculator that evaluates postfix expressions like '3 4 + 2 *' without parentheses and shows every stack transition. RPN is how compilers and stack machines actually evaluate arithmetic, making it a clean exercise in stacks and operator precedence avoidance. The core challenge is tokenizing real user input, handling malformed expressions with precise errors, and matching integer division and negative-number semantics.",
    stack: ["React", "TypeScript", "Vite", "Zustand", "Vitest"],
    architecture: [
      ["ExpressionBar (React)", "Accepts loose input like '8 2 / 3 +', supports keyboard entry, and displays a tokenized preview."],
      ["Tokenizer", "Splits on whitespace, validates numeric and operator tokens, and assigns character positions for error messages."],
      ["RPN Engine", "Runs a stack machine step by step, emitting frames with stack contents, operands, operator, and result for visualization."],
      ["History Store (Zustand)", "Keeps expression history, last valid result, and undo of the last token."],
      ["StackVisualizer", "Animates push and pop operations and shows the grumpy error banner when an expression is invalid."]
    ],
    dataModel: "Token { type: 'number' | 'operator', value: number | '+' | '-' | '*' | '/', raw: string, position: number }; EvalFrame { index: number, token: Token, stackBefore: number[], stackAfter: number[], error?: string }; EvalResult { ok: boolean, value?: number, frames: EvalFrame[], error?: { code: 'EMPTY' | 'UNDERFLOW' | 'DIV_ZERO' | 'LEFTOVER' | 'BAD_TOKEN' | 'NON_FINITE', tokenIndex, message } }. Keep history in localStorage as { expression, value, at }[].",
    steps: [
      ["Tokenize input", "Trim the expression, return EMPTY when it is blank, otherwise split on whitespace and classify each part: exact operators + - * / are operators, and anything else must parse as a finite base-10 number with a regex guard that rejects 'Infinity', 'NaN', and hex like '0x10' unless intentionally supported."],
      ["Reject unknown tokens early", "If a token is neither a supported operator nor a valid finite number, return BAD_TOKEN with its index and raw text. Supporting signed numbers like '-3' means treating '-3' as a number token rather than an operator."],
      ["Run the stack machine", "For a number push it. For an operator pop the top value as the right operand and the next as the left; if fewer than two values exist return UNDERFLOW with the token index. Compute left op right and push the result."],
      ["Define division and overflow", "Use Math.trunc(left / right) for integer-style division toward zero, or keep consistent floating-point division; either way check right === 0 and return DIV_ZERO. After every operation verify Number.isFinite(result) to catch overflow to Infinity."],
      ["Require one final value", "After all tokens are processed, if the stack has more than one value return LEFTOVER listing the remaining stack so '1 2' explains that an operator is missing. If the stack is empty for a non-empty expression, report UNDERFLOW."],
      ["Record visualization frames", "Clone the stack before and after each token so the UI can step forward and backward through evaluation. Keep frames lightweight and recompute from the expression on demand instead of storing them in history."],
      ["Wire keyboard UX", "Provide big operator buttons that append tokens, Enter to evaluate, Escape to clear, and render the final result with a grumpy remark when the user asks for parentheses or triggers an error."]
    ],
    complexity: {
      time: "O(T) where T is the number of tokens, since each token is pushed or popped at most once; tokenization itself is O(n) in input characters.",
      space: "O(T) for the evaluation stack in the worst case (all operands before operators) plus O(T) if retaining step frames for the visualizer."
    },
    edgeCases: [
      "Operator appears with fewer than two operands such as '5 +': detect before reading the second pop and report UNDERFLOW instead of producing NaN from undefined.",
      "Division by zero, including '5 0 /' or '-0': check the denominator explicitly and return DIV_ZERO rather than Infinity.",
      "Negative numbers versus subtraction: '-3 4 +' should treat '-3' as a number, while '5 3 -' treats '-' as an operator; classify by full token match so the two never collide.",
      "Whitespace quirks and trailing operands: collapse multiple spaces, reject empty input, and ensure '3 4 + 2' returns LEFTOVER rather than silently dropping the extra value."
    ],
    starter: `export function evaluateRPN(expression) {
  const stack = [];
  const tokens = expression.trim().split(/\\s+/).filter(Boolean);
  if (!tokens.length) return { ok: false, error: 'EMPTY' };
  const ops = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => (b === 0 ? null : Math.trunc(a / b)) };
  for (const raw of tokens) {
    if (raw in ops) {
      if (stack.length < 2) return { ok: false, error: 'UNDERFLOW' };
      const right = stack.pop(), left = stack.pop(), result = ops[raw](left, right);
      if (result === null) return { ok: false, error: 'DIV_ZERO' };
      stack.push(result);
    } else {
      const num = Number(raw);
      if (!Number.isFinite(num)) return { ok: false, error: 'BAD_TOKEN ' + raw };
      stack.push(num);
    }
  }
  return stack.length === 1 ? { ok: true, value: stack[0] } : { ok: false, error: 'LEFTOVER', stack };
}`,
    resources: [
      "Reverse Polish Notation and stack machine evaluation",
      "Shunting-yard algorithm as the inverse infix-to-postfix transformation",
      "JavaScript number parsing pitfalls: Number(''), finite checks, Math.trunc vs Math.floor for negatives"
    ],
    hints: [
      "Nudge: Read the expression left to right. Numbers go onto a stack; when an operator appears, which two stack items does it consume and in what order?",
      "Approach: Push numbers as you scan tokens. For an operator, guard stack length >= 2, pop right then left, compute left op right, and push the result. At the end the stack must hold exactly one value.",
      "Edge cases / pseudocode: whitespace split with filter(Boolean); Math.trunc(-7/2) = -3; reject b === 0 before dividing; reject Infinity results; check stack length for underflow and leftover operands."
    ],
    tests: [
      "'3 4 + 2 *' evaluates to 14 and '5 1 2 + 4 * + 3 -' evaluates to 14 with a single final stack value.",
      "'7 2 /' returns 3 under integer division toward zero, and '-7 2 /' returns -3 rather than -4.",
      "'5 +' returns UNDERFLOW, '5 0 /' returns DIV_ZERO, '3 4 + 2' returns LEFTOVER, and '3 x +' returns BAD_TOKEN.",
      "Each successful evaluation emits one frame per token whose stackAfter equals the next frame's stackBefore, and the last frame holds one result."
    ],
    playground: "stack-expr",
    xp: 115,
    topics: ["Stack", "String"]
  },

  63: {
    summary: "Build a forecast tool that, for every day in a temperature history, reports how many days until a strictly warmer day arrives, or 0 if none does. This is the classic daily-temperatures monotonic stack pattern used to spot streaks in time-series dashboards. The challenge is recognizing which stack invariant removes redundant comparisons, then proving each index is pushed and popped only once.",
    stack: ["React", "TypeScript", "Vite", "Chart.js", "Vitest"],
    architecture: [
      ["ForecastInput", "Accepts or generates a temperature series, validates numeric values, and triggers computation."],
      ["Hotter Day Solver", "Maintains a monotonic decreasing stack of day indices and fills the waits array in one pass."],
      ["Forecast Store", "Holds series, waits, max wait, and hovered day for linked chart and table highlighting."],
      ["TemperatureChart (Chart.js)", "Plots bars or a line for temperatures and overlays wait badges on each day."],
      ["ResultTable", "Lists day, temperature, and days-until-warmer, rendering zero as 'no warmer day'."]
    ],
    dataModel: "DailyTemp { day: number, tempC: number }; solver input number[] -> waits number[] where waits[i] is the smallest j > i with temps[j] > temps[i] and the value is j - i, else 0. UI state { temps: number[], waits: number[], selectedDay: number | null }; optional persisted forecast_runs(id, city, temps JSONB, waits JSONB, created_at).",
    steps: [
      ["Validate series", "Check that input is an array of finite numbers; allow negative and decimal Celsius values and return an empty array for empty input. Decide whether empty input shows a message or an empty result, and keep that behavior consistent between UI and solver."],
      ["Initialize structures", "Create a result array filled with zeros for every day and an empty index stack. The stack holds indices of days whose next warmer day has not been found yet, with temperatures strictly decreasing from bottom to top."],
      ["Scan with monotonic stack", "For each day i from 0 to n - 1, while the stack is non-empty and temps[i] > temps[stack[stack.length - 1]], pop j and set waits[j] = i - j. Then push i. The current day resolves every earlier unresolved day that it is strictly warmer than."],
      ["Handle equal temperatures", "Use strict greater-than so a day with the same temperature does not count as warmer; equal-temperature days remain on the stack until a strictly higher value arrives. Using >= instead of > is the classic wrong answer for inputs like [70, 70, 71]."],
      ["Leave unresolved days as zero", "Days still on the stack after the scan have no warmer day to the right, so their result stays 0. Optionally expose null internally for 'never' and format 0 as a dash in the UI."],
      ["Annotate the visualization", "Render the temperature series with Chart.js and highlight the next warmer day for whichever bar is hovered, drawing a connector arrow whose length equals the wait value."],
      ["Test and cache", "Compare the solver against an O(n^2) brute-force reference on random arrays, then cache recent city series in localStorage and keep the table synchronized with chart hover state."]
    ],
    complexity: {
      time: "O(n) because each index is pushed onto the stack exactly once and popped at most once, even though the inner while loop looks nested.",
      space: "O(n) for the stack in the worst case (strictly decreasing temperatures) and O(n) for the output waits array; O(1) extra beyond those."
    },
    edgeCases: [
      "Equal consecutive temperatures such as [70, 70, 71]: waits are [2, 1, 0] using strict comparison; using >= wrongly gives [1, 1, 0].",
      "Strictly decreasing temperatures like [90, 80, 70] leave every index on the stack and must return all zeros without overflowing.",
      "Empty or one-day input: return [] or [0] respectively, and make the UI show 'no data' rather than crashing the chart.",
      "Non-numeric or missing entries from CSV import: reject or coerce them before solving, and never let NaN enter the monotonic stack because all comparisons with NaN are false and silently produce zeros."
    ],
    starter: `export function daysUntilWarmer(temps) {
  const waits = new Array(temps.length).fill(0);
  const stack = []; // indices awaiting a warmer day; temps decrease bottom -> top
  for (let i = 0; i < temps.length; i++) {
    while (stack.length > 0 && temps[i] > temps[stack[stack.length - 1]]) {
      const prev = stack.pop();
      waits[prev] = i - prev;
    }
    stack.push(i);
  }
  return waits;
}`,
    resources: [
      "Monotonic stack pattern and next greater element problems",
      "Amortized analysis: why a nested loop can still be O(n)",
      "Chart.js mixed charts and annotation-style callouts"
    ],
    hints: [
      "Nudge: For a new temperature, which earlier days does it immediately answer? They are exactly the unresolved days with a lower temperature sitting on top of your stack.",
      "Approach: Keep indices on a stack whose temperatures are strictly decreasing. While today is hotter than the stack top, pop that day and record i - poppedIndex; then push today's index.",
      "Edge cases / pseudocode: strict > not >=; unresolved indices stay 0; empty input returns []; each index pushed once and popped once so total work is O(n)."
    ],
    tests: [
      "For [73, 74, 75, 71, 69, 72, 76, 73] the waits are [1, 1, 4, 2, 1, 1, 0, 0].",
      "For [70, 70, 71] the waits are [2, 1, 0], confirming equal temperatures are not warmer.",
      "Strictly decreasing input [90, 80, 70] returns [0, 0, 0] and strictly increasing [60, 61, 62] returns [1, 1, 0].",
      "A randomized 100,000-day input finishes quickly, and 200 short random cases match an O(n^2) brute-force solver."
    ],
    playground: "monotonic-stack",
    xp: 120,
    topics: ["Stack", "Array"]
  },

  64: {
    summary: "Build a backend simulation of a Monday morning coffee line where customers arrive at known minutes, have limited patience for waiting, and are served one at a time by a single barista. Queue simulations power staffing and wait-time models for service counters and ticket desks. The core challenge is advancing simulated time in the right order so arrivals, patience-based abandonments, and service completions interact exactly as they would in a real queue.",
    stack: ["Node.js", "TypeScript", "Fastify", "Zod", "Vitest"],
    architecture: [
      ["Simulation API (Fastify)", "Validates customer arrivals, service times, and patience, runs the simulation, and returns per-customer outcomes plus summary metrics."],
      ["Minute Clock", "Advances integer minutes, skipping idle gaps when the barista and queue are both empty, and releases the barista when service finishes."],
      ["FIFO Line", "Stores waiting customers in arrival order and starts the front customer whenever the barista is idle."],
      ["Patience Enforcer", "Removes waiting customers whose elapsed wait has reached their patience limit before service starts."],
      ["Metrics Aggregator", "Computes served and abandoned lists, average wait among served customers, peak queue length, and total minutes."]
    ],
    dataModel: "POST /coffee-line/simulate { customers: [{ id, arrivalMin, patienceMin, serviceMin }] } -> { served: Result[], abandoned: Result[], avgWaitMin: number | null, peakQueueLength: number, totalMinutes: number }. Result { id, arrivalMin, patienceMin, serviceMin, waitMin?, serviceStartMin?, serviceEndMin? }. Times are non-negative integers; serviceMin >= 1; patienceMin >= 0 means the maximum minutes a customer will wait. Arrival ties are served in request order.",
    steps: [
      ["Validate and sort customers", "Reject negative arrivals, non-integer minutes, or serviceMin below 1. Sort a copy by arrivalMin ascending, preserving input order for ties so same-minute arrivals join the line in a deterministic sequence."],
      ["Define minute semantics", "At each integer minute t: release the barista if service ended by t, enqueue every arrival with arrivalMin === t at the tail, and if the barista is idle start the front customer immediately with wait t - arrivalMin. Then any customer still waiting whose elapsed wait t - arrivalMin is at least patienceMin abandons before t + 1. This makes patience the maximum full minutes a customer will wait."],
      ["Advance the clock", "After processing a minute, increment t by 1. If the barista is idle and the queue is empty while arrivals remain, jump t directly to the next arrivalMin; otherwise a sparse schedule would waste iterations on idle minutes."],
      ["Record outcomes", "For a served customer compute waitMin = serviceStartMin - arrivalMin, serviceStartMin = t, and serviceEndMin = t + serviceMin; remove them from the queue so they are no longer checked for abandonment. Record abandoned customers with the minute they left and do not count them in wait averages."],
      ["Track queue metrics", "Increment peakQueueLength whenever a customer is enqueued and compare after abandonment checks so the metric reflects the real waiting line. Count totalMinutes until the last customer is served or has abandoned and the barista is idle."],
      ["Compute summary", "Average wait is the sum of waitMin over served customers divided by served count, or null when nobody was served. Also return abandonment rate so staffing experiments can compare scenarios."],
      ["Expose and visualize", "Return per-customer timelines and summary metrics from the endpoint, and render a Gantt-style bar chart in the playground showing service intervals and abandonment markers."]
    ],
    complexity: {
      time: "With a straightforward minute loop that rescans the waiting line, O(n log n + T * Q) where T is simulated minutes and Q is the maximum queue length; skipping idle gaps bounds T by active service and waiting time. Using an event-driven expiry min-heap or integer expiry buckets reduces it to O(n log n) for sorting plus expiry and service events.",
      space: "O(n) for the queue, sorted arrivals, and result records."
    },
    edgeCases: [
      "patienceMin = 0: a customer arriving while the barista is busy abandons immediately, while one arriving when the barista is idle is started before the abandonment check and gets served with wait 0.",
      "A customer whose patience exactly equals the wait until the barista frees up is still served; one minute less patience causes abandonment, so state and test the comparison direction explicitly.",
      "Multiple arrivals in the same minute: enqueue all of them before starting service, and serve them in input order so the FIFO rule is deterministic.",
      "Zero service time, negative values, or an empty customer list: reject serviceMin < 1, return empty results with avgWaitMin null and totalMinutes 0 for no customers, and never divide by zero."
    ],
    starter: `// Minute-by-minute FIFO simulation; patienceMin is max full minutes willing to wait.
export function simulateCoffeeLine(customers) {
  const line = [...customers].sort((a, b) => a.arrivalMin - b.arrivalMin);
  const queue = [], served = [], abandoned = [];
  let next = 0, t = 0, busy = false, freeAt = 0, peakQueueLength = 0;
  while (next < line.length || queue.length > 0 || busy) {
    if (busy && t >= freeAt) busy = false;
    if (!busy && queue.length === 0 && next < line.length && t < line[next].arrivalMin) t = line[next].arrivalMin;
    while (next < line.length && line[next].arrivalMin <= t) queue.push(line[next++]);
    if (!busy && queue.length > 0) {
      const c = queue.shift();
      served.push({ ...c, waitMin: t - c.arrivalMin, serviceStartMin: t, serviceEndMin: t + c.serviceMin });
      busy = true; freeAt = t + c.serviceMin;
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      if (t - queue[i].arrivalMin >= queue[i].patienceMin) abandoned.push(queue.splice(i, 1)[0]);
    }
    peakQueueLength = Math.max(peakQueueLength, queue.length);
    t++;
  }
  const avgWaitMin = served.length ? served.reduce((s, c) => s + c.waitMin, 0) / served.length : null;
  return { served, abandoned, avgWaitMin, peakQueueLength, totalMinutes: t };
}`,
    resources: [
      "Queue data structures: FIFO semantics and array-with-head-index vs deque",
      "Discrete-event simulation: ordering arrivals, service completions, and abandonments",
      "Little's Law intuition relating average queue length, arrival rate, and wait time"
    ],
    hints: [
      "Nudge: Who is the only customer the barista can serve right now? What happens to someone who has been standing in line longer than their patience allows?",
      "Approach: Sort arrivals, tick integer minutes, enqueue arrivals, start the front if idle, then remove waiting customers whose wait has reached their patience. Track served and abandoned separately.",
      "Edge cases / pseudocode: jump t to next arrival when idle and empty; patience 0 with busy barista abandons; exact wait equal to patience is served if barista is free; average only served customers; reject serviceMin <= 0."
    ],
    tests: [
      "With arrivals spaced far apart, every customer is served with waitMin 0, abandoned is empty, and avgWaitMin is 0.",
      "A customer with patienceMin 0 arriving while the barista is busy is abandoned, while one arriving when the barista is idle is served with waitMin 0.",
      "A customer whose patience equals the wait until the barista frees up is served, and one with one minute less patience is abandoned instead.",
      "avgWaitMin equals the mean wait of served customers only (null if none served), and peakQueueLength reflects the largest waiting line after abandonment checks."
    ],
    playground: "queue-sim",
    xp: 105,
    topics: ["Queue"]
  },

  65: {
    summary: "Build a sleep-tracking backend that maintains the average of the last k nightly sleep scores in O(1) per reading using a circular queue and a running sum. Streaming moving averages power health dashboards, alert thresholds, and smoothing of noisy sensor data. The challenge is keeping the ring buffer, count, and sum synchronized when the stream starts, wraps around, and receives restated or invalid readings.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Redis"],
    architecture: [
      ["Reading Ingest API (Fastify)", "Validates user ID, night date, score range, and window size, then appends the score to the user's rolling window."],
      ["Circular Buffer Window", "Fixed-size ring of k slots with head index, logical count, and running sum that evicts the oldest value on overflow."],
      ["Window State Store (Redis)", "Persists per-user ring state as a compact hash/array with a TTL so restarts resume without losing the current window."],
      ["Sleep Log (PostgreSQL)", "Immutable table of nightly readings used to rebuild the window after cache loss or for historical queries."],
      ["Average Endpoint", "Returns current average, window size, and optional per-reading moving average series for charting."]
    ],
    dataModel: "sleep_readings(id BIGSERIAL PK, user_id UUID, night_date DATE, score SMALLINT CHECK (score BETWEEN 0 AND 100), created_at TIMESTAMPTZ, UNIQUE(user_id, night_date)); in-memory MovingAverage { buffer: Float64Array(k), head: number, count: number, sum: number }; Redis key sleep:win:{userId} stores { k, buffer, head, count, sum, lastDate }. GET /sleep/:userId/average -> { average, windowSize, count, k }; POST /sleep/:userId/readings { nightDate, score } -> { average, evicted }.",
    steps: [
      ["Validate window size", "Require k to be a positive integer; reject zero, negative, fractional, or absurdly large values. Validate each reading is a finite number in the documented score range before it can touch the sum."],
      ["Initialize ring state", "Allocate buffer = new Float64Array(k) (or a plain array for non-numeric values), head = 0, count = 0, sum = 0. head points at the next slot to overwrite and also at the oldest element once the buffer is full."],
      ["Append with eviction", "If count === k, subtract buffer[head] from sum so the oldest reading leaves. Write the new value at buffer[head], add it to sum, advance head = (head + 1) % k, and increment count only when count < k."],
      ["Compute average", "Return sum / count when count > 0, and null (not NaN) when no readings exist yet. The average automatically covers available readings before the window fills, which is the expected behavior for new users."],
      ["Persist and recover", "Store ring state in Redis after each update or rebuild it from the latest k rows in sleep_readings ordered by night_date descending. Make ingest idempotent on (user_id, night_date) so retried requests do not insert the same night twice."],
      ["Avoid float drift", "If scores have one decimal place, store them as integer tenths in the sum or periodically recompute sum from the buffer; otherwise repeated additions and subtractions leave tiny errors such as 78.30000000000001."],
      ["Expose history and UI", "Return the moving average after each reading so the frontend draws a smoothed line over raw nightly scores, and add tests for wrap-around, partial windows, duplicate nights, and k = 1."]
    ],
    complexity: {
      time: "O(1) per reading: one evicted lookup, one write, one addition, one modulo, and one division for the average.",
      space: "O(k) per active user for the circular buffer plus O(1) metadata; O(n) total persisted readings in PostgreSQL."
    },
    edgeCases: [
      "k = 1: each new reading first subtracts the previous value, then writes, so the average always equals the latest score.",
      "Fewer than k readings exist: divide by count, not by k, and return null rather than NaN before the first reading.",
      "Restated or duplicate nights: enforce the unique (user_id, night_date) constraint and either reject duplicates or replace the prior value while recomputing from the stored window; never double-count the same night.",
      "Non-finite values such as NaN, Infinity, or numeric strings: reject with 422 before modifying the buffer, because one NaN poisons sum forever until the window turns over."
    ],
    starter: `export function createMovingAverage(k) {
  if (!Number.isInteger(k) || k <= 0) throw new RangeError('k must be a positive integer');
  const buffer = new Float64Array(k);
  let head = 0, count = 0, sum = 0;
  return {
    push(value) {
      if (!Number.isFinite(value)) throw new TypeError('value must be finite');
      if (count === k) sum -= buffer[head];
      else count++;
      buffer[head] = value;
      sum += value;
      head = (head + 1) % k;
      return this.average();
    },
    average() { return count === 0 ? null : sum / count; },
    get size() { return count; },
  };
}`,
    resources: [
      "Circular buffer / ring buffer index arithmetic: head = (head + 1) % k",
      "Streaming moving averages with a running sum and eviction",
      "Floating-point precision in JavaScript and integer-scaled alternatives"
    ],
    hints: [
      "Nudge: You only ever need the last k values, and the oldest one is always the next slot to be overwritten. What single number must be adjusted when that oldest value leaves?",
      "Approach: Keep a fixed array of size k, a head pointer, a logical count, and a running sum. On push, subtract the buffer[head] value only if the buffer is full, write the new value at head, advance head modulo k, and return sum / count.",
      "Edge cases / pseudocode: count < k means no subtraction and average over count; count === k => sum -= buffer[head]; head = (head + 1) % k; reject non-finite values before mutating state."
    ],
    tests: [
      "With k = 3, pushing 80, 90, 70, 60 yields averages 80, 85, 80, and 73.333..., so the evicted 80 no longer contributes.",
      "Before the buffer fills, average divides by the number of readings pushed, and a fresh instance returns null.",
      "k = 1 always returns the most recent score, and push(NaN) throws without changing count, sum, or average.",
      "Pushing 10,000 random scores matches a naive last-k slice mean within 1e-9 at every step while keeping O(1) work per push."
    ],
    playground: "circular-queue",
    xp: 125,
    topics: ["Queue", "Sliding Window", "Array"]
  },

  66: {
    summary: "Build a backend service that merges k pre-sorted priority boarding groups into one final boarding order using a min-heap for k-way merge. Airlines rank passengers within groups by status, fare class, and seat zone, and merging already-sorted lists is far faster than re-sorting everyone. The challenge is maintaining heap invariants across k cursors, breaking ties deterministically by group order, and streaming results without copying huge arrays.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Boarding API (Fastify)", "Fetches each group's sorted passenger list, invokes the k-way merge, and returns or streams the unified queue."],
      ["Group Loader", "Streams passengers per group ordered by position so the merger never holds all passenger objects in memory."],
      ["Min-Heap of Group Heads", "Holds at most one candidate per non-empty group keyed by priority score and tie-breakers."],
      ["Merge Iterator", "Pops the global minimum, emits it, advances that group's cursor, and pushes the next passenger from the same group."],
      ["Boarding Order Store (PostgreSQL)", "Persists groups and passenger sequence positions and optionally caches the final merged order per flight."]
    ],
    dataModel: "flights(id UUID PK, number TEXT, depart_at TIMESTAMPTZ); boarding_groups(id UUID PK, flight_id UUID FK, group_order INT, label TEXT); boarding_entries(group_id UUID FK, position INT, passenger_id UUID, priority_score INT, seat_zone TEXT, PRIMARY KEY(group_id, position)). Each group is pre-sorted ascending by (priority_score, position). POST /flights/:id/merge-queue -> { order: Entry[], totalPassengers }; Entry { passengerId, groupId, groupOrder, position, priorityScore }.",
    steps: [
      ["Validate sorted inputs", "Skip empty groups, and optionally verify consecutive keys are non-decreasing so corrupt data fails loudly instead of producing a wrong order. Define one comparator: priorityScore ascending, then groupOrder ascending, then position ascending."],
      ["Seed the heap", "Push one node per non-empty group containing { value: group[0], groupIndex: 0, itemIndex: 0 } into a binary min-heap keyed by the shared comparator. Heap size is at most k, and each node knows which group to pull its successor from."],
      ["Pop and advance", "While the heap is non-empty, pop the minimum node, append its passenger to the output, and if that group has another element push { value: group[itemIndex + 1], groupIndex, itemIndex: itemIndex + 1 }. Each pop pairs with at most one push, keeping the heap balanced."],
      ["Break ties deterministically", "Include groupOrder in every heap comparison so two passengers with identical priority scores never reorder between requests. For equal keys inside a group, position is the final tie-breaker, giving a stable total order."],
      ["Stream instead of materialize", "Implement the merger as a generator or async iterator yielding one passenger at a time so the API can send newline-delimited JSON or paginate without allocating the full merged array. Only k heap nodes need to live in memory."],
      ["Persist or cache order", "Store the merged result or a boarding version per flight, and invalidate it when a group member is added, removed, or reordered. For resumable boarding, checkpoint the index per group instead of only the global position."],
      ["Test and expose", "Include group labels in the response, add unit tests for empty groups, a single group, many groups, and equal keys, and compare every result against a concatenate-then-sort reference."]
    ],
    complexity: {
      time: "O(N log k) where N is the total number of passengers and k is the number of groups: each of the N pops performs at most one O(log k) heap push and the heap never exceeds k nodes. Seeding costs O(k).",
      space: "O(k) for the heap plus O(N) if output is materialized as an array; streaming as an iterator uses O(k) extra space."
    },
    edgeCases: [
      "Empty groups or more groups than passengers: skip empty arrays before seeding so no placeholder node ever reaches the comparator.",
      "Equal priority keys across groups: the comparator must fall through to groupOrder and then position; otherwise arbitrary heap tie behavior makes boarding order vary between runs.",
      "A single group with all passengers: the heap stays size 1 and output must match the group's existing order exactly without unnecessary re-sorting.",
      "Very large k or N: O(N log k) still beats a full O(N log N) sort, but stream results, write the sift operations iteratively, and avoid recursive heap routines on giant inputs."
    ],
    starter: `import { MinHeap } from './min-heap.js'; // MinHeap(compare(a, b)) with push, pop, size
// groups: array of passenger arrays, each sorted by (priorityScore, position)
export function mergeBoardingGroups(groups) {
  const compare = (a, b) => a.value.priorityScore - b.value.priorityScore
    || a.groupOrder - b.groupOrder || a.itemIndex - b.itemIndex;
  const heap = new MinHeap(compare);
  groups.forEach((items, groupIndex) => {
    if (items.length > 0) {
      heap.push({ value: items[0], groupIndex, groupOrder: groupIndex, itemIndex: 0 });
    }
  });
  const merged = [];
  while (heap.size > 0) {
    const node = heap.pop();
    merged.push({ ...node.value, groupIndex: node.groupIndex });
    const nextIndex = node.itemIndex + 1;
    const group = groups[node.groupIndex];
    if (nextIndex < group.length) {
      heap.push({ value: group[nextIndex], groupIndex: node.groupIndex, groupOrder: node.groupOrder, itemIndex: nextIndex });
    }
  }
  return merged;
}`,
    resources: [
      "K-way merge with a min-heap (the merge step of external merge sort)",
      "Binary heap sift-up/sift-down invariants and custom comparator functions",
      "Node.js streams and async generators for backpressure-friendly output"
    ],
    hints: [
      "Nudge: Each boarding group is already sorted, so the next passenger in the final queue must be the smallest current head among all groups. How many candidates do you need to compare at once?",
      "Approach: Put the first passenger of every non-empty group into a min-heap keyed by priority. Repeatedly pop the minimum and push the next passenger from that same group.",
      "Edge cases / pseudocode: skip empty groups; comparator = priority asc, groupOrder asc, position asc; heap holds { value, groupIndex, itemIndex }; each pop at most one push; total O(N log k)."
    ],
    tests: [
      "Merging groups [[1,4,7],[2,5,8],[3,6,9]] returns [1..9] in exact ascending order.",
      "With equal priority scores, passengers come out in groupOrder order, and within a group in their original position order.",
      "Empty groups are ignored and merging a single non-empty group returns the same sequence unchanged.",
      "For random sorted groups, output matches concatenating all groups and sorting with the same comparator, and heap size never exceeds the number of non-empty groups."
    ],
    playground: "heap-merge",
    xp: 130,
    topics: ["Heap", "Array"]
  },

  67: {
    summary: "Build a group-chat bot scheduler that spaces repeated commands so each bot command cools down for n intervals before it can fire again, returning the minimum number of chat slots needed and an actual firing timeline. This is the Task Scheduler problem, solved with a max-heap of remaining counts plus a FIFO cooldown queue. The challenge is modeling the cooldown boundary exactly (a command run at slot t is next eligible at t + n + 1) and skipping idle stretches when the cooldown is huge.",
    stack: ["Node.js", "TypeScript", "Fastify", "Redis", "Vitest"],
    architecture: [
      ["Schedule API (Fastify)", "Validates command counts and non-negative integer cooldown n, then returns the minimum intervals and firing timeline."],
      ["Frequency Map", "Aggregates duplicate command IDs into remaining counts and ignores zero-count entries."],
      ["Max-Heap of Ready Commands", "At each slot picks the ready command with the largest remaining count, breaking ties by command ID."],
      ["Cooldown FIFO Queue", "Holds commands already executed in { id, remaining, readyAt } entries; readyAt values are non-decreasing so the queue releases them in order."],
      ["Timeline Builder", "Emits { at, id, readyAt } entries and jumps the clock to the queue front when no command is ready, avoiding per-idle-slot loops."]
    ],
    dataModel: "POST /bots/schedule { cooldown: n, commands: [{ id: string, count: number }] } -> { intervals: number, timeline: [{ at: number, id: string }] }. A command executed at slot at cannot run again before slot at + n + 1, so consecutive runs differ by at least n + 1. intervals is the timestamp after the last execution, including idle slots. Cache a per-chat schedule in Redis keyed by hash of normalized commands and n.",
    steps: [
      ["Aggregate counts", "Validate n is an integer >= 0 and every count is a non-negative integer. Sum duplicate command IDs with a Map, discard zero counts, and compute totalTasks for sanity checks."],
      ["Seed the max-heap", "Push one { id, count } node per distinct command into a max-heap ordered by count descending, then id ascending for deterministic ties. Commands with the largest remaining counts drive the schedule because they create the tightest cooldown pressure."],
      ["Model the cooldown boundary", "After executing command id at slot t with remaining count r - 1 > 0, enqueue { id, count: r - 1, readyAt: t + n + 1 } at the back of a FIFO queue. A task executed at t = 0 with n = 1 can run again at t = 2, with one slot in between."],
      ["Step the clock", "At each loop iteration, if the heap is empty and the cooldown queue is non-empty, jump time to cooldownQueue.front.readyAt. Then move every queued entry with readyAt <= time back into the max-heap, pop the best ready command, record { at: time, id }, and increment time by 1."],
      ["Stop and return", "Terminate when both the heap and cooldown queue are empty; time at that point is the minimum number of intervals, and the timeline carries the slot of every execution. Empty input returns intervals 0 and an empty timeline."],
      ["Sanity-check with the closed form", "The classic formula max(totalTasks, (maxCount - 1) * (n + 1) + numMaxCount) gives the same interval count when all commands must be scheduled; use it in tests, not as the only implementation, because it does not produce a timeline."],
      ["Expose timeline UI and tests", "Render chat slots as a row with command bubbles and gray idle slots derived from gaps in timeline timestamps, and test n = 0, one command, all unique commands, ties, and large n."]
    ],
    complexity: {
      time: "O(E log m) where E is the total number of executions (sum of counts) and m is the number of distinct commands; each execution does O(log m) heap work and O(1) amortized queue work, and idle stretches are skipped with a timestamp jump rather than looped.",
      space: "O(m) for the heap, frequency map, and cooldown queue, plus O(E) for the returned timeline."
    },
    edgeCases: [
      "cooldown n = 0: tasks can run back-to-back in any order, so the answer is totalTasks with no idle slots; readyAt = t + 1 still works.",
      "A single command with count c: output alternates one execution with n idle slots, giving intervals = c + (c - 1) * n; jumping to readyAt avoids looping n times per gap.",
      "Two or more commands tied for the highest remaining count: spread them across separate cycles (for A:3, B:3, n=2 the answer is 8 including two idle slots), and tie-break by id for determinism.",
      "Large n with only a few executions: never allocate an array of length n filled with idle placeholders; timestamps in the timeline make gaps implicit and keep memory O(E)."
    ],
    starter: `import { MaxHeap } from './max-heap.js'; // ordered by count desc, id asc
// cooldown n means the same command needs at least n other slots between runs.
export function scheduleBots(commands, n) {
  const counts = new Map();
  for (const { id, count } of commands) if (count > 0) counts.set(id, (counts.get(id) ?? 0) + count);
  const heap = new MaxHeap((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  for (const [id, count] of counts) heap.push({ id, count });
  const cooldown = []; // FIFO of { id, count, readyAt }, readyAt non-decreasing
  const timeline = [];
  let time = 0;
  while (heap.size > 0 || cooldown.length > 0) {
    if (heap.size === 0) time = Math.max(time, cooldown[0].readyAt);
    while (cooldown.length > 0 && cooldown[0].readyAt <= time) heap.push(cooldown.shift());
    const task = heap.pop();
    timeline.push({ at: time, id: task.id });
    if (task.count > 1) cooldown.push({ id: task.id, count: task.count - 1, readyAt: time + n + 1 });
    time++;
  }
  return { intervals: time, timeline };
}`,
    resources: [
      "LeetCode 621 Task Scheduler and the max-heap plus cooldown-queue simulation",
      "Greedy scheduling: always run the most frequent available task first",
      "JavaScript binary heap comparators with deterministic tie-breakers"
    ],
    hints: [
      "Nudge: At every slot, which ready bot command should go next? The one with the most remaining uses, because it has the least room to wait. What happens to it right after it runs?",
      "Approach: Keep ready commands in a max-heap by remaining count and recently run commands in a FIFO queue with readyAt = slot + n + 1. Each slot release due queue entries, pop the heap max, record it, and requeue it in cooldown if uses remain.",
      "Edge cases / pseudocode: loop while heap or cooldown non-empty; if heap empty jump time to cooldown[0].readyAt; release readyAt <= time; decrement count; push cooldown only when count > 0; return time as intervals."
    ],
    tests: [
      "Commands A:3, B:2 with n = 1 returns intervals 5 with timeline A, B, A, B, A and no idle gaps.",
      "Commands A:3, B:3 with n = 2 returns intervals 8, and no two executions of the same command are within 2 slots of each other.",
      "With n = 0 all commands run consecutively for intervals equal to totalTasks, and commands A:3, B:1 yield intervals 5 with one idle slot.",
      "A single command A:2 with n = 100000 returns intervals 100002 in O(1) heap work and a two-entry timeline with timestamps 0 and 100001."
    ],
    playground: "task-scheduler",
    xp: 135,
    topics: ["Heap", "Queue", "Hash"]
  },

  68: {
    summary: "Build a live signup username checker that stores every taken handle in a trie and instantly suggests the closest free numbered variants when a favorite is snatched. Username sniping is a real-time uniqueness and UX problem where every keystroke triggers a lookup. The challenge is keeping the trie consistent with the database under concurrent signups while generating suggestions whose length, reserved-word, and numeric-suffix rules stay predictable.",
    stack: ["React", "TypeScript", "Node.js", "PostgreSQL", "Trie", "Vitest"],
    architecture: [
      ["SignupForm (React)", "Debounced username input that shows checking, available, taken, reserved, and invalid states plus clickable suggestions."],
      ["Username API (Express/Fastify)", "Exposes GET /usernames/check?u= and POST /users, normalizing input and returning availability with suggestions."],
      ["Username Trie", "In-memory prefix tree of lowercase taken usernames with terminal flags; inserts on successful signup and is rebuilt on boot."],
      ["Suggestion Engine", "Strips trailing digits from a taken handle, starts at the next number, and probes the trie for free variants within length limits."],
      ["Users Store (PostgreSQL)", "Canonical users table with a unique index on the normalized username and a reserved_words table."]
    ],
    dataModel: "users(id UUID PK, username TEXT UNIQUE NOT NULL, username_normalized TEXT UNIQUE NOT NULL, created_at TIMESTAMPTZ); reserved_words(word TEXT PK); TrieNode { children: Map<string, TrieNode>, terminal: boolean }. GET /usernames/check?u=Alice_99 -> { username: 'alice_99', available: false, reason: 'taken' | 'reserved' | 'invalid' | null, suggestions: ['alice_100', 'alice_101'] }. POST /users { username } -> 201 or 409 with fresh suggestions.",
    steps: [
      ["Normalize and validate", "Trim and strip a leading @, apply normalize('NFC') and lowercase, then check length 3-20 against ^[a-z0-9_]+$. Return available false with reason 'invalid' and no suggestions for bad input so the trie is never queried with unsafe characters."],
      ["Build the trie", "Each node has a children Map keyed by character and a terminal boolean. Insert every taken username on service boot and after each successful signup; a lookup walks characters from the root and checks terminal only after consuming the whole string, so prefix names like 'alice' taken while 'alicefan' is still free are handled correctly."],
      ["Check availability", "Walk the normalized username through the trie. If an edge is missing, the name is free unless it is in the reserved set; if the walk completes, availability equals !node.terminal. Suggest variants only when the name is taken or reserved, and keep the check slightly ahead with a 250ms debounce on the client."],
      ["Generate closest suggestions", "Match the username against /^(.*?)(\\d*)$/. Split the trailing number from the stem: if digits exist start at parsedNumber + 1, otherwise start at 1. Probe stem + n in the trie in order, skip reserved words, cap the stem so stem + n stays within 20 characters, and collect up to five free candidates. Fall back to padded variants such as stem + '_1' if numeric probing exhausts the limit."],
      ["Handle the signup race", "Treat the availability check as advisory only. On POST /users insert with the database unique index on username_normalized, and if the insert conflicts return 409 with regenerated suggestions. Insert into the trie only after the database commit so a failed signup never marks a free name as taken."],
      ["Seed and clear reserved names", "Load reserved words such as admin, support, and root from the database or a static Set and check them alongside the trie. Document whether reserved names are excluded from suggestions and test that 'admin1' is allowed while 'admin' is rejected."],
      ["Test and instrument", "Cover inserts, prefix lookups, duplicates, numeric overflow like 'alice99', max-length truncation, and concurrent signup conflicts. Track check latency and trie memory, and rebuild the trie in the background if the process restarts while signups continue."]
    ],
    complexity: {
      time: "O(L) for trie insert and lookup where L is username length (<= 20 here). Generating s suggestions costs O(s * L) in the worst case because each candidate is probed in the trie, with O(1) extra to parse the trailing number.",
      space: "O(total characters stored) across trie nodes plus O(alphabet) per node for the children Map; suggestions need O(s * L) output space."
    },
    edgeCases: [
      "Name is a prefix of existing names, e.g. 'alice' when 'alicefan' is stored: only a terminal node counts as taken, so prefix-only matches must still be available.",
      "Trailing-number edge cases: 'alice99' suggests 'alice100', 'alice9x' has no trailing digits and suggests 'alice9x1', and a numeric-only handle like '12345' needs a safe stem fallback instead of an empty prefix.",
      "Max-length handles have no room to append digits: trim the stem before numbering or switch to a shorter fallback so suggestions never exceed 20 characters or loop forever returning the same truncated string.",
      "Two users submit the same available name at once: both checks can say available, so the database unique constraint decides the winner and the loser receives 409 plus next suggestions; never rely on the trie alone for correctness."
    ],
    starter: `class TrieNode { constructor() { this.children = new Map(); this.terminal = false; } }
export class UsernameTrie {
  constructor(words = []) { this.root = new TrieNode(); words.forEach((w) => this.insert(w)); }
  insert(word) { let node = this.root; for (const ch of word) { if (!node.children.has(ch)) node.children.set(ch, new TrieNode()); node = node.children.get(ch); } node.terminal = true; }
  has(word) { let node = this.root; for (const ch of word) { node = node.children.get(ch); if (!node) return false; } return node.terminal; }
  suggestions(base, reserved = new Set(), maxLen = 20, limit = 5) {
    const match = /^(.*?)(\\d*)$/.exec(base);
    const stem = (match[1] || 'user').slice(0, maxLen - 4);
    let n = match[2] ? Number(match[2]) + 1 : 1;
    const out = [];
    while (out.length < limit && n <= 9999) {
      const candidate = stem + n;
      if (candidate.length >= 3 && !this.has(candidate) && !reserved.has(candidate)) out.push(candidate);
      n++;
    }
    return out;
  }
}`,
    resources: [
      "Trie (prefix tree) data structure: insertion, prefix lookup, and memory trade-offs",
      "Username normalization, reserved-word policies, and database unique constraints",
      "Race conditions between check-then-act endpoints and how unique indexes resolve them"
    ],
    hints: [
      "Nudge: Exact lookup walks from the root following each character. When is a username actually taken, and what does a missing child at some character tell you?",
      "Approach: Store taken usernames as terminal trie nodes. Split a taken name into stem and trailing number, probe stem + nextNumber through the trie until you collect five free candidates, and let the database unique index be the final authority on signup.",
      "Edge cases / pseudocode: validate allowed chars and length; reserved names checked separately; prefix-only node is available; append numbers only when a trailing number exists or start at 1; trim stem to maxLen - digits; re-suggest after a 409 conflict."
    ],
    tests: [
      "Checking a username that exists in the trie returns available false with reason 'taken'; checking a proper prefix of a stored name returns available true.",
      "With 'alice' taken, suggestions starts with 'alice1'; with 'alice9' taken, suggestions starts with 'alice10'; reserved words like 'admin' are rejected and excluded from suggestions.",
      "Invalid characters, length under 3, or names over 20 characters return reason 'invalid' without touching the trie, and long stems produce suggestions no longer than 20 characters.",
      "Two concurrent POST /users requests for the same free name result in one 201 and one 409, and the trie contains exactly one entry after both complete."
    ],
    playground: "trie-username",
    xp: 130,
    topics: ["Trie", "Hash", "String"]
  },

  69: {
    summary: "Build a family-tree tracker that stores relatives in a binary search tree keyed by birth year and member ID, then answers sorted listings, exact searches, and height queries. A BST makes order statistics and range scans natural, and building one around family records shows how ordering choices affect real queries. The core challenge is choosing a total-order comparator that handles same-year relatives and keeping operations iterative so a lopsided tree does not blow the call stack.",
    stack: ["React", "TypeScript", "Vite", "Zustand", "Vitest"],
    architecture: [
      ["RelativeForm (React)", "Collects name, birth year, and optional relation, then submits a member to the BST store."],
      ["FamilyBST", "Maintains root, size, comparator, iterative insert/search, and inorder traversal; exposes height."],
      ["Tree Store (Zustand)", "Holds member records, selected node, query history, and derived layout for the visualization."],
      ["TreeCanvas", "Renders nodes and edges recursively by subtree widths and highlights the search path or inorder sequence."],
      ["Persistence Adapter", "Serializes members to localStorage and rebuilds the BST deterministically on reload."]
    ],
    dataModel: "Member { id: string, name: string, birthYear: number, relation: 'self' | 'parent' | 'child' | 'sibling' | 'grandparent' | 'other' }; BST node { member, left: Node | null, right: Node | null }; key comparison is birthYear ascending, then id ascending so same-year relatives have a deterministic order. family_members(id TEXT PK, name TEXT, birth_year INT, relation TEXT, created_at) for server storage. API of FamilyBST: insert(member) -> boolean, search({ birthYear, id }) -> Member | null, inorder() -> Member[], height() -> number (leaf = 1, empty = 0).",
    steps: [
      ["Define total-order comparator", "Compare birthYear numerically first and fall back to id lexicographically when years tie. Without the tie-breaker, two relatives born in the same year collide silently and one disappears from the tree."],
      ["Implement iterative insert", "If root is null, create the root node and increment size. Otherwise walk left or right according to the comparator until an empty child slot is found, attach the new node, and stop. On comparator result 0, reject the duplicate and leave the tree unchanged."],
      ["Implement iterative search", "Start at root with the target key, move left when target is smaller and right when larger, and return the member when the comparator returns 0. Return null after reaching a null child, and optionally record the visited path for UI highlighting."],
      ["Traverse in sorted order", "Use an explicit stack for iterative inorder traversal: push all left descendants, pop a node into the output, then move to its right child. This returns members sorted by birth year then id without recursion."],
      ["Compute height", "Define height as number of nodes on the longest root-to-leaf path, so an empty tree is 0 and a leaf is 1. Compute it with an iterative postorder stack or a recursive helper that reports stack depth; document the empty-tree convention in the UI."],
      ["Render and test lopsided input", "Draw the tree using computed x positions from inorder ranks and depth for y. Add a stress control that inserts members in ascending birth-year order to show the tree degenerating into a chain with height equal to size."],
      ["Persist and discuss balancing", "Reload by reinserting saved members so the BST shape is reproducible. Explain in the UI that sorted inserts are worst-case O(n) and that production systems would use a self-balancing tree (AVL, red-black) or an indexed database table."]
    ],
    complexity: {
      time: "Average O(log n) for insert and search on randomly ordered keys, worst O(n) per operation when keys arrive sorted or reverse-sorted, which is realistic for birth years. Inorder traversal is O(n) and height is O(n) in the worst case because every node must be visited at least once.",
      space: "O(n) for the nodes; O(h) auxiliary space for search/insert/traversal stacks, where h is tree height, up to O(n) for a degenerate tree."
    },
    edgeCases: [
      "Two members share a birth year: the comparator must use id as a tie-breaker so both can be stored and searched; treating the year alone as the key rejects the second relative.",
      "Inserting members in ascending year order creates a linked list of depth n: every operation becomes O(n), recursion can overflow the stack, so use iterative loops and surface the imbalance in the UI.",
      "Empty tree: search returns null, inorder returns [], height returns 0, and deleting the only node resets root to null and size to 0.",
      "Invalid input such as non-integer birthYear, missing id, or duplicate exact key: validate before descending and reject duplicates without changing size."
    ],
    starter: `export class FamilyBST {
  constructor() { this.root = null; this.size = 0; }
  #cmp(a, b) { return a.birthYear - b.birthYear || String(a.id).localeCompare(String(b.id)); }
  insert(member) {
    if (!this.root) { this.root = { member, left: null, right: null }; this.size++; return true; }
    let node = this.root;
    while (true) {
      const c = this.#cmp(member, node.member);
      if (c === 0) return false;
      const side = c < 0 ? 'left' : 'right';
      if (!node[side]) { node[side] = { member, left: null, right: null }; this.size++; return true; }
      node = node[side];
    }
  }
  search(key) { let node = this.root; while (node) { const c = this.#cmp(key, node.member); if (c === 0) return node.member; node = c < 0 ? node.left : node.right; } return null; }
  inorder() { const out = [], stack = []; let node = this.root; while (node || stack.length) { while (node) { stack.push(node); node = node.left; } node = stack.pop(); out.push(node.member); node = node.right; } return out; }
  height(node = this.root) { if (!node) return 0; return 1 + Math.max(this.height(node.left), this.height(node.right)); }
}`,
    resources: [
      "Binary search tree invariants: left subtree smaller, right subtree larger",
      "Iterative tree traversals using explicit stacks (inorder, preorder, postorder)",
      "Self-balancing trees (AVL, red-black) and tree rotation concepts"
    ],
    hints: [
      "Nudge: At each node compare the new relative's (birthYear, id) key with the node's key. Which subtree must hold it if it is smaller, and when do you know it is a duplicate?",
      "Approach: Walk down iteratively to attach a new leaf, walk down similarly for search, and use a stack for inorder traversal so sorted output is produced without recursion.",
      "Edge cases / pseudocode: compare birthYear then id; empty height 0 and leaf height 1; duplicate exact key returns false; sorted inserts give height n; iterative loops avoid call-stack overflow on degenerate trees."
    ],
    tests: [
      "Inserting years 1990, 1985, 1990 (a different id), and 2001 then running inorder returns members sorted by birthYear then id.",
      "search({ birthYear: 1985, id }) finds the member, while searching a missing year returns null; inserting the exact same key returns false and does not change size.",
      "height() returns 0 for an empty tree, 1 after one insert, and 2 after inserting one smaller and one larger child.",
      "Inserting 1,000 members with ascending birth years completes without stack overflow, and height() reports 1000, demonstrating the worst-case chain."
    ],
    playground: "bst",
    xp: 120,
    topics: ["Tree"]
  },

  70: {
    summary: "Build an org-chart analytics service that finds the longest gossip chain in a company reporting tree, meaning the longest simple path between any two employees connected through management. This is the tree diameter problem solved with one postorder DFS pass of tree DP. The challenge is realizing the longest chain may pass through a manager between two separate branches rather than from the CEO down, then reconstructing that path and handling messy manager data.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Org API (Fastify)", "Serves the employee list, validates reporting data, and returns the longest chain with path details."],
      ["Adjacency Builder", "Turns employees(manager_id) rows into an undirected adjacency map and detects cycles or multiple roots."],
      ["Rooting Traversal", "Runs an iterative DFS from the CEO to record parent pointers and a processing order."],
      ["Tree DP Evaluator", "Processes nodes in reverse order, computing the two deepest child branches and the best diameter through each node."],
      ["Path Reconstructor", "Rebuilds the employee sequence for the winning endpoint pair using parent pointers and their lowest common ancestor."]
    ],
    dataModel: "employees(id UUID PK, name TEXT, title TEXT, manager_id UUID NULL REFERENCES employees(id)); one row with manager_id IS NULL is the CEO in a valid chart, though data may contain multiple roots or cycles. Response: GET /org/longest-chain -> { diameterEdges: number, diameterEmployees: number, path: [{ id, name, title }], endpoints: [id, id] }. Internal DP: down[u] = deepest downward edge count from u, far[u] = endpoint employee reached by that branch, best = maximum d1 + d2 seen.",
    steps: [
      ["Load and validate the chart", "Fetch employees and build an undirected adjacency map id -> neighbor ids for every non-null manager_id. Reject edges pointing to missing managers, detect cycles with a three-color DFS or union-find, and handle multiple roots as separate components instead of assuming every node is reachable from the first employee."],
      ["Root the tree iteratively", "Start from the CEO or any node in the component, record parent[node] and an order array using an explicit stack or queue. Iterating the order array while appending children gives a preorder whose reverse processes every child before its parent without recursion."],
      ["Compute downward depths", "In reverse order, for node u compute down[u] = max(1 + down[v]) over children v, and remember far[u], the deepest endpoint in that branch. With no children down[u] = 0 and far[u] = u. Track the top two child depths d1 >= d2 at each u."],
      ["Update diameter through u", "A path whose highest point is u joins the two deepest different child branches and has length d1 + d2 edges; if there is only one child, d2 = 0 and the endpoint on that side is u itself. If d1 + d2 beats best, store endpoints far[topChild1] and (second child ? far[topChild2] : u) along with length."],
      ["Break ties deterministically", "When two candidates produce the same diameter, choose the pair whose endpoint IDs sorted lexicographically is smaller so repeated API calls return the same chain. Keep this rule in one helper and document it in tests."],
      ["Reconstruct the employee path", "With the winning endpoints a and b, climb parent pointers from a and b to their lowest common ancestor using depth or ancestor sets. The chain is a up to the LCA followed by the reversed b up-to-LCA segment, converted into employee objects."],
      ["Handle forest and expose", "If reporting data has multiple components, either return the largest diameter across all components with a component label or reject the upload with a clear validation report. Cache the result per org-chart version and invalidate on any employee or manager change."]
    ],
    complexity: {
      time: "O(n) for adjacency construction, rooting, the postorder DP, and path reconstruction, where n is the number of employees; each edge is examined a constant number of times.",
      space: "O(n) for the adjacency map, parent map, down/far tables, order array, and reconstructed path, plus O(h) traversal stack embedded in the order array."
    },
    edgeCases: [
      "A single employee or an org chart with no reports: diameter is 0 edges and 1 employee, with path [employee] and both endpoints equal to that employee.",
      "The longest chain passes between two leaves under different managers, not from the CEO down: computing only max root-to-leaf depth underestimates the diameter, so always consider d1 + d2 at every node.",
      "Cycles or self-management in imported manager_id data: detect with a visited/color state during traversal and return a validation error identifying the cycle instead of looping forever or double-counting nodes.",
      "Multiple roots or disconnected employees and very deep reporting chains: process components separately, avoid recursive DFS because a 50k-deep chain overflows the call stack, and make tie-breaking deterministic."
    ],
    starter: `// Longest simple path (diameter) in an employee reporting tree; adj is Map<id, id[]>.
export function longestGossipChain(adj) {
  const start = adj.keys().next().value;
  if (start === undefined) return { edges: 0, nodes: 0, endpoints: [] };
  const parent = new Map([[start, null]]), order = [start];
  for (const u of order) for (const v of adj.get(u) ?? []) if (v !== parent.get(u)) { parent.set(v, u); order.push(v); }
  const down = new Map(), far = new Map();
  let best = { edges: 0, a: start, b: start };
  for (let i = order.length - 1; i >= 0; i--) {
    const u = order[i];
    let first = { d: 0, end: u }, second = { d: 0, end: u };
    for (const v of adj.get(u) ?? []) if (parent.get(v) === u) {
      const cand = { d: 1 + down.get(v), end: far.get(v) };
      if (cand.d > first.d) { second = first; first = cand; } else if (cand.d > second.d) second = cand;
    }
    down.set(u, first.d); far.set(u, first.end);
    if (first.d + second.d > best.edges) best = { edges: first.d + second.d, a: first.end, b: second.end };
  }
  return { edges: best.edges, nodes: best.edges + 1, endpoints: [best.a, best.b] };
}`,
    resources: [
      "Tree diameter: two-BFS method vs postorder tree DP",
      "Iterative DFS and computing subtree values in reverse traversal order",
      "Lowest common ancestor (LCA) via parent climbing for tree path reconstruction"
    ],
    hints: [
      "Nudge: For a manager u, the longest chain whose topmost point is u combines the two deepest downward paths from two different direct reports. What values must a child return to its parent?",
      "Approach: Root the tree, process nodes bottom-up, and store each node's maximum downward depth plus the endpoint of that branch. At each node add the top two child depths, update the global best, then return the top depth up.",
      "Edge cases / pseudocode: keep d2 = 0 when there is only one branch so the endpoint on that side is u; single node gives edges 0 / nodes 1; detect cycles with colors; process each connected component; avoid recursion for deep chains."
    ],
    tests: [
      "A chain of 5 employees returns diameterEdges 4, diameterEmployees 5, and path length 5 in order between the two ends.",
      "For a CEO with one branch of depth 1 and another of depth 3, the diameter is 4 edges joining the short-branch leaf to the deepest leaf, not the 3-edge root-to-leaf path.",
      "A single employee returns edges 0, nodes 1, and path [id]; an empty input returns nodes 0 and an empty path.",
      "A 50,000-node chain computes in linear time without stack overflow, and a manager_id cycle is rejected with a descriptive validation error."
    ],
    playground: "tree-diameter",
    xp: 135,
    topics: ["Tree", "Graph"]
  },

  71: {
    summary: "Build a browser canvas tool that counts how many separate paint spills cover a grid and reports the size of the largest connected spill. This is flood fill and connected components on a 2D grid, the same primitive behind paint buckets, segmentation masks, and Minesweeper. The core challenge is exploring each connected region exactly once with four-directional adjacency while avoiding recursion depth limits and preserving the original grid.",
    stack: ["React", "TypeScript", "HTML5 Canvas API", "Vite", "Vitest"],
    architecture: [
      ["SpillCanvas", "Draws each grid cell with its paint color and converts clicks or drags into grid coordinates for painting."],
      ["Grid Store", "Holds a rectangular grid of color IDs (0 = clean, positive = paint color) plus palette, brush size, and analysis results."],
      ["Flood Fill Analyzer", "Scans row-major, runs an iterative DFS or BFS over same-color four-neighbors for each unvisited spill, and returns counts and sizes."],
      ["Overlay Renderer", "Highlights the largest spill and outlines component boundaries on a separate canvas layer."],
      ["Stats Panel", "Shows spill count, largest spill size, per-color breakdown, and scan duration."]
    ],
    dataModel: "Grid = number[][] row-major where 0 is clean floor and positive integers are paint color IDs; two painted cells belong to the same spill only if they are 4-directionally adjacent (up, down, left, right) AND share the same color value. analyzeSpills(grid) -> { spillCount: number, largestSpill: number, largestColor: number | null, spills: [{ color, size, cells: [row, col][] }] }. Grid dimensions capped (for example 400x400) for live analysis in the browser.",
    steps: [
      ["Validate the grid", "Check every row has the same length, values are non-negative integers, and dimensions stay under the configured limit. Copy grids received from outside before analysis if you plan to mark cells in place, or allocate a separate Uint8Array visited matrix so the canvas state stays untouched."],
      ["Scan cells in row-major order", "Loop r from 0 to rows - 1 and c from 0 to cols - 1. When grid[r][c] is non-zero and not visited, you have found exactly one new spill: increment spillCount, then flood fill its entire region before continuing the scan."],
      ["Flood fill iteratively", "Push [r, c] onto an explicit stack (or enqueue in a queue for BFS), mark it visited when pushed so it is never added twice, and pop cells while tracking size. For each popped cell inspect the four orthogonal neighbors; push a neighbor only if it is in bounds, not visited, and has the same non-zero color."],
      ["Track the largest spill", "After each region finishes, compare its size with largestSpill and update the best size and color. On ties keep the first region encountered in row-major order so the highlighted spill is deterministic."],
      ["Handle colors versus all paint", "Comparing neighbor color IDs treats red and blue spills that touch as separate spills, which matches paint-mixing intuition. If the product instead defines paint as a single substance, change the neighbor test to grid[nr][nc] !== 0 and document the choice in tests."],
      ["Render and interact", "Repaint cells with fillRect on the canvas, overlay a brighter border around the largest spill, and recompute analysis after each brush stroke on small grids or on a button click for larger ones. Debounce continuous painting with requestAnimationFrame."],
      ["Test performance and memory", "Verify diagonal-only painted cells count as separate spills, compare against a brute-force reference on random grids, and test a 400x400 single-color region to confirm the iterative fill completes without a stack overflow."]
    ],
    complexity: {
      time: "O(R * C) because the outer scan visits every cell once and each cell is pushed and popped by the flood fill at most once (its neighbors are inspected a constant four times).",
      space: "O(R * C) for the visited matrix plus up to O(R * C) for the worst-case flood-fill stack (for example a snake-shaped spill); if mutating a copy of the grid is allowed, the visited matrix can be avoided."
    },
    edgeCases: [
      "Empty grid or all-clean grid: return spillCount 0, largestSpill 0, largestColor null, and an empty spills array without indexing undefined rows.",
      "Cells only touch diagonally, such as (0,0) and (1,1): four-directional connectivity keeps them as two spills of size 1; switching to eight directions would wrongly merge them.",
      "Red cells touching blue cells: with same-color matching they are two spills; test both this case and adjacent same-color cells so the chosen product rule is explicit.",
      "A huge single-color region with recursive DFS: natively recursive flood fill overflows the call stack around tens of thousands of cells, so always use an explicit stack or queue and mark visited before pushing to prevent exponential duplicate pushes."
    ],
    starter: `const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
export function analyzeSpills(grid) {
  const rows = grid.length, cols = rows ? grid[0].length : 0;
  const seen = Array.from({ length: rows }, () => new Uint8Array(cols));
  let spillCount = 0, largestSpill = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const color = grid[r][c];
    if (color === 0 || seen[r][c]) continue;
    spillCount++;
    let size = 0;
    const stack = [[r, c]]; seen[r][c] = 1;
    while (stack.length) {
      const [x, y] = stack.pop(); size++;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= rows || ny < 0 || ny >= cols) continue;
        if (!seen[nx][ny] && grid[nx][ny] === color) { seen[nx][ny] = 1; stack.push([nx, ny]); }
      }
    }
    largestSpill = Math.max(largestSpill, size);
  }
  return { spillCount, largestSpill };
}`,
    resources: [
      "Flood fill algorithm: DFS stack vs BFS queue implementations",
      "Connected components on 2D grids and 4-neighbor vs 8-neighbor connectivity",
      "Implicit stack overflow risks with deep recursion and iterative alternatives"
    ],
    hints: [
      "Nudge: Pick the first painted cell that has not been counted yet. How do you find every painted cell connected to it, and how do you ensure you never count it again?",
      "Approach: Scan every cell; at each unvisited non-zero cell start a flood fill, marking cells visited the moment they enter the stack, and count pushed cells as one component. Track the maximum size and increment the component count.",
      "Edge cases / pseudocode: bounds-check four neighbors, require same non-zero color, mark seen before push, empty grid returns zeros, diagonal-only cells stay separate, use explicit stack to avoid recursion overflow."
    ],
    tests: [
      "A grid with two separate single-cell spills and one L-shaped spill returns spillCount 3 and largestSpill 3.",
      "Two painted cells touching only diagonally count as two spills, and a clean grid or empty grid returns spillCount 0 and largestSpill 0.",
      "Touching red and blue regions count as separate spills, while adjacent cells of the same color merge into one spill sized by total cell count.",
      "A 400x400 grid filled with one color returns one spill of size 160,000 without stack overflow, and random small grids match a reference implementation."
    ],
    playground: "islands",
    xp: 120,
    topics: ["Graph", "Array"]
  },

  72: {
    summary: "Build a backend escape planner that finds the shortest route from a haunted maze's entrance to any exit, stepping only through non-ghost cells and returning the exact path. Maze shortest path is breadth-first search on an unweighted grid graph. The challenge is keeping BFS frontier order and parent reconstruction correct when there are multiple exits, dead ends, and ghost walls encoded inconsistently.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Maze API (Fastify)", "Stores uploaded mazes, accepts a solve request, and returns steps, path coordinates, and the exit reached."],
      ["Grid Validator", "Checks rectangular dimensions, allowed characters, and exactly one start marker before solving."],
      ["BFS Solver", "Explores cells level by level with a queue and head index, tracking distance and parent cell per visited coordinate."],
      ["Path Reconstructor", "Walks parent pointers from the winning exit back to the start, reverses them, and counts steps."],
      ["Run Store (PostgreSQL)", "Persists solved runs with maze version, steps, exit, and path JSONB for replay and leaderboard stats."]
    ],
    dataModel: "mazes(id UUID PK, name TEXT, cols INT, rows INT, cells JSONB (string[][]), version INT, created_at); maze_runs(id BIGSERIAL PK, maze_id UUID FK, start_r INT, start_c INT, exit_r INT, exit_c INT, steps INT, path JSONB, solved_at TIMESTAMPTZ). Cell legend: '#' or 'G' = ghost wall (blocked), '.' = open floor, 'S' = start (one cell), 'E' = exit (one or more cells). POST /mazes/:id/solve -> { solved: true, steps, exit: [r, c], path: [[r, c], ...] } or 422 { solved: false, reason: 'NO_PATH' }.",
    steps: [
      ["Parse and validate the maze", "Require a non-empty rectangular grid of strings using only '#', 'G', '.', 'S', and 'E'. Locate the single 'S'; reject grids with zero or multiple starts, and allow multiple exits. Validate before allocating visited structures so malformed uploads fail fast with field-level errors."],
      ["Initialize BFS state", "Create a queue containing the start coordinate, a visited Set or Int32Array distance table, and a parent map keyed by encoded index r * cols + c. Use a head index instead of Array.shift so dequeue is O(1) rather than O(n)."],
      ["Expand neighbors in fixed order", "For each dequeued cell, inspect neighbors in a documented order such as up, right, down, left. Skip out-of-bounds cells, walls '#' and 'G', and already visited cells; mark each new cell visited, set its parent to the current index, and enqueue it. Fixed neighbor order makes tie-breaking among equal-length exits deterministic."],
      ["Stop at the first exit", "For multiple exits, the first 'E' discovered during BFS has the minimum number of steps because BFS visits cells in non-decreasing distance from the start. Stop as soon as an exit is dequeued, or immediately when it is enqueued, and record its coordinates and distance."],
      ["Reconstruct the path", "Walk parent pointers from the exit back to the start, pushing each [r, c] pair, then reverse the list. If start equals the exit position, return path [start] with 0 steps. Step count equals path.length - 1 and must match the distance table."],
      ["Handle no escape", "If the queue empties without finding an exit, return solved false with reason NO_PATH and map it to HTTP 422 or 404 according to API convention. Do not return a partial path or an empty success."],
      ["Persist, cache, and visualize", "Save successful runs and aggregate average steps per maze, cache solutions by maze version, and draw the path as an SVG or canvas polyline over the grid in the playground with ghost cells styled distinctly from walls."]
    ],
    complexity: {
      time: "O(R * C) because each cell is enqueued at most once and each edge (up to 4 per cell) is inspected once.",
      space: "O(R * C) for the visited/distance table, parent map, BFS queue (up to O(R * C) frontier), and the returned path."
    },
    edgeCases: [
      "No exit exists, the exit is fully walled off, or the start is surrounded by ghosts: the queue empties and the solver returns NO_PATH instead of throwing or looping.",
      "Multiple exits with equal shortest distance: neighbor exploration order plus enqueue-time exit detection must be fixed so the chosen exit and path are reproducible across runs.",
      "Start is on the border, has no exit marker, or the maze contains zero or several 'S' cells: reject invalid mazes during validation rather than guessing a start location.",
      "Very large open mazes: recursive DFS does not find shortest paths and queue.shift is O(n) per dequeue, so use BFS with a head index and typed arrays or Set-based visited tracking to stay within memory and time budgets."
    ],
    starter: `const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // up, right, down, left
export function escapeMaze(grid) {
  const rows = grid.length, cols = rows ? grid[0].length : 0;
  let start = null;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (grid[r][c] === 'S') start = [r, c];
  if (!start) return null;
  const key = (r, c) => r * cols + c;
  const parent = new Map(), queue = [start], seen = new Set([key(start[0], start[1])]);
  for (let head = 0; head < queue.length; head++) {
    const [r, c] = queue[head];
    if (grid[r][c] === 'E') {
      const path = [];
      for (let k = key(r, c); k !== undefined; k = parent.get(k)) path.push([Math.floor(k / cols), k % cols]);
      return { steps: path.length - 1, path: path.reverse() };
    }
    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc, nk = key(nr, nc);
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      if (seen.has(nk) || grid[nr][nc] === '#' || grid[nr][nc] === 'G') continue;
      seen.add(nk); parent.set(nk, key(r, c)); queue.push([nr, nc]);
    }
  }
  return null;
}`,
    resources: [
      "Breadth-first search on unweighted graphs and grid shortest-path problems",
      "Path reconstruction with parent pointers (and why enqueue-time visited marking matters)",
      "Fixed-order neighbor exploration for deterministic tie-breaking"
    ],
    hints: [
      "Nudge: Every move costs exactly one step, so which traversal guarantees you reach an exit using the fewest moves? What must you store for each cell so you can rebuild the route afterward?",
      "Approach: Run BFS from S with a queue and a head pointer. Mark a cell seen and record its parent when you enqueue it, skip ghost walls and boundaries, and stop the first time you dequeue an E. Walk parents backward to build the path.",
      "Edge cases / pseudocode: visited on enqueue not dequeue; parent key = r * cols + c; stop at first E; start counts as step 0; return null when queue empties; neighbor order fixed; multiple S or malformed rows rejected before BFS."
    ],
    tests: [
      "A 5x5 open maze with S at top-left and E at bottom-right returns 8 steps with a path of 9 cells starting at S and ending at E.",
      "A maze whose exit is sealed behind ghosts returns null from the core solver and HTTP 422 with reason NO_PATH from the API.",
      "A maze with two exits at equal reachable distance always returns the exit chosen by the fixed up-right-down-left neighbor order, and a maze with a nearer exit ignores the farther one.",
      "A 300x300 open maze solves with steps equal to Manhattan distance and completes in well under a second without recursion or Array.shift."
    ],
    playground: "grid-bfs",
    xp: 130,
    topics: ["Graph", "Queue", "Array"]
  },

  73: {
    summary: "Build a boba shop payment backend that answers two coin-change questions for any total: the fewest coins needed to make exact change, and how many distinct ways the shop's denominations can sum to that amount. Both use 1D dynamic programming but with opposite loop orders, which is the classic source of subtle bugs. The challenge is handling unreachable amounts, zero totals, overflow in way counts, and duplicate denominations.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Change API (Fastify)", "Validates amount in cents and optional denomination overrides, then returns minimum coins, a coin breakdown, and combination count."],
      ["Denomination Normalizer", "Deduplicates, sorts, and validates positive integer coin values before DP runs."],
      ["Min-Coin DP Solver", "Bottom-up table dp[x] over amounts 1..amount with a choice table for reconstructing one optimal coin set."],
      ["Combination Counter", "Coin-outer, amount-inner DP with BigInt counts unordered ways to make each amount."],
      ["Orders Store (PostgreSQL)", "Persists orders(total_cents, paid_cents) and a denominations table used as defaults for the shop."]
    ],
    dataModel: "denominations(id SERIAL PK, label TEXT, value_cents INT UNIQUE NOT NULL, active BOOLEAN DEFAULT true); orders(id BIGSERIAL PK, total_cents INT, paid_cents INT, created_at TIMESTAMPTZ); POST /boba/change { amountCents: number, coins?: number[] } -> { minCoins: number, coinBreakdown: number[] | null, ways: string } where ways is a decimal string because counts can exceed Number.MAX_SAFE_INTEGER, and minCoins is -1 when unreachable. Default boba coins: [1, 5, 10, 25] cents.",
    steps: [
      ["Validate and deduplicate", "Require amountCents to be a non-negative safe integer and every coin a positive integer. Deduplicate with Set and sort ascending; duplicate denominations otherwise multiply combination counts and make min-coin iteration do redundant work. Cap amountCents (for example 1,000,000) and document the O(amount * coins) cost."],
      ["Solve minimum coins bottom-up", "Set dp[0] = 0 and all other dp[x] = Infinity. For x from 1 to amount, try every coin c <= x and set dp[x] = min(dp[x], dp[x - c] + 1). Filling x in the outer loop guarantees dp[x - c] is already final. If dp[amount] stays Infinity, report minCoins -1 and coinBreakdown null."],
      ["Reconstruct one optimal breakdown", "Whenever dp[x] improves, store choice[x] = c. To build the breakdown for a reachable amount, start at x = amount, follow x -= choice[x] until x is 0, and collect each coin. The number of collected coins must equal dp[amount]."],
      ["Count combinations with coin-outer loops", "Initialize ways[0] = 1n and all other ways to 0n. For each coin c, loop x from c up to amount and do ways[x] += ways[x - c]. The coin outer loop ensures each unordered combination is counted once, in non-decreasing denomination order; swapping the loops counts permutations instead."],
      ["Use BigInt for way counts", "Number values lose integer precision above 2^53 - 1 and coin combination counts grow quickly for large amounts. Compute ways in BigInt, serialize as a string in JSON responses, and test that ways for amount 0 equals 1n (the empty selection)."],
      ["Verify against brute force", "Write a recursive memoized reference that picks coins in non-decreasing index order for small amounts and compare both solvers across random coin sets. Include cases with no coin of value 1 to exercise unreachable totals."],
      ["Expose and visualize", "Return minCoins, one optimal breakdown, and ways for every supported amount, and show a DP table or coin-picker UI that highlights which denominations were used and confirms 0 -> { minCoins: 0, ways: '1' }."]
    ],
    complexity: {
      time: "O(A * C) for both algorithms, where A is amountCents and C is the number of distinct denominations: each amount pairs with each coin once. Reconstruction takes O(k) for k coins in the optimal breakdown.",
      space: "O(A) for the min-coin table, choice table, and BigInt ways array (BigInt values add memory proportional to the number of digits), or O(A) if the choice table is omitted and coins are greedily checked against dp values."
    },
    edgeCases: [
      "Amount 0: minimum coins is 0 with breakdown [], and combination ways is 1n representing the empty set; do not return -1 or 0 ways for this case.",
      "Unreachable amounts such as amount 3 with coins [2, 4]: dp[3] stays Infinity so minCoins is -1, coinBreakdown null, and ways is 0n; never return a partial or approximate coin set.",
      "Duplicate or non-integer denominations like [1, 1, 2] or [0.25]: dedupe in the normalizer and reject non-positive or fractional cent values with 422 before DP runs.",
      "Large totals and huge way counts: BigInt avoids silent precision loss, while very large amounts can exceed time or memory budgets, so cap input or use coin-value-indexed / sparse techniques when the amount dwarfs the distinct coin values."
    ],
    starter: `export function coinChange(amount, coins) {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError('amount must be a non-negative integer');
  const denoms = [...new Set(coins)].filter((c) => Number.isInteger(c) && c > 0).sort((a, b) => a - b);
  const INF = amount + 1, minDp = new Array(amount + 1).fill(INF); minDp[0] = 0;
  for (let x = 1; x <= amount; x++) for (const c of denoms) if (c <= x) minDp[x] = Math.min(minDp[x], minDp[x - c] + 1);
  const ways = new Array(amount + 1).fill(0n); ways[0] = 1n;
  for (const c of denoms) for (let x = c; x <= amount; x++) ways[x] += ways[x - c];
  return { minCoins: minDp[amount] === INF ? -1 : minDp[amount], ways: ways[amount] };
}`,
    resources: [
      "Coin change minimum coins and number of ways as 1D dynamic programming",
      "Combinations vs permutations: why coin-outer and amount-inner loop order matters",
      "JavaScript BigInt for exact large integer counting and JSON serialization"
    ],
    hints: [
      "Nudge: For minimum coins, dp[x] only depends on amounts smaller than x. For counting combinations, does choosing coin 2 before coin 1 make a different combination than choosing 1 before 2?",
      "Approach: Min coins: amount outer, coins inner, dp[x] = min(dp[x-c] + 1). Ways: coin outer, amount inner ascending, ways[x] += ways[x-c] to count each unordered combination once. Use BigInt for ways.",
      "Edge cases / pseudocode: amount 0 gives min 0, ways 1n; unreachable gives -1 and 0n; dedupe coins; reject non-positive/fractional; serialize BigInt as string; reconstruction follows choice[x] -= coin until 0."
    ],
    tests: [
      "With coins [1, 5, 10, 25], amount 63 returns minCoins 6 (for example 25+25+10+1+1+1) and ways for amount 11 with coins [1, 2, 5] equals 11n.",
      "Amount 0 returns minCoins 0, an empty breakdown, and ways 1n for any valid coin set.",
      "With coins [2, 4], amount 3 returns minCoins -1, breakdown null, and ways 0n; amount 6 returns minCoins 2 with breakdown [2, 4].",
      "Duplicate coins [1, 1, 2] produce the same ways count as [1, 2], and both solvers match a recursive brute-force reference on 100 random small inputs."
    ],
    playground: "dp-coins",
    xp: 135,
    topics: ["DP"]
  },

  74: {
    summary: "Build a rooftop path planner that picks the most valuable set of houses to visit without ever stepping on two adjacent roofs, or the alarm system goes off. This is the classic House Robber DP, where the best choice for each roof depends only on the previous two roofs. The core challenge is turning the recurrence into a constant-space rolling update while still allowing the UI to reconstruct which houses were chosen and explaining why greedy fails.",
    stack: ["React", "TypeScript", "Vite", "Zustand", "Vitest"],
    architecture: [
      ["RoofRow (React)", "Displays houses as clickable rooftops with values and highlights the houses selected by the optimal plan."],
      ["House Store (Zustand)", "Holds the house list, computed loot and picks, selected house, and invalid-input messages."],
      ["House Robber DP", "Computes the optimal non-adjacent sum in one pass with two rolling values and records take decisions for reconstruction."],
      ["Plan Reconstructor", "Walks the take flags backward from the last house to produce the chosen indices without recomputing the DP."],
      ["Explanation Panel", "Shows the recurrence, compares against a naive greedy pick for a counterexample, and lists chosen addresses."]
    ],
    dataModel: "House { id: string, address: string, valueCents: number (non-negative safe integer) }; robRoofs(houses) -> { maxLoot: number, picks: number[] }; dp[i] = max loot using houses 0..i, dp[i] = max(dp[i-1], dp[i-2] + value[i]) with dp[-1] = dp[-2] = 0. take[i] = true when dp[i-2] + value[i] > dp[i-1]. Store recent scenarios in localStorage as { houses, maxLoot, picks }.",
    steps: [
      ["Validate the roof values", "Require each valueCents to be a non-negative safe integer; reject negative, fractional, NaN, or unsafe values because money should be represented in integer cents. Return maxLoot 0 and picks [] for an empty row, and treat a single house as its own value when non-negative."],
      ["State the recurrence invariant", "Let prev1 be the best loot considering all houses before the current one (dp[i-1]) and prev2 be the best loot considering houses up to two back (dp[i-2]). For house i the two candidates are skipping it (prev1) or taking it plus the best plan that stops before its neighbor (prev2 + value[i])."],
      ["Roll the two variables", "For each house compute withCurrent = prev2 + value[i] and best = Math.max(prev1, withCurrent). Record take[i] = withCurrent > prev1 before overwriting values, then update prev2 = prev1 and prev1 = best. Using strict > makes ties skip the current house deterministically."],
      ["Reconstruct the chosen houses", "Walk backward from i = n - 1: if take[i] is true, include index i and jump to i - 2; otherwise move to i - 1. This reproduces an optimal set because each take decision was made against the optimal prefixes stored in prev1 and prev2. Reverse the collected indices for display."],
      ["Show why greedy fails", "Add a built-in counterexample such as values [20, 25, 20] or [2, 7, 9, 3, 1] where picking the locally largest roof blocks two neighbors. Display the greedy result next to the DP result so users see that local maxima are not always globally optimal."],
      ["Build the interactive UI", "Render each house as a card with its value, allow editing, adding, and removing houses, and mark chosen roofs with a distinct outline. Show the two DP variables at each step in an optional debug table for learners."],
      ["Test against brute force", "Verify the rolling DP and reconstruction against a recursive brute-force solver over all subsets for rows up to 15 houses, then test a 100,000-house row and large integer-cent sums for performance."]
    ],
    complexity: {
      time: "O(n) single pass over n houses for the loot value; reconstruction is O(n) in the worst case because it walks every index once.",
      space: "O(1) auxiliary space for the optimal value using only prev1 and prev2; O(n) when storing the take flags needed to reconstruct the chosen indices."
    },
    edgeCases: [
      "Empty row or single house: return { maxLoot: 0, picks: [] } for empty input, and pick the single house when its value is positive (0-value houses may be skipped).",
      "All values zero or ties such as [5, 5, 5]: strict > tie-breaking skips the middle house and reconstruction yields [0, 2] with loot 10 rather than an inconsistent mix of either optimum.",
      "Negative, fractional, or non-safe-integer values: reject them at validation instead of letting negative loot or floating-point cents corrupt the recurrence.",
      "A very long row: naive memoized recursion hits the call stack limit, so keep the iterative rolling update; if values can grow beyond Number.MAX_SAFE_INTEGER, switch to BigInt end to end."
    ],
    starter: `// houses[i].valueCents is a non-negative safe integer; returns best loot and chosen indices.
export function robRoofs(houses) {
  const take = new Array(houses.length).fill(false);
  let prev2 = 0, prev1 = 0; // dp[i-2], dp[i-1]
  for (let i = 0; i < houses.length; i++) {
    const v = houses[i].valueCents;
    if (!Number.isSafeInteger(v) || v < 0) throw new RangeError('valueCents must be a non-negative integer');
    const withCurrent = prev2 + v;
    take[i] = withCurrent > prev1;
    const best = Math.max(prev1, withCurrent);
    prev2 = prev1; prev1 = best;
  }
  const picks = [];
  for (let i = houses.length - 1; i >= 0; ) {
    if (take[i]) { picks.push(i); i -= 2; } else i -= 1;
  }
  return { maxLoot: prev1, picks: picks.reverse() };
}`,
    resources: [
      "House Robber dynamic programming recurrence and rolling-variable optimization",
      "Optimal substructure: optimal prefix solutions for i-1 and i-2",
      "Backtracking choices from a 1D DP to reconstruct selected items"
    ],
    hints: [
      "Nudge: For house i, either you skip it and keep the best answer for houses up to i-1, or you take it and must skip i-1, leaving the best answer up to i-2. What two previous values do you need to keep?",
      "Approach: Keep prev2 and prev1, compute withCurrent = prev2 + v, set cur = max(prev1, withCurrent), and record whether taking was strictly better. Shift prev2 = prev1, prev1 = cur.",
      "Edge cases / pseudocode: tie goes to skipping with strict >; reconstruct by jumping i -= 2 when take[i] else i -= 1; empty input returns 0 and []; validate integer cents; iterative only."
    ],
    tests: [
      "For values [2, 7, 9, 3, 1] the solver returns maxLoot 12 with picks [1, 3] corresponding to roofs worth 7 and 3 plus 2? Verify selected indices: [0, 2] gives 11, [1, 3] gives 10, [0, 2, 4] gives 12 with picks [0, 2, 4].",
      "For [20, 25, 20] the result is 40 from houses 0 and 2, beating the greedy single pick of 25.",
      "For [5, 5, 5] the tie-breaker returns maxLoot 10 and picks [0, 2]; for empty input it returns maxLoot 0 and picks [].",
      "A 100,000-house row computes in under a second with O(1) rolling state, and random rows up to 15 houses match a brute-force subset solver."
    ],
    playground: "dp-house",
    xp: 120,
    topics: ["DP", "Array"]
  },

  75: {
    summary: "Build a snack-packing optimizer that chooses which snacks to grab from a drawer to maximize total joy without exceeding a calorie budget, where each snack can be chosen at most once. This is 0/1 knapsack solved with a one-dimensional DP rolled backward over capacity. The challenge is preserving the each-item-once invariant while saving memory, reconstructing which snacks were packed, and handling zero-calorie or oversized items correctly.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Pantry API (Fastify)", "Accepts a calorie budget and snack list, validates fields, and returns maximum joy with the selected snacks."],
      ["Item Validator", "Rejects non-integer calories or budget, filters invalid entries, and keeps original snack IDs and names for the response."],
      ["0/1 Knapsack Solver", "Maintains dp[c] = maximum joy achievable with capacity c and iterates capacities downward for each snack."],
      ["Choice Tracker", "Records which items improved which capacities in a compact table so the optimal snack set can be reconstructed."],
      ["Pantry Store (PostgreSQL)", "Persists snacks(id, name, calories, joy) and saved budget scenarios for later comparison."]
    ],
    dataModel: "snacks(id UUID PK, name TEXT, calories INT CHECK (calories >= 0), joy INT CHECK (joy >= 0)); POST /snacks/optimize { budget: number, items?: [{ id, name, calories, joy }] } -> { maxJoy: number, totalCalories: number, items: [{ id, name, calories, joy }] }. DP: dp[c] initialized to 0 for c in 0..budget, and for each item with weight w and value v, dp[c] = max(dp[c], dp[c - w] + v) for c from budget down to w. Choice storage: take[i] is a Uint8Array(budget + 1).",
    steps: [
      ["Validate inputs", "Require budget to be a non-negative integer and each snack's calories to be a non-negative integer and joy to be an integer. Reject negative calories, fractional units, or missing IDs, and cap budget * itemCount so choice-table memory stays bounded."],
      ["Initialize one-dimensional DP", "Create dp of length budget + 1 filled with 0, where dp[c] is the maximum joy achievable using the items processed so far within capacity c. All zeros are correct because choosing nothing yields zero joy at every capacity."],
      ["Iterate capacities backward", "For each item (w, v), loop c from budget down to w and set dp[c] = Math.max(dp[c], dp[c - w] + v). Going downward ensures dp[c - w] still belongs to the previous item's row, so the current snack cannot be selected twice; an ascending loop would silently turn this into unbounded knapsack."],
      ["Reconstruct chosen snacks", "Maintain take as an array of Uint8Array(budget + 1) and set take[i][c] = 1 whenever dp[c] strictly improves during item i. Backtrack from i = items.length - 1 and c = budget: if take[i][c] is 1, include the item and subtract its calories from c, then move to i - 1. Strict improvement keeps reconstruction consistent and prefers skipping on ties."],
      ["Handle zero-calorie snacks", "The backward loop naturally handles w = 0 because c >= 0 still terminates and each capacity reads dp[c] before adding v once. Every positive-joy zero-calorie snack should be included and appear in the reconstructed set, while zero-joy items are skipped by the strict comparison."],
      ["Compute response details", "Sum the calories of reconstructed items to return totalCalories alongside maxJoy, and include each selected snack's name and macros. Items with calories greater than budget are skipped automatically because the loop body never executes for them."],
      ["Expose and test", "Add tests with a zero-calorie item, an item heavier than the budget, duplicate snack instances, and a blank budget of 0. Verify random small cases against a recursive include/exclude reference and measure runtime for 200 items over a 2,000-calorie budget."]
    ],
    complexity: {
      time: "O(n * B) where n is the number of snacks and B is the calorie budget, because each item scans up to B + 1 capacities. Reconstruction adds O(n).",
      space: "O(B) for the value DP array, plus O(n * B) bytes when storing the take choice table for reconstruction (or O(n * B) bits if bit-packed); value-only optimization uses O(B) space without reconstruction."
    },
    edgeCases: [
      "Budget 0: only zero-calorie snacks can be chosen, so the result is the sum of joys of all positive-joy zero-calorie snacks, each counted once.",
      "Zero-calorie snacks with positive joy: the loop c from budget down to 0 must include c = 0 and must not select the same snack repeatedly; one backward pass adds its joy exactly once per capacity.",
      "Items heavier than the budget or with zero joy: the loop starts at budget and ends at w so heavier items are ignored, and strict > ensures zero-joy items never clutter the chosen list.",
      "Huge budget or n * B memory: input validation must cap work or switch strategies (sparse capacity map, value-indexed DP, or meet-in-the-middle for small n) rather than allocating a giant matrix."
    ],
    starter: `export function maxSnackJoy(items, budget) {
  if (!Number.isInteger(budget) || budget < 0) throw new RangeError('budget must be a non-negative integer');
  const dp = new Array(budget + 1).fill(0);
  for (const { calories, joy } of items) {
    if (!Number.isInteger(calories) || calories < 0) throw new RangeError('calories must be a non-negative integer');
    if (!Number.isInteger(joy) || joy < 0) throw new RangeError('joy must be a non-negative integer');
    for (let c = budget; c >= calories; c--) {
      dp[c] = Math.max(dp[c], dp[c - calories] + joy);
    }
  }
  return dp[budget];
}`,
    resources: [
      "0/1 knapsack dynamic programming and the backward capacity loop",
      "Why ascending capacity iteration turns 0/1 knapsack into unbounded knapsack",
      "DP reconstruction with choice tables and memory optimization trade-offs"
    ],
    hints: [
      "Nudge: If dp[c] is the best joy for capacity c, what happens if you process capacities from low to high when adding a snack? How does looping high to low change which items are allowed?",
      "Approach: Keep dp[0..budget] initialized to 0. For each snack, for c descending from budget to calories, dp[c] = max(dp[c], dp[c - calories] + joy). Record choices per item when dp[c] improves so you can backtrack.",
      "Edge cases / pseudocode: w = 0 still terminates with c-- and adds joy once; w > budget skips; budget 0 works; strict > skips zero-joy items; backtrack i-- and c -= w when take[i][c] is set; cap n * budget."
    ],
    tests: [
      "Items [{calories: 3, joy: 4}, {calories: 4, joy: 5}, {calories: 2, joy: 3}] with budget 6 return maxJoy 8 by taking the 3-calorie and 2-calorie snacks? Check sums: 3+2 calories joy 7; 4+2 calories joy 8 with calories 6 yes best 8.",
      "A zero-calorie snack with joy 5 and a 2-calorie snack with joy 4 at budget 2 return maxJoy 9 and include both snacks exactly once.",
      "Budget 0 with only positive-calorie snacks returns 0, and an empty item list returns 0 for any non-negative budget.",
      "Random cases with up to 12 items match a recursive include/exclude reference, and 200 items at budget 2,000 finish inside the latency budget."
    ],
    playground: "dp-knapsack",
    xp: 130,
    topics: ["DP", "Array"]
  },

  76: {
    summary: "Build a lemonade stand register simulator that processes a line of customers paying with $5, $10, or $20 bills and decides whether correct change can be made for every purchase, starting with an empty cash box. The greedy strategy is deceptively simple: always spend the largest useful bills first while protecting $5 bills for $10 payers. The challenge is proving why that greedy choice is optimal and handling the exact change rules for each bill denomination.",
    stack: ["React", "TypeScript", "Vite", "Vitest", "Framer Motion"],
    architecture: [
      ["QueueBuilder (React)", "Lets users add customers paying with $5, $10, or $20 bills and shows the lemonade price of $5."],
      ["Register State", "Tracks counts of $5, $10, and $20 bills in the till as each customer is processed."],
      ["Change Maker (Greedy)", "For each bill, decides which bills to return: none for $5, one $5 for $10, and $10+$5 or three $5 for $20."],
      ["Transaction Log", "Renders each customer's payment, change breakdown, and register snapshot or the minute the stand runs out of change."],
      ["Verdict Banner", "Summarizes whether everyone was served, where it failed, and why using a $10 first for a $20 is better than spending three $5 bills."]
    ],
    dataModel: "Customer payment is 5 | 10 | 20 dollars, price is fixed at 5 dollars so change amounts are 0, 5, or 15. Register state { fives: number, tens: number, twenties: number } (twenties are collected for display but never used as change). sellLemonade(bills: number[]) -> { canServeAll: boolean, servedCount: number, failedAt: number | null, register: { fives, tens, twenties }, steps: [{ index, bill, change: number[], register }] }.",
    steps: [
      ["Validate the bill line", "Reject any bill that is not exactly 5, 10, or 20 with a clear invalid-bill error before simulation, and return canServeAll true with servedCount 0 for an empty line. Prices and bills are whole dollars, so keep all register counts as integers with no floating-point math."],
      ["Handle a $5 bill", "The customer pays exactly the price, so no change is needed: increment fives by one. Five-dollar bills are the most valuable bills in the register because they are required for $10 customers and for part of a $20 customer's change."],
      ["Handle a $10 bill", "Change is $5 and the only way to make it is one $5 bill. If fives is 0, service fails at this customer index; otherwise decrement fives, increment tens, and record change [5]."],
      ["Handle a $20 bill", "Change is $15 and there are two options: one $10 plus one $5, or three $5 bills. Prefer $10 + $5 whenever tens > 0 and fives > 0 because it conserves scarce $5 bills for future $10 customers. Use three $5 bills only if fives >= 3, otherwise fail at this index. Then increment twenties."],
      ["Explain the greedy exchange argument", "A $10 bill can only ever be used as change for a $20 customer, while $5 bills are needed for both $10 and $20 customers. Spending a $10 alongside a $5 whenever possible therefore never reduces future options compared to spending three $5 bills, which is why the greedy rule is optimal."],
      ["Stop at the first failure and snapshot", "Return immediately with canServeAll false, failedAt equal to the failing index, and servedCount equal to the number of customers already served. Keep per-step register snapshots so the UI can animate how the till changes after each successful sale."],
      ["Test edge cases", "Cover a first customer paying with $10 or $20, a line that drains all $5 bills, a $20 paid when only $10 bills and no $5 bill remain, and a line where the greedy use of $10+$5 succeeds while three $5 would fail later."]
    ],
    complexity: {
      time: "O(n) where n is the number of customers, because each bill is processed with a constant number of counter updates and checks.",
      space: "O(1) auxiliary space for the three bill counters; O(n) if storing per-step snapshots for the transaction log."
    },
    edgeCases: [
      "First customer pays with $10 or $20: the register is empty, so change cannot be made and the simulation fails at index 0 with servedCount 0.",
      "A $20 customer when tens > 0 but fives equals 0: the $10+$5 option is unavailable and three $5 bills are also impossible, so fail instead of handing back only a $10 bill.",
      "Do not try to give a $20 bill back as change: no purchase exceeds $20 and change is at most $15, so twenties are never part of the change calculation.",
      "Invalid bills such as 1, 2, or 50, negative values, or non-dollar amounts: reject at the boundary rather than treating unknown bills as $20 or ignoring them."
    ],
    starter: `export function sellLemonade(bills) {
  const register = { fives: 0, tens: 0, twenties: 0 };
  for (let i = 0; i < bills.length; i++) {
    const bill = bills[i];
    if (bill === 5) register.fives++;
    else if (bill === 10) {
      if (register.fives === 0) return { canServeAll: false, servedCount: i, failedAt: i, register };
      register.fives--; register.tens++;
    } else if (bill === 20) {
      if (register.tens > 0 && register.fives > 0) { register.tens--; register.fives--; }
      else if (register.fives >= 3) register.fives -= 3;
      else return { canServeAll: false, servedCount: i, failedAt: i, register };
      register.twenties++;
    } else return { canServeAll: false, servedCount: i, failedAt: i, register, error: 'INVALID_BILL' };
  }
  return { canServeAll: true, servedCount: bills.length, failedAt: null, register };
}`,
    resources: [
      "LeetCode 860 Lemonade Change and greedy exchange arguments",
      "Greedy algorithm correctness: why spending the largest constrained resource first is safe",
      "Currency representation and counting change with integer denominations"
    ],
    hints: [
      "Nudge: A $10 bill produces $5 change, and a $20 bill produces $15 change. Which bills in the register are needed for each, and which bill should you spend first when a $20 arrives?",
      "Approach: Track fives and tens counts. $5 increments fives; $10 needs one $5; $20 prefers one $10 plus one $5, else three $5s. Fail immediately if the required bills are missing.",
      "Edge cases / pseudocode: start with zero bills; never use twenties as change; prefer $10+$5 over 3x$5; reject invalid bills; return servedCount = failing index; empty line succeeds with no steps."
    ],
    tests: [
      "The line [5, 5, 10, 20] succeeds and ends with fives 0, tens 0, twenties 1, with the $20 customer receiving one $10 and one $5 as change.",
      "The line [5, 10, 20] fails at index 2 because after the first two customers the register has one $10 and zero $5 bills.",
      "The line [5, 5, 5, 20] succeeds by returning three $5 bills to the $20 customer, while [10] and [20] fail immediately at index 0.",
      "An empty line returns canServeAll true with servedCount 0, and an invalid bill such as 7 fails with an invalid-bill error at its index."
    ],
    playground: "greedy-change",
    xp: 95,
    topics: ["DP", "Array"]
  },

  77: {
    summary: "Build a backend analytics endpoint that finds the contiguous block of exactly k days with the highest average smoothie rating, returning both the maximum average and where it starts. This is the maximum average subarray problem, solved in linear time with a fixed-size sliding window. The challenge is avoiding cumulative floating-point error, handling short histories and ties deterministically, and comparing windows without dividing on every step.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Smoothie API (Fastify)", "Validates shop ID and window size k, loads the ordered rating history, and returns the best window with average and indices."],
      ["Rating Loader", "Fetches ratings for a shop ordered by day_index and confirms enough readings exist for the requested k."],
      ["Sliding Window Solver", "Computes the first k-day sum, then adds the entering rating and subtracts the leaving rating per step."],
      ["Best Window Tracker", "Compares sums instead of averages because all windows share length k, keeping the earliest start on ties."],
      ["Result Cache (Redis/In-memory)", "Caches the answer keyed by shop, k, and ratings version, invalidated whenever a new rating is recorded."]
    ],
    dataModel: "smoothie_ratings(id BIGSERIAL PK, shop_id UUID FK, day_index INT, rating NUMERIC(3,1) CHECK (rating BETWEEN 0 AND 5), UNIQUE(shop_id, day_index)); POST /shops/:shopId/max-average { k: number } -> { maxAverage: number, startIndex: number, endIndex: number, sumTenths: number, k: number }. Internally convert each rating to integer tenths (Math.round(rating * 10)) so sums are exact and compare window sums directly because every window has the same length k.",
    steps: [
      ["Validate k and load ratings", "Require k to be a positive integer. Load ratings ordered by day_index ascending, and if fewer than k readings exist return 422 with a clear message. Contiguity is defined by the ordered sequence of readings rather than calendar gaps, so document that rule."],
      ["Scale ratings to integer tenths", "Convert each NUMERIC(3,1) rating into an integer number of tenths before summing. Decimal fractions like 4.3 are not exact in binary floating point, and adding and subtracting them across thousands of window shifts accumulates drift that can flip a close comparison."],
      ["Seed the first window", "Sum the first k scaled ratings, set bestSum to that sum and bestStart to 0. This handles k = n immediately and guarantees at least one window exists after validation."],
      ["Slide in O(1) per step", "For start from 1 to n - k, update sum += tenths[start + k - 1] - tenths[start - 1]. The new window is the previous one minus its leftmost value plus the next value on the right, so each step is O(1) and every window is considered once."],
      ["Compare sums and break ties", "If sum > bestSum, update bestSum and bestStart. Use strict greater-than so equal averages keep the earliest startIndex. Comparing sums is equivalent to comparing averages because all windows have exactly k elements, and it avoids k divisions per step."],
      ["Return and cache the result", "Compute maxAverage = bestSum / (10 * k), endIndex = bestStart + k - 1, and return sumTenths for exact UI display. Cache per (shopId, k, ratingsVersion) and bump the version on every rating insert, update, or delete."],
      ["Test correctness and precision", "Compare the sliding window against recomputing every window's average on random histories, test ties and k = n, and verify that ratings with one decimal place produce exact sumTenths values with no floating-point drift."]
    ],
    complexity: {
      time: "O(n) after loading n ratings, because the first window costs O(k) and each of the n - k shifts costs O(1). Database retrieval itself is O(n) rows ordered by day_index.",
      space: "O(1) extra working space beyond the ratings array (running sum, best sum, and two indices); O(n) to hold the loaded ratings, or O(n) for a prefix-sum array if that variant is used instead."
    },
    edgeCases: [
      "k greater than the number of ratings, k <= 0, or non-integer k: return HTTP 422 with a field error instead of computing a window over undefined entries.",
      "k equals the number of ratings: there is only one window starting at index 0, and the answer is simply the overall average with endIndex n - 1.",
      "Tied maximum averages in different windows: strict > keeps the earliest startIndex, so the response is deterministic; tests must assert the tie rule explicitly.",
      "Ratings with more decimal places than one, NaN, or values outside 0-5: reject invalid ratings on write and round or reject extra precision before scaling to tenths so sumTenths remains meaningful."
    ],
    starter: `export function maxAverageWindow(ratings, k) {
  const n = ratings.length;
  if (!Number.isInteger(k) || k <= 0 || k > n) throw new RangeError('k must be an integer between 1 and ratings.length');
  const tenths = ratings.map((r) => {
    if (!Number.isFinite(r)) throw new TypeError('rating must be finite');
    return Math.round(r * 10);
  });
  let sum = 0;
  for (let i = 0; i < k; i++) sum += tenths[i];
  let bestSum = sum, bestStart = 0;
  for (let start = 1; start + k <= n; start++) {
    sum += tenths[start + k - 1] - tenths[start - 1];
    if (sum > bestSum) { bestSum = sum; bestStart = start; }
  }
  return { maxAverage: bestSum / (10 * k), startIndex: bestStart, endIndex: bestStart + k - 1, sumTenths: bestSum };
}`,
    resources: [
      "Sliding window fixed-size pattern and rolling sums",
      "Maximum average subarray I: comparing sums for equal-length windows",
      "Floating-point representation issues and integer scaling for exact decimals"
    ],
    hints: [
      "Nudge: All windows have the same length k. What happens to the average if you compare window sums instead, and how much work does moving the window by one day take?",
      "Approach: Sum the first k ratings as best. Slide start from 1 to n-k, add the new right value and subtract the old left value, and update best only when the new sum is strictly larger.",
      "Edge cases / pseudocode: reject k <= 0, k > n, or non-integers; k = n gives index 0; ties keep earliest start via strict >; scale ratings to integer tenths; endIndex = bestStart + k - 1; maxAverage = bestSum / (10 * k)."
    ],
    tests: [
      "For ratings [1, 12, -5, -6, 50, 3] with k = 4 the maximum average is 12.75 starting at index 1 and ending at index 4.",
      "For [5, 5, 5, 5] with k = 2 the result is average 5, startIndex 0, endIndex 1, confirming ties keep the earliest window.",
      "k equal to ratings.length returns the average of all ratings with startIndex 0 and endIndex n - 1, while k = 0 or k > n returns HTTP 422.",
      "For 100,000 ratings with one decimal place, sumTenths is an exact integer and matches recomputing each window with integer tenths."
    ],
    playground: "window-avg",
    xp: 120,
    topics: ["Sliding Window", "Array"]
  },

  78: {
    summary: "Build a backend restock alert service that finds the shortest contiguous run of snack sales whose calories reach a refill target, using a sliding window over non-negative values. This is the minimum-size subarray sum problem, a two-pointer pattern that turns an apparent O(n^2) search into O(n). The challenge is maintaining the shrinking window sum correctly, returning a deterministic window when several tie, and rejecting inputs where the sliding window invariant does not hold.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Refill API (Fastify)", "Validates the target and shelf ID, loads shelf sales in order, and returns the shortest qualifying window or a not-found result."],
      ["Sales Loader", "Reads snack sales ordered by position for the shelf and streams or arrays their calorie values."],
      ["Two-Pointer Window Solver", "Expands right across sales, accumulates sum, and shrinks left while the sum still meets or exceeds the target."],
      ["Best Window Recorder", "Stores the minimum length seen with its start and end indices, keeping the earliest finisher on ties."],
      ["Result Cache", "Caches the shortest window per (shelfId, target, salesVersion) and invalidates when sales change."]
    ],
    dataModel: "snack_sales(id BIGSERIAL PK, shelf_id UUID FK, position INT, calories INT CHECK (calories >= 0), UNIQUE(shelf_id, position)); POST /shelves/:shelfId/refill-window { target: number } -> { found: true, minLength, startIndex, endIndex, sum } or { found: false, minLength: 0, startIndex: -1, endIndex: -1 }. target must be a positive safe integer; calories are non-negative safe integers and the sum must stay within safe integer range.",
    steps: [
      ["Validate target and values", "Require target to be a positive integer and reject zero or negative targets because an empty window would trivially satisfy them. Validate every calorie value is a non-negative safe integer; negative values break the shared monotonic window invariant and must be rejected rather than silently producing wrong answers."],
      ["Explain the sliding window invariant", "With all values >= 0, extending the right end can only increase the window sum, and removing elements from the left can only decrease it. That monotonicity means once a window starting at left reaches the target, no longer window ending at the same right is better, so left can advance safely without ever moving backward."],
      ["Expand with the right pointer", "Initialize left = 0, sum = 0, bestLength = Infinity, and best indices to -1. For each right from 0 to n - 1, add values[right] to sum. The active window is always the slice from left through right inclusive."],
      ["Shrink while the target is met", "While sum >= target: compute length = right - left + 1, update the best record if length is strictly smaller than bestLength, then subtract values[left] from sum and increment left. Every element enters the sum once and leaves it at most once, so total iterations of the inner loop are bounded by n."],
      ["Preserve deterministic ties", "Strictly smaller lengths only replace the current best, so if two windows have the same minimum length the earlier-ending one wins. When zeros are removed during shrinking, the loop keeps going as long as the sum stays at or above target, allowing shorter windows that include fewer zeros."],
      ["Return the result", "When bestStart is still -1, return found false with minLength 0 and null or -1 indices. Otherwise return found true with minLength, startIndex, endIndex, and the sum recorded when the best window was selected (do not reuse the mutated running sum)."],
      ["Test and visualize", "Compare against an O(n^2) reference on random non-negative arrays, include arrays with zeros and ties, test targets larger than the total sum, and render the chosen window highlighted over a bar chart of shelf sales."]
    ],
    complexity: {
      time: "O(n) where n is the number of sales values: right visits each index once and left only advances forward, so the total number of add and subtract operations is at most 2n.",
      space: "O(1) extra space for the pointers, running sum, and best record beyond the input array."
    },
    edgeCases: [
      "Target larger than the total of all values or an empty values array: the loop finishes without ever meeting the target and returns found false, minLength 0, and no valid indices.",
      "Negative or non-integer calorie values: they destroy monotonicity and make the two-pointer shrink unsafe, so reject them with a validation error instead of returning a plausible but wrong window.",
      "Ties between equal-length windows and runs of zeros: strict < keeps the earliest-ending window, and zeros are shrunk away whenever sum stays >= target so they never inflate the reported minimum length.",
      "target <= 0 or sums overflowing Number.MAX_SAFE_INTEGER: reject non-positive targets, validate value ranges on write, and consider BigInt or a bounded prefix-sum variant if totals can exceed the safe integer range."
    ],
    starter: `export function minRefillWindow(values, target) {
  if (!Number.isInteger(target) || target <= 0) throw new RangeError('target must be a positive integer');
  let left = 0, sum = 0, bestLength = Infinity, bestStart = -1, bestEnd = -1, bestSum = 0;
  for (let right = 0; right < values.length; right++) {
    const v = values[right];
    if (!Number.isInteger(v) || v < 0) throw new RangeError('values must be non-negative integers');
    sum += v;
    while (sum >= target) {
      const length = right - left + 1;
      if (length < bestLength) { bestLength = length; bestStart = left; bestEnd = right; bestSum = sum; }
      sum -= values[left++];
    }
  }
  return bestStart === -1
    ? { found: false, minLength: 0, startIndex: -1, endIndex: -1 }
    : { found: true, minLength: bestLength, startIndex: bestStart, endIndex: bestEnd, sum: bestSum };
}`,
    resources: [
      "Sliding window with two pointers for minimum-size subarray sum",
      "Monotonicity and why negative numbers break the two-pointer invariant",
      "Amortized O(n) analysis: each element enters and leaves the window once"
    ],
    hints: [
      "Nudge: Since all values are non-negative, if the current window already reaches the target, would adding more elements on the right ever give a shorter answer?",
      "Approach: Grow the window with right until sum >= target, then shrink from left in a while loop while recording the best length before each removal. Return the smallest length and its indices.",
      "Edge cases / pseudocode: reject negatives and target <= 0; use strict < for ties; reset sum from values[left++] inside while; save bestSum at update time; return found false when bestStart stays -1."
    ],
    tests: [
      "For values [1, 2, 3, 4, 5] with target 9 the result is minLength 2, startIndex 3, endIndex 4 with sum 9.",
      "For [1, 1, 1, 1] with target 11 the result is found false with minLength 0, and for target 4 it is the full array of length 4.",
      "For [1, 4, 4] with target 4 the first single-element window at index 1 is returned rather than the later tie at index 2, while [0, 1, 0, 1] with target 1 returns minLength 1 at index 1.",
      "Random non-negative arrays match an O(n^2) brute-force shortest-window search, and negative values are rejected."
    ],
    playground: "window-min",
    xp: 125,
    topics: ["Sliding Window", "Array", "Two Pointers"]
  },

  79: {
    summary: "Build a backend estimator that computes how much rainwater a row of rooftop tanks can trap between taller tanks on both sides, returning the total trapped units and an optional per-tank breakdown. This is the classic trapping rain water problem, solved in O(n) with two pointers and two running maxima. The challenge is moving the correct pointer at each step so the smaller side determines the water level, handling flat or monotonic skylines, and keeping the extra space at O(1).",
    stack: ["Node.js", "TypeScript", "Fastify", "Vitest", "PostgreSQL"],
    architecture: [
      ["Skyline API (Fastify)", "Validates tank heights, runs the solver, and returns total trapped water plus per-tank water units."],
      ["Height Validator", "Rejects negative, fractional, or non-finite heights and caps array length and total height to keep sums safe."],
      ["Two-Pointer Solver", "Maintains left and right indices plus leftMax and rightMax, always advancing the side with the shorter wall."],
      ["Per-Tank Water Writer", "Records waterAt[i] = min(maxLeft, maxRight) - heights[i] for each position as the pointer passes it."],
      ["Scenario Store (PostgreSQL)", "Persists skylines(id, name, heights JSONB, total_water INT, created_at) for saved examples and regression tests."]
    ],
    dataModel: "Skyline heights are non-negative integers representing tank wall heights in units, each with width 1. POST /skyline/trap { heights: number[] } -> { totalWater: number, waterAt: number[] }; saved skylines(id UUID PK, name TEXT, heights JSONB, total_water BIGINT, created_at TIMESTAMPTZ). For each index i, waterAt[i] = max(0, min(maxHeightToLeftIncludingI, maxHeightToRightIncludingI) - heights[i]).",
    steps: [
      ["Validate heights", "Require every height to be a non-negative safe integer and the array length to be reasonable for synchronous computation. Return totalWater 0 and waterAt [] for an empty array, and zeros for arrays with fewer than three tanks because two or fewer bars cannot enclose water."],
      ["Set up two pointers and running maxima", "Initialize left = 0, right = n - 1, leftMax = 0, rightMax = 0, total = 0, and waterAt = zeros(n). leftMax is the tallest wall seen from the left up to left, and rightMax is the tallest seen from the right up to right."],
      ["Choose the shorter side", "While left < right, compare heights[left] and heights[right]. If heights[left] <= heights[right], the water level at left is limited by leftMax because rightMax is at least heights[right] >= heights[left]; process the left pointer. Otherwise process right symmetrically from the right side."],
      ["Compute water when advancing", "For the left case: update leftMax = max(leftMax, heights[left]), set waterAt[left] = leftMax - heights[left], add it to total, and increment left. For the right case: update rightMax = max(rightMax, heights[right]), set waterAt[right] = rightMax - heights[right], add it to total, and decrement right. A bar taller than the running maximum traps zero because it becomes the new maximum."],
      ["Stop and return", "The loop ends when left === right; the meeting bar does not need processing because either side's maximum already bounds it at its own height, so its trapped water is zero. Return totalWater and waterAt, both exact integers."],
      ["Verify against the prefix-suffix reference", "Build leftMaxPrefix[i] and rightMaxSuffix[i] arrays and compute sum(min(prefix[i], suffix[i]) - heights[i]) as a reference oracle. Every bar's trapped water must match waterAt exactly, and the total must equal the sum."],
      ["Cache and visualize", "Cache results by hash of the heights array for repeated playground requests, store curated skylines in PostgreSQL, and draw bars and water fill in a chart with optional step-through of pointer movements."]
    ],
    complexity: {
      time: "O(n) because each iteration moves left or right inward exactly once, so at most n - 1 iterations occur and every bar is processed once.",
      space: "O(1) auxiliary space for the two pointers, two maxima, and total; O(n) total space when returning the waterAt array for per-tank visualization."
    },
    edgeCases: [
      "Fewer than three bars, empty input, or strictly increasing, strictly decreasing, or flat skylines: no water can be trapped, so totalWater is 0 and every waterAt entry is 0.",
      "Equal-height walls such as [2, 0, 2]: the <= comparison processing the left side still computes 2 units at the middle bar, so equality must not skip the middle; verify [3, 0, 3] also returns 3.",
      "Negative, NaN, or fractional heights and sums beyond Number.MAX_SAFE_INTEGER: reject invalid heights with 422 and validate or use BigInt when total volume can exceed safe integer range.",
      "Very wide arrays: avoid the O(n) prefix and suffix arrays in production if memory matters; the two-pointer version keeps working memory constant, and the reference prefix version belongs only in tests."
    ],
    starter: `export function trapRain(heights) {
  for (const h of heights) {
    if (!Number.isInteger(h) || h < 0) throw new RangeError('heights must be non-negative integers');
  }
  const waterAt = new Array(heights.length).fill(0);
  let left = 0, right = heights.length - 1, leftMax = 0, rightMax = 0, total = 0;
  while (left < right) {
    if (heights[left] <= heights[right]) {
      leftMax = Math.max(leftMax, heights[left]);
      waterAt[left] = leftMax - heights[left];
      total += waterAt[left];
      left++;
    } else {
      rightMax = Math.max(rightMax, heights[right]);
      waterAt[right] = rightMax - heights[right];
      total += waterAt[right];
      right--;
    }
  }
  return { total, waterAt };
}`,
    resources: [
      "Trapping Rain Water: prefix/suffix maxima and the two-pointer O(1)-space solution",
      "Two-pointer invariant: process the side bounded by the smaller known wall",
      "Monotonic stack alternative for trapping rainwater"
    ],
    hints: [
      "Nudge: Water above a bar is min(tallest wall to its left, tallest wall to its right) minus its own height. How can you know which side's maximum is the limiting one without precomputing both arrays?",
      "Approach: Keep pointers at both ends and the tallest wall seen from each side. Move the pointer whose current bar is shorter, update that side's maximum, add maximum - height, and repeat until pointers meet.",
      "Edge cases / pseudocode: use <= to advance left when heights tie; initialize maxima to 0 since heights are non-negative; n < 3 gives 0; left === right bar traps 0; prefix-suffix arrays are the test oracle."
    ],
    tests: [
      "For heights [0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1] the solver returns totalWater 6 and waterAt [0, 0, 1, 0, 1, 2, 1, 0, 0, 1, 0, 0].",
      "For [4, 2, 0, 3, 2, 5] the solver returns totalWater 9, and [2, 0, 2] returns 2.",
      "Strictly increasing [1, 2, 3, 4], strictly decreasing [4, 3, 2, 1], flat [3, 3, 3], and arrays with fewer than 3 bars all return totalWater 0.",
      "Random arrays of length up to 200 match the prefix-suffix reference implementation, and negative or fractional heights are rejected."
    ],
    playground: "container-water",
    xp: 130,
    topics: ["Two Pointers", "Array"]
  },

  80: {
    summary: "Build a backend matchmaker that pairs people on a dance floor so each pair's heights add up to a target sum, using a sorted height list and two pointers to emit as many disjoint pairs as possible. This is two-sum on sorted input adapted to pairing distinct people rather than finding one pair. The challenge is handling duplicate heights, preventing someone from pairing with themselves, and handling unsorted input without losing each dancer's identity.",
    stack: ["Node.js", "TypeScript", "Fastify", "PostgreSQL", "Vitest"],
    architecture: [
      ["Dance API (Fastify)", "Validates target and dancer list, runs the matcher, and returns matched pairs with original dancer details and unpaired count."],
      ["Roster Normalizer", "Creates a sorted copy ordered by heightCm ascending then original index so duplicates remain deterministic."],
      ["Two-Pointer Matcher", "Moves left or right inward based on whether the current pair sum is below, equal to, or above the target."],
      ["Hash-Map Variant", "Optional O(n) average matcher for unsorted or streaming rosters using complement counts and stored unmatched dancer indices."],
      ["Roster Store (PostgreSQL)", "Persists dancers(id, name, height_cm) for stored events and saved matching results per event."]
    ],
    dataModel: "dancers(id UUID PK, event_id UUID, name TEXT, height_cm INT CHECK (height_cm >= 0)); POST /dance/partners { target: number, dancers: [{ id, name, heightCm }] } -> { pairs: [{ a: Dancer & { originalIndex }, b: Dancer & { originalIndex } }], unpairedCount: number }. The two-pointer solver works on a copy sorted by (heightCm, originalIndex) and never pairs an element with itself because the loop runs while left < right.",
    steps: [
      ["Validate target and roster", "Require target to be an integer and every heightCm to be a non-negative safe integer; reject missing IDs or non-array input. Empty or single-person rosters return an empty pairs array with unpairedCount equal to the roster length."],
      ["Sort a copy while preserving identity", "Attach each dancer's original index, then sort by heightCm ascending and by original index for ties. Sorting a copy lets the response refer to the original people and positions, and O(n log n) sorting only happens when input is not already ordered."],
      ["Initialize two pointers", "Set left = 0 and right = sorted.length - 1 with an empty pairs array. The pointers always delimit the remaining unpaired candidates, and the loop condition left < right guarantees at least two distinct people are available."],
      ["Compare the pair sum", "Compute sum = sorted[left].heightCm + sorted[right].heightCm. If sum === target, record the pair, increment left, and decrement right so both people are consumed. If sum < target, increment left because the shortest remaining person cannot reach the target even with the tallest; if sum > target, decrement right because the tallest cannot pair with anyone remaining."],
      ["Argue greedy optimality", "When sum equals the target, the shortest remaining person can only pair with the tallest remaining value (or an equal duplicate of it), and the tallest can only pair with the shortest, so matching them cannot reduce the count of disjoint pairs. When sum is too small or too large, one endpoint provably has no valid partner and can be safely discarded, which is why the greedy two-pointer scan is optimal."],
      ["Support duplicate and edge heights", "Duplicate heights are distinct people with different original indices, so four people of height 3 with target 6 yield two pairs, not four or three. When target is even and both pointers land on the same person, left < right stops the loop and prevents a self-pair."],
      ["Offer the hash-map variant and test", "For unsorted streaming rosters, iterate dancers and keep a Map from needed complement height to unmatched dancer indices; pair immediately when a complement exists, otherwise record need[target - heightCm]. Compare both matchers on pair count for random rosters and return full pair details plus unpairedCount."]
    ],
    complexity: {
      time: "O(n log n) to sort an unsorted roster copy plus O(n) for the two-pointer scan, so O(n log n) overall for unsorted input and O(n) when heights are already sorted. The hash-map variant is O(n) expected time.",
      space: "O(n) auxiliary space for the sorted copy or hash map; the two-pointer scan itself uses O(1) extra space and O(p) for p output pairs."
    },
    edgeCases: [
      "Duplicates such as [3, 3, 3, 3] with target 6: indices 0 pairs with 3 and index 1 pairs with 2, producing exactly two disjoint pairs, and each person is used at most once.",
      "A single dancer or an odd count with target equal to twice one person's height: while left < right prevents pairing someone with themselves, leaving that person unpaired.",
      "Unsorted rosters containing negative or fractional heights: reject invalid heights with 422, and preserve original indices and IDs through the sort so the UI can highlight the right people.",
      "No valid pairs exist, for example [100, 110, 120] with target 500: return pairs [] and unpairedCount 3 rather than an error; sum overflow beyond safe integers should be guarded or handled with BigInt."
    ],
    starter: `export function matchPartners(dancers, target) {
  const sorted = dancers
    .map((dancer, index) => ({ ...dancer, index }))
    .sort((a, b) => a.heightCm - b.heightCm || a.index - b.index);
  const pairs = [];
  let left = 0, right = sorted.length - 1;
  while (left < right) {
    const sum = sorted[left].heightCm + sorted[right].heightCm;
    if (sum === target) {
      pairs.push([sorted[left], sorted[right]]);
      left++; right--;
    } else if (sum < target) left++;
    else right--;
  }
  return { pairs, unpairedCount: sorted.length - pairs.length * 2 };
}`,
    resources: [
      "Two-pointer technique on sorted arrays for pair-sum problems",
      "Two Sum variants: sorted two pointers vs hash-map complement lookup",
      "Greedy exchange argument for maximizing disjoint pairs"
    ],
    hints: [
      "Nudge: With sorted heights, if the shortest and tallest remaining people sum to less than the target, can the shortest person pair with anyone else? What if their sum is too large?",
      "Approach: Sort a copy by height, place pointers at both ends, and on equality pair and move both inward; otherwise move only the pointer that can no longer find a valid partner.",
      "Edge cases / pseudocode: while left < right avoids self-pairs; tie-sort by original index; on sum < target left++; on sum > target right--; unpairedCount = n - 2 * pairs.length; invalid heights rejected."
    ],
    tests: [
      "Heights [150, 155, 160, 165, 170] with target 320 return two pairs (150, 170) and (155, 165) with unpairedCount 1.",
      "Heights [3, 3, 3, 3] with target 6 return two pairs and unpairedCount 0, never pairing an index with itself.",
      "An unsorted roster [170, 150, 160, 160] with target 320 returns the two pairs 170+150 and 160+160 while preserving each dancer's original index and ID.",
      "Heights [100, 110, 120] with target 500 return pairs [] and unpairedCount 3, and [3] with target 6 returns zero pairs and unpairedCount 1."
    ],
    playground: "sum-pairs",
    xp: 100,
    topics: ["Two Pointers", "Array", "Hash"]
  },

  81: {
    summary: "Build a playful text transformer that reverses only the vowels in a sentence while leaving every consonant, digit, space, and punctuation mark exactly where it is. The trick is recognizing that only vowel positions get swapped, so two pointers can walk inward skipping non-vowel characters until they meet. The challenge is handling mixed case, Unicode code points, strings with no vowels, and preserving character positions while swapping.",
    stack: ["React", "TypeScript", "Vite", "Vitest", "Framer Motion"],
    architecture: [
      ["SentenceInput (React)", "Controlled textarea that debounces transformation, shows vowel positions, and offers share/copy actions."],
      ["Vowel Classifier", "Tests membership in a documented vowel set, defaulting to ASCII aeiou in both cases and treating y as a consonant."],
      ["Two-Pointer Reverser", "Converts text to code points, advances left and right past non-vowels, and swaps vowel characters in place."],
      ["Step Tracer", "Optionally records each pointer move and swap so the UI can animate the inward march."],
      ["ResultCard", "Displays the transformed sentence with vowel slots highlighted and confirms non-vowel characters never moved."]
    ],
    dataModel: "VOWELS = new Set('aeiouAEIOU'); transform input string -> output string of the same length, where the subsequence of vowels is reversed and every non-vowel stays at its exact original index. Optional trace: Array<{ left: number, right: number, action: 'skip-left' | 'skip-right' | 'swap', chars: string[] }>. Store recent transformations in component state or localStorage as { input, output, at }.",
    steps: [
      ["Define the vowel set explicitly", "Use a Set containing a, e, i, o, u and their uppercase forms; document that y is treated as a consonant and accented vowels such as e-acute are not in the default set. Keeping the rule in one helper makes the behavior testable and easy to extend if the product later wants Unicode-aware vowels."],
      ["Split into code point characters", "Convert the input with Array.from(text) instead of text.split('') so emoji and other astral characters remain single array entries. Only ASCII vowels ever swap, so non-vowels, including surrogate pairs and combining marks, stay at their original positions."],
      ["Walk pointers inward", "Set left = 0 and right = chars.length - 1. Inside while (left < right), advance left while chars[left] is not a vowel and left < right, then decrement right while chars[right] is not a vowel and left < right. Checking left < right inside each skip loop prevents pointers from crossing past each other on vowel-free segments."],
      ["Swap vowel pairs", "If left < right after both skip loops, both pointers sit on vowels: swap chars[left] and chars[right], then move left forward and right backward. If left >= right, Stop without swapping, which correctly leaves zero or one remaining vowel untouched."],
      ["Preserve case by swapping raw characters", "Swap the original characters rather than normalizing case, so 'Ice CreAm' becomes 'Ace CreIm' and uppercase vowels travel to the positions of the last vowels. Reversing the vowel subsequence automatically keeps every non-vowel index unchanged."],
      ["Animate and verify positions", "For the UI, record pointer positions and swaps to highlight vowels moving inward. After transformation, optionally diff input and output to assert that any index where the original character was a non-vowel still holds the identical character."],
      ["Test edge cases", "Cover empty strings, strings with no vowels, all-vowel strings, a single vowel, mixed punctuation and whitespace, mixed case, emoji prefixes, and long inputs to confirm linear time and no changes outside vowel positions."]
    ],
    complexity: {
      time: "O(n) where n is the number of code points because left moves right and right moves left, visiting each position at most once and performing O(1) work per step.",
      space: "O(n) for the mutable code point array since JavaScript strings are immutable, plus O(1) auxiliary space for pointers and the vowel Set; O(n) output string."
    },
    edgeCases: [
      "No vowels at all, such as 'rhythm' or '123 !?': both pointers meet without a swap and the function returns the original string exactly unchanged.",
      "All vowels, such as 'AEIOU' or 'aeiou': pointers swap at every step and the output is the full reversed string 'UOIEA' or 'uoiea'.",
      "Zero or one vowel present: empty input returns '', and single-vowel strings like 'a.b!c' or 'XyZ' remain unchanged because left and right never land on two distinct vowels.",
      "y, accented vowels, and astral characters: 'y' stays a consonant by default, 'e' with an accent is not in the ASCII vowel set and remains in place unless extended, and Array.from keeps emoji intact while ASCII vowels around them still reverse."
    ],
    starter: `const VOWELS = new Set('aeiouAEIOU');
export function reverseVowels(text) {
  const chars = Array.from(text);
  let left = 0, right = chars.length - 1;
  while (left < right) {
    while (left < right && !VOWELS.has(chars[left])) left++;
    while (left < right && !VOWELS.has(chars[right])) right--;
    if (left < right) {
      [chars[left], chars[right]] = [chars[right], chars[left]];
      left++; right--;
    }
  }
  return chars.join('');
}`,
    resources: [
      "Two-pointer technique for reversing a subsequence in place",
      "JavaScript string immutability and Array.from for Unicode code points",
      "LeetCode 345 Reverse Vowels of a String and vowel-set edge cases"
    ],
    hints: [
      "Nudge: Only the vowels change, and they end up in reverse order. How can two pointers find the next vowel from the left and the next vowel from the right without allocating a separate vowel list?",
      "Approach: Convert to a character array, place left and right at the ends, skip non-vowels inward on both sides, swap when both point at vowels, and repeat until the pointers meet. Join the array back into a string.",
      "Edge cases / pseudocode: include left < right in every skip loop to avoid out-of-bounds or crossing; swap actual characters to preserve case; Array.from for emoji; y and accented vowels are consonants by default; no vowels returns input unchanged."
    ],
    tests: [
      "reverseVowels('hello') returns 'holle' and reverseVowels('leetcode') returns 'leotcede'.",
      "reverseVowels('Ice CreAm') returns 'Ace CreIm', preserving uppercase and lowercase vowels while leaving consonants and spaces in place.",
      "reverseVowels('rhythm') returns 'rhythm' (y is a consonant), reverseVowels('AEIOU') returns 'UOIEA', reverseVowels('a.b!c') returns 'a.b!c', and reverseVowels('') returns ''.",
      "Every non-vowel index in the output equals the same index in the input for a sentence with punctuation, emoji, and mixed case, and an emoji prefix remains intact."
    ],
    playground: "reverse-vowels",
    xp: 90,
    topics: ["String", "Two Pointers"]
  }
}
