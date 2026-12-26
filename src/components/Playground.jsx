import { useEffect, useState, useRef } from 'react'
import { engineFor } from './playground/engines.js'
import { useLocalStorage } from '../hooks/useLocalStorage.js'

const defaults = (engine) => Object.fromEntries((engine.fields || []).map(f => [f.key, f.default ?? '']))

const LABELS = {
  '✅': '[ok]', '❌': '[fail]', '⛔': '[rejected]', '⚠': '[warn]', '🗑': '[delete]', '🧹': '[clean]',
  '🔗': '[link]', '♻': '[reuse]', '💾': '[write]', '🧪': '[eval]', '➕': '[add]', '🔁': '[retry]',
  '☠': '[dlq]', '🧮': '[calc]', '🚫': '[blocked]', '🔑': '[key]', '✍': '[write]', '📐': '[score]',
  '📅': '[scheduled]', '🔄': '[reset]', '🛒': '[cart]', '⚖': '[rule]', '📍': '[zone]', '⚡': '[rule]',
  '📊': '[group]', '🌳': '[trie]', '📏': '[distance]', '🏅': '[rank]', '🔢': '[count]', '⬆': '[push]',
  '⬇': '[pop]', '🔎': '[lookup]', '🧭': '[nav]', '✏': '[edit]', '🗓': '[scheduled]', '🔍': '[check]',
  '💍': '[ring]', '🔀': '[movement]', '📣': '[fanout]', '📈': '[rank]', '🤝': '[path]', '⚙': '[step]',
  '📘': '[course]', '📄': '[doc]', '📉': '[value]'
}

const clean = (s) => {
  let out = String(s ?? '')
  for (const [k, v] of Object.entries(LABELS)) out = out.split(k).join(v)
  return out.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '').replace(/\s{2,}/g, ' ').trim()
}
   
// Run user JS safely inside a short-lived Web Worker (prevents infinite loops from freezing the tab)
function runInSandbox(source, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const cleanedCode = String(source || '')
      .replace(/^\s*export\s+default\s+/gm, '')
      .replace(/^\s*export\s+/gm, '')

    const workerSrc = `
      self.onmessage = function(e) {
        const logs = [];
        function fmt(v) {
          if (typeof v === 'string') return v;
          if (v instanceof Error) return v.stack || v.message;
          try { return JSON.stringify(v, null, 2); } catch { return String(v); }
        }
        const console = {
          log: (...a) => logs.push({ kind: 'log', text: a.map(fmt).join(' ') }),
          info: (...a) => logs.push({ kind: 'log', text: a.map(fmt).join(' ') }),
          warn: (...a) => logs.push({ kind: 'warn', text: a.map(fmt).join(' ') }),
          error: (...a) => logs.push({ kind: 'err', text: a.map(fmt).join(' ') })
        };
        const module = { exports: {} };
        const exports = module.exports;
        const t0 = performance.now();
        try {
          const fn = new Function('console', 'module', 'exports', e.data);
          const ret = fn(console, module, exports);
          const ms = (performance.now() - t0).toFixed(2);
          self.postMessage({
            ok: true,
            logs,
            ret: ret !== undefined ? fmt(ret) : null,
            ms
          });
        } catch (err) {
          const ms = (performance.now() - t0).toFixed(2);
          self.postMessage({
            ok: false,
            logs,
            error: err && (err.stack || err.message) ? (err.stack || err.message) : String(err),
            ms
          });
        }
      };
    `

    const blob = new Blob([workerSrc], { type: 'application/javascript' })
    const url = URL.createObjectURL(blob)
    const worker = new Worker(url)

    const timer = setTimeout(() => {
      worker.terminate()
      URL.revokeObjectURL(url)
      resolve({
        ok: false,
        logs: [],
        error: `Execution timed out after ${timeoutMs}ms (infinite loop protection).`,
        ms: String(timeoutMs)
      })
    }, timeoutMs)

    worker.onmessage = (ev) => {
      clearTimeout(timer)
      worker.terminate()
      URL.revokeObjectURL(url)
      resolve(ev.data)
    }

    worker.onerror = (err) => {
      clearTimeout(timer)
      worker.terminate()
      URL.revokeObjectURL(url)
      resolve({ ok: false, logs: [], error: err.message || 'Runtime error', ms: '0.00' })
    }

    worker.postMessage(cleanedCode)
  })
}

export default function Playground({ p }) {
  const engine = engineFor(p.playground)
  const [mode, setMode] = useState('sim') // 'sim' | 'code'
  const [values, setValues] = useState(() => defaults(engine))
  const [state, setState] = useState(() => engine.init ? engine.init() : {})
  const [result, setResult] = useState(null)
  const [trace, setTrace] = useState([])

  // Code sandbox state (saved per project in localStorage)
  const starterCode = (p.starter && p.starter.trim())
    ? `${p.starter.trim()}\n\n// Try calling your functions below and click Run (Ctrl/Cmd + Enter)\nconsole.log('Testing ${p.title}...');\n`
    : `// Write your solution for ${p.title} in JavaScript\nfunction solve() {\n  return "ready";\n}\n\nconsole.log(solve());\n`

  const [code, setCode] = useLocalStorage(`bl-code-${p.id}`, starterCode)
  const [running, setRunning] = useState(false)
  const [runOut, setRunOut] = useState(null)
  const editorRef = useRef(null)

  const runAction = (label) => {
    let nextState, nextValues
    const out = engine.run({
      values,
      action: label,
      state,
      setState: (fn) => { nextState = typeof fn === 'function' ? fn(state) : fn },
      setValues: (fn) => { nextValues = typeof fn === 'function' ? fn(values) : fn }
    })
    if (nextState !== undefined) setState(nextState)
    if (nextValues !== undefined) setValues(prev => ({ ...prev, ...nextValues }))
    if (out?.nextState !== undefined) setState(out.nextState)
    if (out?.setValues) setValues(prev => ({ ...prev, ...out.setValues }))
    if (out) {
      setResult(out)
      if (out.trace?.length) setTrace(t => [...[...out.trace].reverse(), ...t].slice(0, 40))
    }
  }

  useEffect(() => {
    if (engine.actions?.length) runAction(engine.actions[0].label)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id])

  const resetSim = () => {
    setValues(defaults(engine))
    setState(engine.init ? engine.init() : {})
    setResult(null)
    setTrace([])
  }

  const executeCode = async () => {
    setRunning(true)
    const res = await runInSandbox(code)
    setRunOut(res)
    setRunning(false)
  }

  const handleEditorKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      executeCode()
      return
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      const el = editorRef.current
      if (!el) return
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = code.slice(0, start) + '  ' + code.slice(end)
      setCode(next)
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 2
      })
    }
  }

  const setField = (key, val) => setValues(v => ({ ...v, [key]: val }))

  return (
    <div className="playground">
      <div className="play-head">
        <div>
          <h3>{mode === 'sim' ? engine.title : `${p.title} · Code Sandbox`}</h3>
          <p>{mode === 'sim' ? engine.intro : 'Write & test your JavaScript implementation right in the browser (runs in an isolated Web Worker).'}</p>
        </div>
        <div className="play-switch" role="tablist" aria-label="Playground mode">
          <button className={mode === 'sim' ? 'active' : ''} onClick={() => setMode('sim')}>Live Simulation</button>
          <button className={mode === 'code' ? 'active' : ''} onClick={() => setMode('code')}>Code Sandbox</button>
        </div>
      </div>

      {mode === 'sim' && (
        <>
          <div className="play-controls">
            <div className="field-row">
              {(engine.fields || []).map(f => (
                <div className="field" key={f.key}>
                  <label htmlFor={`pg-${f.key}`}>{f.label}</label>
                  {f.type === 'select' ? (
                    <select id={`pg-${f.key}`} value={values[f.key]} onChange={e => setField(f.key, e.target.value)}>
                      {f.options.map(o => <option key={o}>{o}</option>)}
                    </select>
                  ) : f.type === 'checkbox' ? (
                    <input id={`pg-${f.key}`} type="checkbox" checked={!!values[f.key]} onChange={e => setField(f.key, e.target.checked)} />
                  ) : (
                    <input id={`pg-${f.key}`} type={f.type || 'text'} value={values[f.key]} placeholder={f.placeholder} onChange={e => setField(f.key, e.target.value)} />
                  )}
                </div>
              ))}
            </div>
            <div className="play-actions">
              {(engine.actions || []).map(a => (
                <button key={a.label} className={`btn ${a.kind === 'primary' ? 'btn-primary' : ''}`} onClick={() => runAction(a.label)}>
                  {a.label}
                </button>
              ))}
              <button className="btn btn-ghost" onClick={resetSim}>Reset</button>
            </div>
          </div>

          <div className="play-out">
            <div className="out-box">
              <h4>Output</h4>
              {result ? (
                <>
                  <div className={`result-line ${/\[rejected\]|reject|invalid|fail|no |blocked|cycle|empty|definitely not/i.test(clean(result.headline)) ? 'bad' : ''}`}>
                    {clean(result.headline)}
                  </div>
                  {result.lines?.length > 0 && (
                    <ul style={{ marginTop: 10, paddingLeft: 17 }}>
                      {result.lines.map((l, i) => <li key={i} className="muted" style={{ fontSize: 12.5 }}>{clean(l)}</li>)}
                    </ul>
                  )}
                  {result.cells?.length > 0 && (
                    <div className="vis-row">
                      {result.cells.map((c, i) => <span key={i} className={`vis-cell ${c.kind || ''}`}>{clean(c.label)}</span>)}
                    </div>
                  )}
                </>
              ) : <p className="dim">Choose an action to run this simulation.</p>}
            </div>

            <div className="out-box">
              <div className="spread" style={{ marginBottom: 10 }}>
                <h4 style={{ margin: 0 }}>Execution trace {trace.length > 0 ? `(${trace.length})` : ''}</h4>
                {trace.length > 0 && (
                  <button className="btn btn-sm btn-ghost" style={{ padding: '2px 7px', fontSize: 11 }} onClick={() => setTrace([])}>Clear</button>
                )}
              </div>
              {trace.length ? (
                <ul className="trace">{trace.map((t, i) => <li key={i}>{clean(t)}</li>)}</ul>
              ) : <p className="dim">Each step appears here as it runs.</p>}
            </div>
          </div>

          {engine.tryThis?.length > 0 && (
            <div className="try-box">
              <b>Things to try</b>
              <ul>{engine.tryThis.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          )}
        </>
      )}

      {mode === 'code' && (
        <>
          <div className="sandbox-wrap">
            <div className="sandbox-editor">
              <div className="sandbox-bar">
                <span>{p.title.toLowerCase().replace(/\W+/g, '-')}.js · auto-saved</span>
                <div className="row" style={{ gap: 6 }}>
                  <button
                    className="btn btn-sm btn-ghost"
                    style={{ padding: '4px 8px', fontSize: 11 }}
                    onClick={() => { setCode(starterCode); setRunOut(null) }}
                  >
                    Reset starter
                  </button>
                  <button
                    className="btn btn-sm btn-primary"
                    style={{ padding: '4px 10px', fontSize: 11.5 }}
                    onClick={executeCode}
                    disabled={running}
                  >
                    {running ? 'Running...' : '▶ Run (⌘↵)'}
                  </button>
                </div>
              </div>
              <textarea
                ref={editorRef}
                className="sandbox-textarea"
                spellCheck={false}
                value={code}
                onChange={e => setCode(e.target.value)}
                onKeyDown={handleEditorKeyDown}
                aria-label="JavaScript code editor"
              />
            </div>

            <div className="sandbox-console">
              <div className="spread" style={{ marginBottom: 10 }}>
                <h4 style={{ fontSize: 11.5, color: 'var(--dim)', margin: 0 }}>Console output</h4>
                {runOut && (
                  <span className="mono" style={{ fontSize: 11, color: runOut.ok ? 'var(--verify)' : 'var(--alert)' }}>
                    {runOut.ok ? 'OK' : 'Error'} · {runOut.ms} ms
                  </span>
                )}
              </div>

              {!runOut ? (
                <p className="dim" style={{ fontSize: 12.5 }}>
                  Click <b>Run</b> (or press <code>Ctrl/Cmd + Enter</code>) to execute your code and see <code>console.log</code> output here.
                </p>
              ) : (
                <ul className="console-list">
                  {runOut.logs.map((entry, i) => (
                    <li key={i} className={`console-item ${entry.kind}`}>{entry.text}</li>
                  ))}
                  {runOut.ret !== null && (
                    <li className="console-item ret">→ {runOut.ret}</li>
                  )}
                  {runOut.error && (
                    <li className="console-item err">{runOut.error}</li>
                  )}
                  {runOut.ok && runOut.logs.length === 0 && runOut.ret === null && (
                    <li className="console-item dim">Code executed with no console output. Add console.log(...) to inspect values.</li>
                  )}
                </ul>
              )}
            </div>
          </div>

          {p.tests?.length > 0 && (
            <div className="try-box">
              <b>Acceptance tests to verify in your code</b>
              <ul>{p.tests.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          )}
        </>
      )}
    </div>
  )
}