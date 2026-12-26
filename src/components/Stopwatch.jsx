import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import { useLocalStorage } from '../hooks/useLocalStorage.js'

const pad = (n) => String(n).padStart(2, '0')

export function formatMs(ms, centis = true) {
  const totalCs = Math.floor(Math.max(0, ms) / 10)
  const cs = totalCs % 100
  const totalSec = Math.floor(totalCs / 100)
  const s = totalSec % 60
  const m = Math.floor(totalSec / 60) % 60
  const h = Math.floor(totalSec / 3600)
  const base = h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
  return centis ? `${base}.${pad(cs)}` : base
}

export default function Stopwatch({ open, onOpenChange }) {
  const [sw, setSw] = useLocalStorage('bl-stopwatch', { base: 0, startedAt: null, laps: [] })
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!sw.startedAt) return
    const id = setInterval(() => setTick(t => (t + 1) % 100000), 47)
    return () => clearInterval(id)
  }, [sw.startedAt])

  const elapsed = sw.base + (sw.startedAt ? Date.now() - sw.startedAt : 0)
  const running = !!sw.startedAt
  const started = elapsed > 0 || sw.base > 0

  const start = () => { if (!running) setSw(s => ({ ...s, startedAt: Date.now() })) }
  const pause = () => { if (running) setSw(s => ({ ...s, base: s.base + (Date.now() - s.startedAt), startedAt: null })) }
  const reset = () => setSw({ base: 0, startedAt: null, laps: [] })
  const lap = () => {
    if (!started) return
    setSw(s => ({ ...s, laps: [...s.laps, elapsed] }))
  }

  return <>
    {!open && <button className={`stop-fab ${running ? 'running' : ''}`} onClick={() => onOpenChange(true)} aria-label="Open stopwatch" title="Stopwatch">
      <Icon name="timer" size={17} />
      {running && <span className="mono">{formatMs(elapsed)}</span>}
    </button>}

    {open && <section className="stop-panel" aria-label="Stopwatch">
      <header className="stop-head">
        <span className="stop-title"><Icon name="timer" size={15} /> Stopwatch</span>
        <div className="row" style={{ gap: 6 }}>
          <span className={`stop-state ${running ? 'live' : ''}`}>{running ? 'Running' : started ? 'Paused' : 'Ready'}</span>
          <button className="btn btn-icon btn-ghost stop-close" onClick={() => onOpenChange(false)} aria-label="Close stopwatch" title="Close"><Icon name="close" size={14} /></button>
        </div>
      </header>
      <div className={`stop-time mono ${running ? 'running' : ''}`} aria-live="off">{formatMs(elapsed)}</div>
      <div className="stop-actions">
        <button className={`btn btn-sm ${running ? '' : 'btn-primary'}`} onClick={running ? pause : start}>
          <Icon name={running ? 'pause' : 'play'} size={13} filled={!running} /> {running ? 'Pause' : started ? 'Resume' : 'Start'}
        </button>
        <button className="btn btn-sm" onClick={lap} disabled={!started}><Icon name="flag" size={13} /> Lap</button>
        <button className="btn btn-sm btn-ghost" onClick={reset} disabled={!started}><Icon name="reset" size={13} /> Reset</button>
      </div>
      {sw.laps.length > 0 ? <ol className="stop-laps">
        {sw.laps.map((total, i) => {
          const prev = i ? sw.laps[i - 1] : 0
          return <li key={i}>
            <span className="dim">Lap {i + 1}</span>
            <span className="mono">{formatMs(total - prev)}</span>
            <span className="mono dim">{formatMs(total)}</span>
          </li>
        }).reverse()}
      </ol> : <p className="stop-hint">Use it to time-box a build step. It stays out of your way while you work and keeps running between pages.</p>}
    </section>}
  </>
}
