import Icon from './Icon.jsx'
import { dailyProject, lastDays } from '../data/daily.js'

const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export default function TodayBuild({ problems, solved, bookmarks, activity, checkDone, onOpen, onToggleBookmark, onToggleStopwatch, stopOpen }) {
  const today = dailyProject(problems)
  if (!today) return null
  const diffClass = today.difficulty === 'Easy' ? 'diff-easy' : today.difficulty === 'Medium' ? 'diff-medium' : 'diff-hard'
  const nextDays = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i + 1)
    return { date: d, project: dailyProject(problems, i + 1) }
  })
  const days = lastDays(activity, 14)
  const done = checkDone(today)
  const built = solved.includes(today.id)

  return <div className="today-view">
    <div className="section-head">
      <div>
        <span className="hero-eyebrow">Daily build · {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        <h1>Today's build</h1>
        <p>One focused project picked for everyone each day. Finish it, then come back tomorrow for the next one.</p>
      </div>
    </div>

    <div className="today-hero" style={{ '--cat-accent': today.accent, '--cat-soft': today.soft }}>
      <div className="today-main">
        <div className="row" style={{ gap: 10 }}>
          <span className="mission-icon">{today.icon}</span>
          <div className="row" style={{ gap: 6 }}>
            <span className={`pill ${diffClass}`}>{today.difficulty}</span>
            <span className="tag">{today.time}</span>
            <span className="tag dsa">{today.category}</span>
            <span className="tag">{today.xp} XP</span>
          </div>
        </div>
        <h2>{today.title}</h2>
        <p className="today-summary">{today.summary}</p>
        <div className="stack-list">{(today.stack || []).map(s => <span className="tag" key={s}>{s}</span>)}</div>
        <div className="row" style={{ marginTop: 4 }}>
          <button className="btn btn-primary" onClick={() => onOpen(today, 'Build Guide')}>Open build guide</button>
          <button className="btn" onClick={() => onOpen(today, 'Playground')}><Icon name="play" size={13} filled /> Try playground</button>
          <button className={`btn ${bookmarks.includes(today.id) ? 'btn-on' : 'btn-ghost'}`} onClick={() => onToggleBookmark(today.id)}><Icon name="star" size={14} filled={bookmarks.includes(today.id)} /> {bookmarks.includes(today.id) ? 'Saved' : 'Save'}</button>
        </div>
        {done > 0 && <div className="today-progress">
          <div className="spread"><span className="dim">Your progress on today's project</span><span className="mono" style={{ color: 'var(--verify)' }}>{done}/{today.checklist.length}</span></div>
          <div className="bar verify"><div style={{ width: `${Math.round(done / today.checklist.length * 100)}%` }} /></div>
        </div>}
      </div>
      <aside className="today-side">
        <div className="today-badge">{built ? 'Built today' : 'Today'}</div>
        <span className="today-num">#{String(today.id).padStart(2, '0')}</span>
        <p className="dim" style={{ fontSize: 12 }}>Core pattern</p>
        <b>{today.dsa}</b>
        <p className="dim" style={{ fontSize: 12, marginTop: 10 }}>Skills</p>
        <div className="stack-list">{(today.topics || []).map(t => <span className="tag dsa" key={t}>{t}</span>)}</div>
      </aside>
    </div>

    <div className="today-lower">
      <div className="panel">
        <div className="spread" style={{ marginBottom: 12 }}>
          <div><h3>Up next this week</h3><p className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>The daily rotation ahead — open any one early if you cannot wait.</p></div>
        </div>
        <div className="week-list">
          {nextDays.map(({ date, project }) => <button className="week-row" key={date.toISOString()} onClick={() => onOpen(project, 'Build Guide')}>
            <span className="week-day"><b>{WEEK[date.getDay()]}</b><span className="dim mono">{date.getDate()}</span></span>
            <span className="week-title">{project.title}</span>
            <span className="tag">{project.time}</span>
            <Icon name="arrowRight" size={14} />
          </button>)}
        </div>
      </div>

      <div className="today-sidecol">
        <div className="panel">
          <h3>Build momentum</h3>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>Every tick or finished build lights up a day.</p>
          <div className="momentum-dots">
            {days.map(d => <div className={`momentum-day ${d.active ? 'on' : ''} ${d.isToday ? 'today' : ''}`} key={d.key} title={d.key}>
              <span className="momentum-pip" />
              <span className="mono">{d.day}</span>
            </div>)}
          </div>
          <div className="divider" />
          <div className="spread">
            <div><b style={{ display: 'block', fontSize: 13.5 }}>Time-box today's build</b><span className="muted" style={{ fontSize: 12.5 }}>Use the floating stopwatch — it never blocks the page.</span></div>
          </div>
          <button className="btn btn-sm" style={{ marginTop: 10 }} onClick={onToggleStopwatch}><Icon name="timer" size={14} /> {stopOpen ? 'Close stopwatch' : 'Open stopwatch'}</button>
        </div>
        <div className="panel today-tip">
          <h3>How to use the daily build</h3>
          <ol className="muted" style={{ marginTop: 8, fontSize: 12.8 }}>
            <li>Skim the build guide and architecture before coding.</li>
            <li>Start the stopwatch and time-box the first two steps.</li>
            <li>Run the playground and verify every acceptance test.</li>
            <li>Mark it built to extend your streak and earn XP.</li>
          </ol>
        </div>
      </div>
    </div>
  </div>
}
