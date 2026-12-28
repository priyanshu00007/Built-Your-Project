import Icon from './Icon.jsx'

export default function ProblemCard({ p, onOpen, bookmarked, onBookmark, solved, checkDone = 0 }) {
  const diffClass = p.difficulty === 'Easy' ? 'diff-easy' : p.difficulty === 'Medium' ? 'diff-medium' : 'diff-hard'
  const total = p.checklist?.length || 9
  const pct = Math.round(checkDone / total * 100)
  const stack = p.stack || []

  return (
    <article
      className={`card ${solved ? 'is-built' : ''}`}
      style={{ '--cat-accent': p.accent, '--cat-soft': p.soft }}
      onClick={() => onOpen(p)}
    >
      <div className="card-top">
        <span className="card-icon">{p.icon}</span>
        <div className="row" style={{ gap: 6 }}>
          {p.isFull && <span className="full-badge">FULL PROJECT</span>}
          {solved && <span className="card-built-badge">✓ Built</span>}
          <span className="card-id">#{String(p.id).padStart(2, '0')}</span>
          <button
            className="btn btn-icon btn-ghost"
            title={bookmarked ? 'Remove from saved' : 'Save project'}
            aria-label={bookmarked ? 'Remove from saved' : 'Save project'}
            onClick={(e) => { e.stopPropagation(); onBookmark(p.id) }}
          >
            <Icon name="star" size={15} filled={bookmarked} />
          </button>
        </div>
      </div>

      <div>
        <h3>{p.title}</h3>
        <p className="card-desc" style={{ marginTop: 5 }}>{p.summary || p.description}</p>
      </div>

      <div className="card-tags">
        <span className={`pill ${diffClass}`}>{p.difficulty}</span>
        <span className="tag">{p.time}</span>
        <span className="tag dsa">{p.dsa}</span>
      </div>

      <div className="card-stack">
        {stack.slice(0, 3).map(s => <span className="tag" key={s}>{s}</span>)}
        {stack.length > 3 && <span className="tag">+{stack.length - 3}</span>}
      </div>

      <div className="card-foot">
        <div className="card-progress">
          <div className="bar verify"><div style={{ width: `${pct}%` }} /></div>
          <span>{checkDone}/{total} · {p.xp} XP</span>
        </div>
        <button
          className={`btn btn-sm ${solved ? 'btn-on' : checkDone > 0 ? 'btn-primary' : ''}`}
          onClick={(e) => { e.stopPropagation(); onOpen(p, checkDone > 0 && !solved ? 'Checklist' : 'Overview') }}
        >
          {solved ? 'Review' : checkDone > 0 ? 'Continue' : 'Open'} <Icon name="arrowRight" size={12} />
        </button>
      </div>
    </article>
  )
}