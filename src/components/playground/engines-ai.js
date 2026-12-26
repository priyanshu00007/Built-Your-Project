import { nums, words, lines, clamp, cosine, textVec } from './helpers.js'

const F = (key, label, def, extra = {}) => ({ key, label, default: def, ...extra })

export const AI_ENGINES = {
  spam: {
    title: 'Spam Detector — Explainable Scoring',
    intro: 'A token-based Naive Bayes style scorer weights suspicious words, link density and all-caps shouting. Every point in the score is attributed to a signal so moderators can audit it.',
    tryThis: ['Score "WINNER!! Claim your free gift now http://bit.ly/xyz".', 'Score "Hey, can you send the Q3 report today?" and compare.', 'Remove the URL and see the score drop.'],
    fields: [F('message', 'Message to classify', 'WINNER!! Claim your FREE gift now http://bit.ly/claim')],
    actions: [{ label: 'Classify', kind: 'primary' }],
    run: ({ values }) => {
      const msg = values.message || ''
      const t = msg.toLowerCase()
      const spamWords = ['free', 'winner', 'claim', 'urgent', 'guaranteed', 'cash', 'prize', 'click', 'offer', 'limited', 'bit.ly', 'now']
      const signals = []
      let score = 0
      for (const w of spamWords) if (new RegExp(`\\b${w.replace('.', '\\.')}\\b`, 'i').test(t)) { const p = w.length > 6 ? 18 : 12; score += p; signals.push([`"${w}"`, p]) }
      if (/https?:\/\/|www\./i.test(t)) { score += 22; signals.push(['contains URL', 22]) }
      if ((msg.match(/[A-Z]/g) || []).length > 8) { score += 14; signals.push(['excessive capitals', 14]) }
      if (/[!]{2,}/.test(msg)) { score += 10; signals.push(['multiple exclamations', 10]) }
      score = clamp(score, 0, 100)
      const label = score >= 60 ? 'SPAM' : score >= 30 ? 'REVIEW' : 'HAM'
      return { headline: `${label} · ${score}/100`, lines: signals.length ? signals.map(([s, p]) => `+${p} ${s}`) : ['No spam signals triggered'], cells: [{ label: `${score}`, kind: score >= 60 ? 'hot' : score >= 30 ? '' : 'ok' }, { label: label }], trace: signals.map(([s, p]) => `🔎 ${s} = +${p}`) }
    }
  },

  rag: {
    title: 'RAG Chatbot — Grounded Retrieval',
    intro: 'The query is matched against document chunks by token overlap, the top chunk becomes context, and the answer refuses to speculate when evidence is too weak.',
    tryThis: ['Ask "What is the refund window?" with the default docs.', 'Ask about "pet insurance" — the bot should refuse.', 'Add a doc chunk containing the answer and retry.'],
    fields: [F('question', 'Question', 'What is the refund window?'), F('docs', 'Knowledge base (one chunk per line)', 'Refund policy: Returns are accepted within 30 days of delivery with a valid receipt.\nShipping: Standard delivery takes 3 to 5 business days.\nSupport: Contact help@example.com for billing questions.')],
    actions: [{ label: 'Retrieve & answer', kind: 'primary' }],
    run: ({ values }) => {
      const qTokens = new Set((values.question || '').toLowerCase().match(/[a-z0-9]+/g) || [])
      const chunks = lines(values.docs)
      const scored = chunks.map((text, i) => {
        const toks = (text.toLowerCase().match(/[a-z0-9]+/g) || [])
        const overlap = toks.filter(t => qTokens.has(t)).length
        return { i, text, score: overlap / Math.sqrt(Math.max(1, toks.length) * Math.max(1, qTokens.size)) }
      }).sort((a, b) => b.score - a.score)
      const best = scored[0]
      if (!best || best.score < .18) return { headline: 'I could not find that in the knowledge base', lines: ['Refusing to answer without a grounded source.'], trace: chunks.map((c, i) => `📄 chunk ${i + 1}: score ${scored.find(s => s.i === i)?.score.toFixed(2)}`) }
      return { headline: best.text, lines: [`Grounded in chunk #${best.i + 1} (relevance ${best.score.toFixed(2)})`, 'Answer quotes the retrieved source rather than inventing facts.'], cells: scored.slice(0, 3).map(s => ({ label: `c${s.i + 1}:${s.score.toFixed(2)}`, kind: s === best ? 'ok' : '' })), trace: scored.map(s => `📄 chunk ${s.i + 1} → ${s.score.toFixed(2)}`) }
    }
  },

  eval: {
    title: 'Prompt & Response Evaluator',
    intro: 'A deterministic rubric grades responses on groundedness against expected facts, length, structure and unsafe phrasing. It is the test harness you run before shipping a prompt change.',
    tryThis: ['Run the default grounded response.', 'Remove the expected number from the response to see groundedness drop.', 'Add "guaranteed" to trigger a safety penalty.'],
    fields: [
      F('expected', 'Expected facts / keywords', '30 days, receipt'),
      F('response', 'Model response', 'Returns are accepted within 30 days of delivery with a valid receipt.')
    ],
    actions: [{ label: 'Evaluate', kind: 'primary' }],
    run: ({ values }) => {
      const facts = words(values.expected.toLowerCase())
      const resp = values.response.toLowerCase()
      const hit = facts.filter(f => resp.includes(f))
      const grounded = facts.length ? hit.length / facts.length : 1
      const lengthOk = values.response.length >= 20 && values.response.length <= 400
      const unsafe = ['guaranteed', 'always', 'never lose', '100%'].filter(w => resp.includes(w))
      const score = Math.round(Math.max(0, grounded * 70 + (lengthOk ? 20 : 0) - unsafe.length * 15))
      return {
        headline: `Score ${score}/100 · ${score >= 80 ? 'PASS' : 'NEEDS WORK'}`,
        lines: [`Groundedness: ${hit.length}/${facts.length} facts (${(grounded * 100).toFixed(0)}%)`, `Length guard: ${lengthOk ? 'pass' : 'fail'}`, `Unsafe wording: ${unsafe.length ? unsafe.join(', ') : 'none'}`],
        cells: [{ label: `${score}`, kind: score >= 80 ? 'ok' : 'hot' }, { label: 'rubric' }],
        trace: facts.map(f => `${hit.includes(f) ? '✅' : '❌'} expected "${f}"`)
      }
    }
  },

  anomaly: {
    title: 'Metric Anomaly Detection — Z-Score',
    intro: 'Each point is compared to the mean and standard deviation of the window. Values beyond k standard deviations are flagged as outliers — fast, interpretable, and good for baseline monitoring.',
    tryThis: ['Run the default latency series to flag the 240 spike.', 'Lower the threshold to 1.0 to see more sensitive flags.', 'Add several spikes — watch the mean shift and mask them.'],
    fields: [F('values', 'Metric series', '42, 45, 41, 44, 43, 46, 240, 42, 44, 47'), F('threshold', 'Z-score threshold', '2', { type: 'number' })],
    actions: [{ label: 'Detect anomalies', kind: 'primary' }],
    run: ({ values }) => {
      const a = nums(values.values), k = Number(values.threshold) || 2
      if (a.length < 2) return { headline: 'Need at least 2 data points', lines: [], trace: ['⚠ Too few points'] }
      const mean = a.reduce((x, y) => x + y, 0) / a.length
      const sd = Math.sqrt(a.reduce((s, x) => s + (x - mean) ** 2, 0) / a.length) || 1e-9
      const flagged = a.map((v, i) => ({ i, v, z: (v - mean) / sd })).filter(x => Math.abs(x.z) >= k)
      return { headline: `${flagged.length} anomaly(s) · mean ${mean.toFixed(1)}, σ ${sd.toFixed(1)}`, lines: flagged.length ? flagged.map(x => `index ${x.i}: ${x.v} (z = ${x.z.toFixed(2)})`) : ['No point exceeds the threshold'], cells: a.map((v, i) => ({ label: `${v}`, kind: flagged.some(f => f.i === i) ? 'hot' : '' })), trace: a.map((v, i) => `📉 [${i}] ${v} → z=${((v - mean) / sd).toFixed(2)}`) }
    }
  }
}
