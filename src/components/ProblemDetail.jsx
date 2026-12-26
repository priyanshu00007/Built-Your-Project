import { useState } from 'react'
import Playground from './Playground.jsx'
import Icon from './Icon.jsx'

const TABS = ['Overview', 'Build Guide', 'Playground', 'Checklist', 'Hints', 'Tests']

export default function ProblemDetail({ p, initialTab = 'Overview', onBack, checklist, toggleCheck, bookmarks, onBookmark, solved, onToggleSolved }) {
  const [tab, setTab] = useState(TABS.includes(initialTab) ? initialTab : 'Overview')
  const [revealed, setRevealed] = useState(0)
  const [verified, setVerified] = useState([])
  const done = checklist.filter(Boolean).length
  const pct = Math.round(done / Math.max(1, checklist.length) * 100)
  const diffClass = p.difficulty === 'Easy' ? 'diff-easy' : p.difficulty === 'Medium' ? 'diff-medium' : 'diff-hard'

  return <div className="detail">
    <div className="detail-top">
      <div className="breadcrumb"><button className="btn btn-sm btn-ghost" onClick={onBack}>← All projects</button><span>/</span><span>{p.category}</span><span>/</span><span style={{ color: 'var(--paper)' }}>{p.title}</span></div>
      <span className="mono dim">Project #{String(p.id).padStart(2, '0')} · {p.xp} XP</span>
    </div>

    <div className="workbench">
      <aside className="mission" style={{ '--cat-accent': p.accent, '--cat-soft': p.soft }}>
        <div className="row" style={{ gap: 12 }}>
          <span className="mission-icon">{p.icon}</span>
          <div><span className={`pill ${diffClass}`}>{p.difficulty}</span><span className="tag" style={{ marginLeft: 6 }}>{p.platform}</span></div>
        </div>
        <div><h1>{p.title}</h1><p className="muted" style={{ marginTop: 6, fontSize: 13 }}>{p.category} · {p.time} build</p></div>
        <div className="mission-meta">
          <div className="meta-box"><span>Core pattern</span><b>{p.dsa}</b></div>
          <div className="meta-box"><span>Reward</span><b>{p.xp} XP</b></div>
        </div>
        <div>
          <h4>Recommended stack</h4>
          <div className="stack-list">{(p.stack || []).map(s => <span className="tag" key={s}>{s}</span>)}</div>
        </div>
        <div>
          <h4>Build checklist · {done}/{checklist.length}</h4>
          <div className="bar verify"><div style={{ width: `${pct}%` }} /></div>
        </div>
        <div className="mission-actions">
          <button className={`btn ${solved ? 'btn-on' : 'btn-primary'}`} onClick={() => onToggleSolved(p.id)}>{solved ? '✓ Built' : 'Mark as built'}</button>
          <button className={`btn ${bookmarks ? 'btn-on' : ''}`} onClick={() => onBookmark(p.id)}><Icon name="star" size={14} filled={bookmarks} /> {bookmarks ? 'Saved' : 'Save'}</button>
        </div>
      </aside>

      <div className="detail-main">
        <div className="tabs" role="tablist">{TABS.map(t => <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)}>{t}</button>)}</div>

        {tab === 'Overview' && <div className="panel">
          <div className="panel-section">
            <h3>What you are building</h3>
            <p className="panel-lead" style={{ marginTop: 10 }}>{p.summary}</p>
            {!!p.topics?.length && <div className="stack-list" style={{ marginTop: 12 }}>{p.topics.map(t => <span className="tag dsa" key={t}>{t}</span>)}</div>}
          </div>
          <div className="panel-section">
            <h3>The task</h3>
            <p className="panel-lead" style={{ marginTop: 10 }}>{p.task}</p>
            <div className="complexity-grid">
              <div className="complexity-cell"><span>Time complexity</span><code>{p.complexity.time}</code></div>
              <div className="complexity-cell"><span>Space complexity</span><code>{p.complexity.space}</code></div>
            </div>
          </div>
          <div className="panel-section">
            <h3>How to work through this project</h3>
            <ol className="muted" style={{ marginTop: 10, maxWidth: '72ch' }}>
              <li>Read the Build Guide for the stack, architecture and data model.</li>
              <li>Work through the numbered build steps, ticking your Checklist as you go.</li>
              <li>Experiment in the interactive Playground to see the core algorithm live.</li>
              <li>Check every acceptance test and reveal Hints only when stuck.</li>
            </ol>
            <div className="row" style={{ marginTop: 16 }}>
              <button className="btn btn-primary" onClick={() => setTab('Build Guide')}>Open build guide</button>
              <button className="btn" onClick={() => setTab('Playground')}>Try the playground</button>
            </div>
          </div>
        </div>}

        {tab === 'Build Guide' && <div className="panel">
          <div className="panel-section">
            <h3>Stack & tools</h3>
            <p className="panel-lead">What to use and why each piece belongs in this build.</p>
            <div className="stack-list">{(p.stack || []).map(s => <span className="tag" key={s} style={{ fontSize: 12, padding: '6px 10px' }}>{s}</span>)}</div>
          </div>

          <div className="panel-section">
            <h3>Architecture</h3>
            <p className="panel-lead">Follow the flow from left to right / top to bottom.</p>
            <div className="arch">{(p.architecture || []).map(([name, role], i) => <div key={name}>
              <div className="arch-node"><b>{name}</b><span>{role}</span></div>
              {i < p.architecture.length - 1 && <div className="arch-flow" />}
            </div>)}</div>
          </div>

          <div className="panel-section">
            <h3>Data model & interfaces</h3>
            <div className="callout verify" style={{ marginTop: 10 }}><code>{p.dataModel}</code></div>
          </div>

          <div className="panel-section">
            <h3>Step-by-step build plan</h3>
            <div className="build-steps" style={{ marginTop: 12 }}>
              {(p.steps || []).map(([title, detail], i) => <div className="build-step" key={title}>
                <span className="step-num">{String(i + 1).padStart(2, '0')}</span>
                <div><h4>{title}</h4><p>{detail}</p></div>
              </div>)}
            </div>
          </div>

          <div className="panel-section">
            <h3>Complexity target</h3>
            <div className="complexity-grid" style={{ marginTop: 10 }}>
              <div className="complexity-cell"><span>Time</span><code>{p.complexity.time}</code></div>
              <div className="complexity-cell"><span>Space</span><code>{p.complexity.space}</code></div>
            </div>
          </div>

          <div className="panel-section two-col">
            <div className="info-box"><h4>Edge cases & pitfalls</h4><ul>{(p.edgeCases || []).map((e, i) => <li key={i}>{e}</li>)}</ul></div>
            <div className="info-box"><h4>Study before you code</h4><ul>{(p.resources || []).map((r, i) => <li key={i}>{r}</li>)}</ul></div>
          </div>

          <div className="panel-section">
            <h3>Starter skeleton</h3>
            <p className="panel-lead">A minimal shape to get your first working version on disk.</p>
            <div className="code-block">
              <div className="code-bar"><span>starter · {p.title.toLowerCase().replace(/\W+/g, '-')}</span><span>copy & extend</span></div>
              <pre><code>{p.starter}</code></pre>
            </div>
          </div>
        </div>}

        {tab === 'Playground' && <div className="panel"><Playground key={p.id} p={p} /></div>}

        {tab === 'Checklist' && <div className="panel">
          <div className="spread"><div><h3>Your build checklist</h3><p className="muted" style={{ marginTop: 4 }}>Derived from this project's build steps. Saved automatically.</p></div><b className="mono" style={{ color: 'var(--signal)' }}>{done}/{p.checklist.length} · {pct}%</b></div>
          <div className="bar verify" style={{ margin: '14px 0' }}><div style={{ width: `${pct}%` }} /></div>
          {p.checklist.map((c, i) => <label className={`check ${checklist[i] ? 'done' : ''}`} key={i}>
            <input type="checkbox" checked={!!checklist[i]} onChange={() => toggleCheck(i)} />
            <span>{c}</span>
          </label>)}
        </div>}

        {tab === 'Hints' && <div className="panel">
          <h3>Progressive hints</h3>
          <p className="muted" style={{ marginTop: 4, marginBottom: 14 }}>Reveal one at a time — {revealed} of 3 shown.</p>
          {(p.hints || []).map((h, i) => <div className="hint" key={i}>
            <div className="hint-head"><b>Hint {i + 1} · {['Direction', 'Approach', 'Edge cases'][i]}</b>{i >= revealed && <button className="btn btn-sm" onClick={() => setRevealed(i + 1)}>Reveal</button>}</div>
            {i < revealed && <p>{h}</p>}
          </div>)}
          <div className="callout" style={{ marginTop: 16 }}><b>Playground tip:</b> Run the smallest input first, then an edge case, then a burst. Watch the execution trace to verify your mental model.</div>
        </div>}

        {tab === 'Tests' && <div className="panel">
          <div className="spread"><div><h3>Acceptance tests</h3><p className="muted" style={{ marginTop: 4 }}>Tick each criterion as you verify it in your implementation or the Playground.</p></div><b className="mono" style={{ color: 'var(--verify)' }}>{verified.filter(Boolean).length}/{p.tests.length} verified</b></div>
          {p.tests.map((t, i) => <div className={`test ${verified[i] ? 'pass' : ''}`} key={i} style={{ cursor: 'pointer' }} onClick={() => setVerified(v => { const n = [...v]; n[i] = !n[i]; return n })}>
            <span className="test-mark">{verified[i] ? '✓' : '○'}</span><span>{t}</span>
          </div>)}
          <div className="row" style={{ marginTop: 16 }}>
            <button className="btn btn-primary" onClick={() => setTab('Playground')}>Verify in Playground</button>
            {verified.filter(Boolean).length === p.tests.length && <button className="btn btn-on" onClick={() => onToggleSolved(p.id)}>{solved ? '✓ Marked as built' : 'Mark project as built'}</button>}
          </div>
        </div>}
      </div>
    </div>
  </div>
}
