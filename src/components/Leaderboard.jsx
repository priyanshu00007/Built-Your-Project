import { LEADERBOARD } from '../data/problems.js'

export default function Leaderboard({ solvedCount, total, xp = 0, streak = 0 }) {
  const rows = [...LEADERBOARD, { name: 'You', solved: solvedCount, xp, streak, you: true }]
    .sort((a, b) => b.xp - a.xp || b.solved - a.solved)
    .map((r, i) => ({ ...r, rank: i + 1 }))
  const you = rows.find(r => r.you)
  return <div>
    <div className="section-head"><div><h1>Leaderboard</h1><p>Build projects and verify tests to earn XP. Your row updates live as you mark projects built.</p></div></div>
    <div className="stats-row" style={{ marginBottom: 18 }}>
      <div className="stat"><span className="stat-label">Your rank</span><span className="stat-value">#{you.rank}</span><span className="stat-sub">of {rows.length} builders</span></div>
      <div className="stat"><span className="stat-label">Your XP</span><span className="stat-value">{xp.toLocaleString()}</span><span className="stat-sub">From real project rewards</span></div>
      <div className="stat"><span className="stat-label">Projects built</span><span className="stat-value">{solvedCount} <span className="dim" style={{ fontSize: 15, fontWeight: 500 }}>/ {total}</span></span><span className="stat-sub">{Math.round(solvedCount / total * 100)}% complete</span></div>
      <div className="stat"><span className="stat-label">Current streak</span><span className="stat-value">{streak} days</span><span className="stat-sub">Keep it alive today</span></div>
    </div>
    <table className="table">
      <thead><tr><th>Rank</th><th>Builder</th><th>Projects built</th><th>XP</th><th>Completion</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.name} className={r.you ? 'you' : ''}>
        <td className="rank">#{r.rank}</td>
        <td><b>{r.name}</b>{r.you && <span className="tag dsa" style={{ marginLeft: 8 }}>you</span>}</td>
        <td className="mono">{r.solved} / {total}</td>
        <td className="mono">{r.xp.toLocaleString()}</td>
        <td><div className="bar verify" style={{ width: 110 }}><div style={{ width: `${Math.min(100, Math.round(r.solved / total * 100))}%` }} /></div></td>
      </tr>)}</tbody>
    </table>
    <p className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>XP is awarded from each project's real reward value (80–180 XP), not a flat multiplier. Demo leaderboard rows are sample data.</p>
  </div>
}
