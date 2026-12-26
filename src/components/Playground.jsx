import { useEffect, useState } from 'react'
import { engineFor } from './playground/engines.js'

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

export default function Playground({ p }) {
  const engine = engineFor(p.playground)
  const [values, setValues] = useState(() => defaults(engine))
  const [state, setState] = useState(() => engine.init ? engine.init() : {})
  const [result, setResult] = useState(null)
  const [trace, setTrace] = useState([])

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

  const reset = () => {
    setValues(defaults(engine))
    setState(engine.init ? engine.init() : {})
    setResult(null)
    setTrace([])
  }

  const setField = (key, val) => setValues(v => ({ ...v, [key]: val }))

  return <div className="playground">
    <div className="play-head">
      <div>
        <h3>{engine.title}</h3>
        <p>{engine.intro}</p>
      </div>
      <span className="pill diff-easy">Live simulation</span>
    </div>

    <div className="play-controls">
      <div className="field-row">
        {(engine.fields || []).map(f => <div className="field" key={f.key}>
          <label htmlFor={`pg-${f.key}`}>{f.label}</label>
          {f.type === 'select'
            ? <select id={`pg-${f.key}`} value={values[f.key]} onChange={e => setField(f.key, e.target.value)}>{f.options.map(o => <option key={o}>{o}</option>)}</select>
            : f.type === 'checkbox'
              ? <input id={`pg-${f.key}`} type="checkbox" checked={!!values[f.key]} onChange={e => setField(f.key, e.target.checked)} />
              : <input id={`pg-${f.key}`} type={f.type || 'text'} value={values[f.key]} placeholder={f.placeholder} onChange={e => setField(f.key, e.target.value)} />}
        </div>)}
      </div>
      <div className="play-actions">
        {(engine.actions || []).map((a, i) => <button key={a.label} className={`btn ${a.kind === 'primary' ? 'btn-primary' : ''}`} onClick={() => runAction(a.label)}>{a.label}</button>)}
        <button className="btn btn-ghost" onClick={reset}>Reset</button>
      </div>
    </div>

    <div className="play-out">
      <div className="out-box">
        <h4>Output</h4>
        {result ? <>
          <div className={`result-line ${/\[rejected\]|reject|invalid|fail|no |blocked|cycle|empty|definitely not/i.test(clean(result.headline)) ? 'bad' : ''}`}>{clean(result.headline)}</div>
          {result.lines?.length > 0 && <ul style={{ marginTop: 10, paddingLeft: 17 }}>{result.lines.map((l, i) => <li key={i} className="muted" style={{ fontSize: 12.5 }}>{clean(l)}</li>)}</ul>}
          {result.cells?.length > 0 && <div className="vis-row">{result.cells.map((c, i) => <span key={i} className={`vis-cell ${c.kind || ''}`}>{clean(c.label)}</span>)}</div>}
        </> : <p className="dim">Choose an action to run this simulation.</p>}
      </div>
      <div className="out-box">
        <h4>Execution trace</h4>
        {trace.length ? <ul className="trace">{trace.map((t, i) => <li key={i}>{clean(t)}</li>)}</ul> : <p className="dim">Each step appears here as it runs.</p>}
      </div>
    </div>

    {engine.tryThis?.length > 0 && <div className="try-box">
      <b>Things to try</b>
      <ul>{engine.tryThis.map((t, i) => <li key={i}>{t}</li>)}</ul>
    </div>}
  </div>
}
