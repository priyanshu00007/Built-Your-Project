import { useState } from 'react'
import Playground from './Playground.jsx'
import Icon from './Icon.jsx'

const TABS = ['Overview', 'Build Guide', 'Playground', 'Checklist', 'Hints', 'Tests', 'Notes']
const LANG_LABEL = { js: 'JS / TS', py: 'Python', go: 'Go' }

export default function ProblemDetail({
  p, initialTab = 'Overview', onBack, onPrev, onNext,
  checklist, toggleCheck, verifiedTests = [], onToggleTest,
  note = '', onSaveNote, bookmarks, onBookmark, solved, onToggleSolved
}) {
  const [tab, setTab] = useState(TABS.includes(initialTab) ? initialTab : 'Overview')
  const [revealed, setRevealed] = useState(0)
  const [openFollowUps, setOpenFollowUps] = useState({})
  const [lang, setLang] = useState('js')
  const [copied, setCopied] = useState(false)

  const done = checklist.filter(Boolean).length
  const pct = Math.round(done / Math.max(1, checklist.length) * 100)
  const testsDone = verifiedTests.filter(Boolean).length
  const diffClass = p.difficulty === 'Easy' ? 'diff-easy' : p.difficulty === 'Medium' ? 'diff-medium' : 'diff-hard'

  const starterMap = typeof p.starter === 'object' && p.starter !== null
    ? p.starter
    : { js: p.starter || '' }
  const langs = Object.keys(starterMap).filter(k => starterMap[k])
  const activeLang = langs.includes(lang) ? lang : (langs[0] || 'js')
  const activeStarter = starterMap[activeLang] || ''

  const copyStarter = async () => {
    try {
      await navigator.clipboard.writeText(activeStarter)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {}
  }

  return (
    <div className="detail">
      <div className="detail-top">
        <div className="breadcrumb">
          <button className="btn btn-sm btn-ghost" onClick={onBack}>← All projects</button>
          <span>/</span>
          <span>{p.category}</span>
          <span>/</span>
          <span style={{ color: 'var(--paper)' }}>{p.title}</span>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <span className="mono dim" style={{ marginRight: 6 }}>#{String(p.id).padStart(2, '0')} · {p.xp} XP</span>
          {onPrev && <button className="btn btn-sm" onClick={onPrev} title="Previous project">← Prev</button>}
          {onNext && <button className="btn btn-sm" onClick={onNext} title="Next project">Next →</button>}
        </div>
      </div>

      <div className="workbench">
        <aside className="mission" style={{ '--cat-accent': p.accent, '--cat-soft': p.soft }}>
          <div className="row" style={{ gap: 12 }}>
            <span className="mission-icon">{p.icon}</span>
            <div>
              <span className={`pill ${diffClass}`}>{p.difficulty}</span>
              <span className="tag" style={{ marginLeft: 6 }}>{p.platform}</span>
            </div>
          </div>

          <div>
            <h1>{p.title}</h1>
            <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>{p.category} · {p.time} build</p>
          </div>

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
            <button className={`btn ${solved ? 'btn-on' : 'btn-primary'}`} onClick={() => onToggleSolved(p.id)}>
              {solved ? '✓ Built' : 'Mark as built'}
            </button>
            <button className={`btn ${bookmarks ? 'btn-on' : ''}`} onClick={() => onBookmark(p.id)}>
              <Icon name="star" size={14} filled={bookmarks} /> {bookmarks ? 'Saved' : 'Save'}
            </button>
          </div>
        </aside>

        <div className="detail-main">
          <div className="tabs" role="tablist">
            {TABS.map(t => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                className={`tab ${tab === t ? 'active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t}
                {t === 'Checklist' && done > 0 && <span className="tab-badge">{done}/{checklist.length}</span>}
                {t === 'Tests' && testsDone > 0 && <span className="tab-badge">{testsDone}/{p.tests.length}</span>}
                {t === 'Notes' && note.trim().length > 0 && <span className="tab-badge">Saved</span>}
              </button>
            ))}
          </div>

          {tab === 'Overview' && (
            <div className="panel">
              <div className="panel-section">
                <h3>What you are building</h3>
                <p className="panel-lead" style={{ marginTop: 10 }}>{p.summary}</p>

                {p.scenario && (
                  <div className="callout" style={{ marginTop: 12 }}>
                    <b>Production context:</b> {p.scenario}
                  </div>
                )}

                {p.scale && (
                  <div className="scale-grid">
                    {p.scale.throughput && <div className="scale-cell"><span>Target throughput</span><b>{p.scale.throughput}</b></div>}
                    {p.scale.memory && <div className="scale-cell"><span>Memory footprint</span><b>{p.scale.memory}</b></div>}
                    {p.scale.latency && <div className="scale-cell"><span>Latency budget</span><b>{p.scale.latency}</b></div>}
                  </div>
                )}

                {!!p.topics?.length && (
                  <div className="stack-list" style={{ marginTop: 14 }}>
                    {p.topics.map(t => <span className="tag dsa" key={t}>{t}</span>)}
                  </div>
                )}
              </div>

              <div className="panel-section">
                <h3>The task</h3>
                <p className="panel-lead" style={{ marginTop: 10 }}>{p.task}</p>
                <div className="complexity-grid">
                  <div className="complexity-cell"><span>Time complexity</span><code>{p.complexity.time}</code></div>
                  <div className="complexity-cell"><span>Space complexity</span><code>{p.complexity.space}</code></div>
                </div>

                {p.breakIt?.length > 0 && (
                  <div className="breakit-box">
                    <h4>Break it · Failure scenarios to test</h4>
                    <ul>{p.breakIt.map((b, i) => <li key={i}>{b}</li>)}</ul>
                  </div>
                )}
              </div>

              <div className="panel-section">
                <h3>How to work through this project</h3>
                <ol className="muted" style={{ marginTop: 10, maxWidth: '72ch' }}>
                  <li>Read the Build Guide for the stack, architecture, trade-offs, and data model.</li>
                  <li>Work through the numbered build steps, ticking your Checklist as you go.</li>
                  <li>Experiment in the interactive Simulation or Code Sandbox.</li>
                  <li>Verify every acceptance test and capture key trade-offs in Notes.</li>
                </ol>
                <div className="row" style={{ marginTop: 16 }}>
                  <button className="btn btn-primary" onClick={() => setTab('Build Guide')}>Open build guide</button>
                  <button className="btn" onClick={() => setTab('Playground')}>Try the playground</button>
                </div>
              </div>
            </div>
          )}

          {tab === 'Build Guide' && (
            <div className="panel">
              <div className="panel-section">
                <h3>Stack & tools</h3>
                <p className="panel-lead">What to use and why each piece belongs in this build.</p>
                <div className="stack-list">
                  {(p.stack || []).map(s => (
                    <span className="tag" key={s} style={{ fontSize: 12, padding: '6px 10px' }}>{s}</span>
                  ))}
                </div>
              </div>

              <div className="panel-section">
                <h3>Architecture</h3>
                <p className="panel-lead">Follow the flow from top to bottom.</p>
                <div className="arch">
                  {(p.architecture || []).map(([name, role], i) => (
                    <div key={name}>
                      <div className="arch-node"><b>{name}</b><span>{role}</span></div>
                      {i < p.architecture.length - 1 && <div className="arch-flow" />}
                    </div>
                  ))}
                </div>
              </div>

              {p.fileTree?.length > 0 && (
                <div className="panel-section">
                  <h3>Project folder structure</h3>
                  <p className="panel-lead">Suggested multi-file layout for building the complete project locally.</p>
                  <div className="file-tree">{p.fileTree.join('\n')}</div>
                </div>
              )}

              {p.tradeoffs?.length > 0 && (
                <div className="panel-section">
                  <h3>Design trade-offs</h3>
                  <p className="panel-lead">Compare competing approaches before locking in your design.</p>
                  <div className="tradeoff-wrap">
                    <table className="tradeoff-table">
                      <thead>
                        <tr><th>Approach</th><th>Pros</th><th>Cons</th><th>Best when</th></tr>
                      </thead>
                      <tbody>
                        {p.tradeoffs.map(([name, pros, cons, when]) => (
                          <tr key={name}>
                            <td><b>{name}</b></td>
                            <td style={{ color: 'var(--verify)' }}>{pros}</td>
                            <td className="muted">{cons}</td>
                            <td className="muted">{when}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="panel-section">
                <h3>Data model & interfaces</h3>
                <div className="callout verify" style={{ marginTop: 10 }}><code>{p.dataModel}</code></div>
              </div>

              <div className="panel-section">
                <h3>Step-by-step build plan</h3>
                <div className="build-steps" style={{ marginTop: 12 }}>
                  {(p.steps || []).map(([title, detail], i) => (
                    <div className="build-step" key={title}>
                      <span className="step-num">{String(i + 1).padStart(2, '0')}</span>
                      <div><h4>{title}</h4><p>{detail}</p></div>
                    </div>
                  ))}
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
                <div className="info-box">
                  <h4>Edge cases & pitfalls</h4>
                  <ul>{(p.edgeCases || []).map((e, i) => <li key={i}>{e}</li>)}</ul>
                </div>
                <div className="info-box">
                  <h4>Study before you code</h4>
                  <ul>{(p.resources || []).map((r, i) => <li key={i}>{r}</li>)}</ul>
                </div>
              </div>

              <div className="panel-section">
                <h3>Starter skeleton</h3>
                <p className="panel-lead">A minimal shape to get your first working version running.</p>
                <div className="code-block">
                  <div className="code-bar">
                    <span>starter · {p.title.toLowerCase().replace(/\W+/g, '-')}</span>
                    <div className="row" style={{ gap: 8 }}>
                      {langs.length > 1 && (
                        <div className="lang-tabs" role="tablist">
                          {langs.map(k => (
                            <button key={k} className={activeLang === k ? 'active' : ''} onClick={() => setLang(k)}>
                              {LANG_LABEL[k] || k}
                            </button>
                          ))}
                        </div>
                      )}
                      <button className="btn btn-sm btn-ghost" style={{ padding: '3px 8px', fontSize: 11 }} onClick={copyStarter}>
                        <Icon name={copied ? 'check' : 'copy'} size={12} /> {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                  <pre><code>{activeStarter}</code></pre>
                </div>
              </div>

              {p.followUps?.length > 0 && (
                <div className="panel-section">
                  <h3>Staff-level interview follow-ups</h3>
                  <p className="panel-lead">Test your deeper architectural understanding after building.</p>
                  {p.followUps.map(([q, a], i) => (
                    <div className="followup-item" key={i}>
                      <div className="followup-q">
                        <span>{q}</span>
                        <button
                          className="btn btn-sm"
                          onClick={() => setOpenFollowUps(prev => ({ ...prev, [i]: !prev[i] }))}
                        >
                          {openFollowUps[i] ? 'Hide' : 'Answer'}
                        </button>
                      </div>
                      {openFollowUps[i] && <div className="followup-a">{a}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'Playground' && <div className="panel"><Playground key={p.id} p={p} /></div>}

          {tab === 'Checklist' && (
            <div className="panel">
              <div className="spread">
                <div>
                  <h3>Your build checklist</h3>
                  <p className="muted" style={{ marginTop: 4 }}>Derived from this project's build steps. Saved automatically.</p>
                </div>
                <b className="mono" style={{ color: 'var(--signal)' }}>{done}/{p.checklist.length} · {pct}%</b>
              </div>
              <div className="bar verify" style={{ margin: '14px 0' }}><div style={{ width: `${pct}%` }} /></div>
              {p.checklist.map((c, i) => (
                <label className={`check ${checklist[i] ? 'done' : ''}`} key={i}>
                  <input type="checkbox" checked={!!checklist[i]} onChange={() => toggleCheck(i)} />
                  <span>{c}</span>
                </label>
              ))}
            </div>
          )}

          {tab === 'Hints' && (
            <div className="panel">
              <h3>Progressive hints</h3>
              <p className="muted" style={{ marginTop: 4, marginBottom: 14 }}>Reveal one at a time — {revealed} of 3 shown.</p>
              {(p.hints || []).map((h, i) => (
                <div className="hint" key={i}>
                  <div className="hint-head">
                    <b>Hint {i + 1} · {['Direction', 'Approach', 'Edge cases'][i]}</b>
                    {i >= revealed && <button className="btn btn-sm" onClick={() => setRevealed(i + 1)}>Reveal</button>}
                  </div>
                  {i < revealed && <p>{h}</p>}
                </div>
              ))}
              <div className="callout" style={{ marginTop: 16 }}>
                <b>Playground tip:</b> Run the smallest input first, then an edge case, then a burst. Watch the execution trace to verify your mental model.
              </div>
            </div>
          )}

          {tab === 'Tests' && (
            <div className="panel">
              <div className="spread">
                <div>
                  <h3>Acceptance tests</h3>
                  <p className="muted" style={{ marginTop: 4 }}>Tick each criterion as you verify it. Saved automatically in your browser.</p>
                </div>
                <b className="mono" style={{ color: 'var(--verify)' }}>{testsDone}/{p.tests.length} verified</b>
              </div>
              {p.tests.map((t, i) => (
                <div
                  className={`test ${verifiedTests[i] ? 'pass' : ''}`}
                  key={i}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onToggleTest(i)}
                >
                  <span className="test-mark">{verifiedTests[i] ? '✓' : '○'}</span>
                  <span>{t}</span>
                </div>
              ))}
              <div className="row" style={{ marginTop: 16 }}>
                <button className="btn btn-primary" onClick={() => setTab('Playground')}>Verify in Playground</button>
                {testsDone === p.tests.length && p.tests.length > 0 && (
                  <button className="btn btn-on" onClick={() => onToggleSolved(p.id)}>
                    {solved ? '✓ Marked as built' : 'Mark project as built'}
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === 'Notes' && (
            <div className="panel">
              <div className="spread" style={{ marginBottom: 12 }}>
                <div>
                  <h3>Architecture & interview notes</h3>
                  <p className="muted" style={{ marginTop: 4 }}>Write down trade-offs, bottlenecks, or lessons learned. Auto-saved locally.</p>
                </div>
                <span className="mono dim" style={{ fontSize: 11.5 }}>{note.length} chars</span>
              </div>
              <textarea
                rows={11}
                style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 13, lineHeight: 1.6, resize: 'vertical' }}
                placeholder={`Notes for ${p.title}...\n- Core data structure & why:\n- Bottleneck at 10x scale:\n- Edge case I tested:`}
                value={note}
                onChange={e => onSaveNote(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}