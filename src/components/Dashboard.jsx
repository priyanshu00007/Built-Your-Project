import { useState } from 'react'
import Icon from './Icon.jsx'
import { DSA_TOPICS } from '../data/problems.js'
import { dailyProject, lastDays } from '../data/daily.js'

const DIFF = { Easy: 0, Medium: 1, Hard: 2 }
const CATALOG = { 'T-Shirt': 1999, Hoodie: 4999, Cap: 1499 }

export default function Dashboard({
  problems, solved, activity, streak, checkProgress, xp, checkDone, paths,
  onOpen, onOpenProjects, onExploreTopic, onOpenPath, onOpenToday, onOpenRandom,
  onToggleStopwatch, stopOpen
}) {
  const [cart, setCart] = useState(['T-Shirt', 'Hoodie'])
  const today = dailyProject(problems)
  const days = lastDays(activity, 14)
  const builtToday = activity.includes(days[days.length - 1]?.key)
  const cartProject = problems.find(p => p.id === 16) || problems[0]
  const totalCents = cart.reduce((sum, item) => sum + (CATALOG[item] || 0), 0)

  const inProgress = problems
    .map(p => ({ p, done: checkDone(p), total: p.checklist.length }))
    .filter(x => x.done > 0 && !solved.includes(x.p.id))
    .sort((a, b) => b.done / b.total - a.done / a.total || a.p.id - b.p.id)[0]

  const recommended = problems
    .filter(p => !solved.includes(p.id))
    .sort((a, b) => DIFF[a.difficulty] - DIFF[b.difficulty] || a.id - b.id)[0]

  const next = inProgress || (recommended ? { p: recommended, done: checkDone(recommended), total: recommended.checklist.length } : null)
  const topicCounts = DSA_TOPICS.filter(t => t !== 'All DSA').map(t => ({
    topic: t,
    count: problems.filter(p => (p.topics || []).includes(t)).length
  }))
  const topicMax = Math.max(1, ...topicCounts.map(t => t.count))

  return (
    <div>
      <div className="hero">
        <div>
          <span className="hero-eyebrow">Engineering workbench · {problems.length} real-world projects</span>
          <h1>Learn by building the real thing.</h1>
          <p className="hero-lead">
            System design, backend, AI engineering and every DSA pattern — each project ships with a stack, architecture, step-by-step plan, acceptance tests and a live playground you can break.
          </p>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={onOpenToday}><Icon name="calendar" size={15} /> Today's build</button>
            <button className="btn" onClick={onOpenProjects}>Explore all {problems.length} projects</button>
            <button className="btn btn-ghost" onClick={onOpenRandom}><Icon name="shuffle" size={15} /> Surprise me</button>
          </div>
        </div>

        <div className="terminal" aria-label="Interactive starter snippet">
          <div className="terminal-bar">
            <span className="dot" /><span className="dot" /><span className="dot" />
            <span className="terminal-file">apparel-cart.js</span>
            <span className="terminal-live">Live</span>
          </div>
          <pre>
            <code>
              <span className="tok-com">// money lives in integer cents</span>{'\n'}
              <span className="tok-key">const</span> catalog = {'{\n'}
              {'  '}<span className="tok-str">'T-Shirt'</span>: <span className="tok-num">1999</span>,{' '}
              <span className="tok-str">'Hoodie'</span>: <span className="tok-num">4999</span>,{' '}
              <span className="tok-str">'Cap'</span>: <span className="tok-num">1499</span>{'\n'}
              {'}'}{'\n\n'}
              <span className="tok-key">function</span> total(cart) {'{\n'}
              {'  '}<span className="tok-key">return</span> cart.reduce((sum, item) =&gt; sum + catalog[item], <span className="tok-num">0</span>){'\n'}
              {'}'}{'\n\n'}
              total([{cart.map((item, i) => <span key={i}><span className="tok-str">'{item}'</span>{i < cart.length - 1 ? ', ' : ''}</span>)}]){'\n'}
              <span className="tok-com">// {totalCents} cents → ${(totalCents / 100).toFixed(2)}, exact</span>
            </code>
          </pre>
          <div className="terminal-controls">
            <button className="terminal-chip" onClick={() => setCart(c => c.length < 5 ? [...c, 'T-Shirt'] : c)}>+ T-Shirt</button>
            <button className="terminal-chip" onClick={() => setCart(c => c.length < 5 ? [...c, 'Hoodie'] : c)}>+ Hoodie</button>
            <button className="terminal-chip" onClick={() => setCart(c => c.length < 5 ? [...c, 'Cap'] : c)}>+ Cap</button>
            <button className="terminal-chip" style={{ marginLeft: 'auto', color: 'var(--muted)' }} onClick={() => setCart([])}>Clear</button>
          </div>
          <button className="terminal-foot" onClick={() => onOpen(cartProject, 'Playground')}>
            <span>#16 · Apparel Shopping Cart</span>
            <span className="go">Open playground →</span>
          </button>
        </div>
      </div>

      <div className="stats-row section">
        <div className="stat">
          <span className="stat-label">Projects built</span>
          <span className="stat-value">{solved.length} <span className="dim" style={{ fontSize: 15, fontWeight: 500 }}>/ {problems.length}</span></span>
          <span className="stat-sub">{Math.round(solved.length / problems.length * 100)}% of the catalog</span>
        </div>
        <div className="stat">
          <span className="stat-label">Total XP</span>
          <span className="stat-value">{xp.toLocaleString()}</span>
          <span className="stat-sub">Earned from completed builds</span>
        </div>
        <div className="stat">
          <span className="stat-label">Checklist progress</span>
          <span className="stat-value">{checkProgress}%</span>
          <span className="stat-sub">Across every build plan</span>
        </div>
        <div className="stat">
          <span className="stat-label">Current streak</span>
          <span className="stat-value">{streak} <span className="dim" style={{ fontSize: 15, fontWeight: 500 }}>{streak === 1 ? 'day' : 'days'}</span></span>
          <span className="stat-sub">{builtToday ? 'Active today — keep going' : 'Tick a step or build today'}</span>
        </div>
      </div>

      <div className="dash-grid section">
        {today && (
          <section className="panel today-card" style={{ '--cat-accent': today.accent, '--cat-soft': today.soft }}>
            <div className="spread">
              <span className="eyebrow-sm"><Icon name="calendar" size={14} /> Today's build</span>
              <span className="mono dim">#{String(today.id).padStart(2, '0')} · {today.xp} XP</span>
            </div>
            <div className="today-card-body">
              <span className="mission-icon">{today.icon}</span>
              <div>
                <h2>{today.title}</h2>
                <p className="muted" style={{ marginTop: 6, fontSize: 13.5, maxWidth: '62ch' }}>{today.summary}</p>
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className={`pill ${today.difficulty === 'Easy' ? 'diff-easy' : today.difficulty === 'Medium' ? 'diff-medium' : 'diff-hard'}`}>{today.difficulty}</span>
              <span className="tag">{today.time}</span>
              <span className="tag dsa">{today.dsa}</span>
              {(today.topics || []).map(t => <span className="tag" key={t}>{t}</span>)}
            </div>
            <div className="row" style={{ marginTop: 2 }}>
              <button className="btn btn-primary" onClick={() => onOpen(today, 'Build Guide')}>Open build guide</button>
              <button className="btn" onClick={() => onOpen(today, 'Playground')}><Icon name="play" size={13} filled /> Try playground</button>
              <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={onOpenToday}>
                View this week <Icon name="arrowRight" size={13} />
              </button>
            </div>
          </section>
        )}

        <aside className="dash-side">
          {next && (
            <section className="panel next-card">
              <span className="eyebrow-sm">{inProgress ? 'Continue building' : 'Recommended next'}</span>
              <div className="spread" style={{ alignItems: 'flex-start', marginTop: 9 }}>
                <div>
                  <h3 style={{ fontSize: 17 }}>{next.p.title}</h3>
                  <p className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>{next.p.category} · {next.p.difficulty} · {next.p.time}</p>
                </div>
                <span className="card-icon" style={{ '--cat-accent': next.p.accent, '--cat-soft': next.p.soft }}>{next.p.icon}</span>
              </div>
              {next.done > 0 ? (
                <div style={{ marginTop: 12 }}>
                  <div className="spread" style={{ fontSize: 11.5, marginBottom: 6 }}>
                    <span className="dim">Checklist</span>
                    <span className="mono" style={{ color: 'var(--verify)' }}>{next.done}/{next.total}</span>
                  </div>
                  <div className="bar verify"><div style={{ width: `${Math.round(next.done / next.total * 100)}%` }} /></div>
                </div>
              ) : (
                <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>The easiest unsolved project — a clean win to keep momentum.</p>
              )}
              <button className="btn btn-primary btn-sm" style={{ marginTop: 12 }} onClick={() => onOpen(next.p, inProgress ? 'Checklist' : 'Build Guide')}>
                {inProgress ? 'Continue checklist' : 'Start project'} <Icon name="arrowRight" size={13} />
              </button>
            </section>
          )}

          <section className="panel momentum-card">
            <div className="spread">
              <span className="eyebrow-sm"><Icon name="target" size={14} /> Consistency</span>
              <span className="mono" style={{ color: 'var(--signal)', fontSize: 12 }}>{streak}-day streak</span>
            </div>
            <div className="momentum-dots">
              {days.map(d => (
                <div className={`momentum-day ${d.active ? 'on' : ''} ${d.isToday ? 'today' : ''}`} key={d.key} title={d.key}>
                  <span className="momentum-pip" /><span className="mono">{d.day}</span>
                </div>
              ))}
            </div>
            <div className="spread" style={{ marginTop: 12 }}>
              <span className="dim" style={{ fontSize: 12 }}>Time-box a build with the stopwatch</span>
              <button className="btn btn-sm" onClick={onToggleStopwatch}>
                <Icon name="timer" size={14} /> {stopOpen ? 'Close' : 'Open'}
              </button>
            </div>
          </section>
        </aside>
      </div>

      <section className="section">
        <div className="section-head">
          <div>
            <h2>DSA patterns, one project each</h2>
            <p>Every topic below maps to real mini-projects with a working playground — click a topic to filter the catalog.</p>
          </div>
          <span className="mono dim">{problems.filter(p => p.category.startsWith('DSA')).length} DSA projects</span>
        </div>
        <div className="topic-grid">
          {topicCounts.map(({ topic, count }) => (
            <button className="topic-tile" key={topic} onClick={() => onExploreTopic(topic)}>
              <div className="spread"><b>{topic}</b><span className="mono dim">{count}</span></div>
              <div className="topic-meter"><div style={{ width: `${Math.max(8, Math.round(count / topicMax * 100))}%` }} /></div>
              <span className="topic-go">Explore <Icon name="arrowRight" size={12} /></span>
            </button>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <div><h2>Learning paths</h2><p>Curated sequences that take you from foundations to job-ready systems.</p></div>
          <button className="btn btn-sm" onClick={onOpenPath}>All paths <Icon name="arrowRight" size={13} /></button>
        </div>
        <div className="dash-paths">
          {paths.map(path => {
            const items = path.ids.map(id => problems.find(p => p.id === id)).filter(Boolean)
            const built = items.filter(p => solved.includes(p.id)).length
            return (
              <button className="dash-path" key={path.title} onClick={onOpenPath}>
                <div className="spread"><b>{path.title}</b><span className="mono dim">{built}/{items.length}</span></div>
                <p className="muted">{path.desc}</p>
                <div className="bar verify"><div style={{ width: `${items.length ? built / items.length * 100 : 0}%` }} /></div>
              </button>
            )
          })}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><div><h2>How this workbench works</h2><p>Four steps from reading a brief to shipping a working feature.</p></div></div>
        <div className="steps-rail">
          {[
            ['Pick a real project', "Filter by category, stack, DSA pattern or difficulty — or let Today's build choose."],
            ['Follow the build guide', 'Stack choices, architecture flow, data model and numbered steps.'],
            ['Experiment live', 'Run the interactive playground, then inspect the execution trace.'],
            ['Prove it works', 'Tick the checklist, verify every acceptance test and save your notes.']
          ].map(([title, desc], i) => (
            <div className="rail-step" key={title}>
              <span className="rail-num">{i + 1}</span>
              <h4>{title}</h4>
              <p>{desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}