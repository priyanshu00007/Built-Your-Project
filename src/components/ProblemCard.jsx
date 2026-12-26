import Icon from './Icon.jsx'

export default function ProblemCard({ p, onOpen, bookmarked, onBookmark, solved, onToggleSolved, checkDone = 0 }) {
  const diffClass = p.difficulty === 'Easy' ? 'diff-easy' : p.difficulty === 'Medium' ? 'diff-medium' : 'diff-hard'
  const total = p.checklist?.length || 9
  const pct = Math.round(checkDone / total * 100)
  return <article className="card" style={{ '--cat-accent': p.accent, '--cat-soft': p.soft }}>
    <div className="card-top">
      <span className="card-icon">{p.icon}</span>
      <div className="row" style={{ gap: 4 }}>
        <span className="card-id">#{String(p.id).padStart(2, '0')}</span>
        <button className="btn btn-icon btn-ghost" title={bookmarked ? 'Remove from saved' : 'Save project'} aria-label={bookmarked ? 'Remove from saved' : 'Save project'} onClick={() => onBookmark(p.id)}><Icon name="star" size={15} filled={bookmarked} /></button>
      </div>
    </div>
    <div>
      <h3 onClick={() => onOpen(p)}>{p.title}</h3>
      <p className="card-desc" style={{ marginTop: 5 }}>{p.summary || p.description}</p>
    </div>
    <div className="card-tags">
      <span className={`pill ${diffClass}`}>{p.difficulty}</span>
      <span className="tag">{p.time}</span>
      <span className="tag dsa">{p.dsa}</span>
    </div>
    <div className="card-stack">{(p.stack || []).slice(0, 3).map(s => <span className="tag" key={s}>{s}</span>)}</div>
    <div className="card-foot">
      <div className="card-progress">
        <div className="bar verify"><div style={{ width: `${pct}%` }} /></div>
        <span>{checkDone}/{total} · {p.xp} XP</span>
      </div>
      <div className="row" style={{ gap: 5 }}>
        <button className={`btn btn-sm ${solved ? 'btn-on' : 'btn-ghost'}`} onClick={() => onToggleSolved(p.id)}>{solved ? '✓ Built' : 'Mark built'}</button>
        <button className="btn btn-sm btn-primary" onClick={() => onOpen(p)}>Open</button>
      </div>
    </div>
  </article>
}
