import { useRef, useState } from 'react'
import Icon from './Icon.jsx'

const RANKS = [
  { name: 'Apprentice', minXp: 0, desc: 'Just getting started — open your first build.' },
  { name: 'Builder', minXp: 300, desc: 'Shipping working features with clean patterns.' },
  { name: 'Engineer', minXp: 1000, desc: 'Comfortable across systems, concurrency, and DSA.' },
  { name: 'Systems Architect', minXp: 2500, desc: 'Designing resilient services and AI pipelines.' },
  { name: 'Principal Builder', minXp: 5000, desc: 'Mastered the BuildLab catalog.' }
]

export default function Leaderboard({
  problems, solved, xp = 0, streak = 0, checkDone, verifiedTests = {},
  notes = {}, onExport, onImport, onReset
}) {
  const fileRef = useRef(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')

  const rankIndex = RANKS.reduce((acc, r, i) => (xp >= r.minXp ? i : acc), 0)
  const currentRank = RANKS[rankIndex]
  const nextRank = RANKS[rankIndex + 1]
  const rankPct = nextRank
    ? Math.min(100, Math.round(((xp - currentRank.minXp) / (nextRank.minXp - currentRank.minXp)) * 100))
    : 100

  const solvedProblems = problems.filter(p => solved.includes(p.id))
  const sysCount = solvedProblems.filter(p => p.category === 'System Design').length
  const dsaCount = solvedProblems.filter(p => p.category.startsWith('DSA')).length
  const aiCount = solvedProblems.filter(p => p.category === 'AI Engineering').length
  const totalCheckSteps = problems.reduce((acc, p) => acc + checkDone(p), 0)
  const fullVerifiedCount = problems.filter(p => {
    const arr = verifiedTests[p.id] || []
    return p.tests.length > 0 && arr.filter(Boolean).length === p.tests.length
  }).length
  const noteCount = Object.values(notes).filter(n => typeof n === 'string' && n.trim().length > 10).length

  const badges = [
    { title: 'First Brick', desc: 'Mark your first project as built.', icon: 'check', unlocked: solved.length >= 1, progress: `${Math.min(1, solved.length)}/1` },
    { title: '3-Day Momentum', desc: 'Maintain a 3-day build streak.', icon: 'target', unlocked: streak >= 3, progress: `${Math.min(3, streak)}/3` },
    { title: 'Test Driven', desc: 'Verify all acceptance tests on any project.', icon: 'award', unlocked: fullVerifiedCount >= 1, progress: `${Math.min(1, fullVerifiedCount)}/1` },
    { title: 'System Thinker', desc: 'Complete 3 System Design builds.', icon: 'route', unlocked: sysCount >= 3, progress: `${Math.min(3, sysCount)}/3` },
    { title: 'Pattern Hunter', desc: 'Complete 5 DSA builds.', icon: 'grid', unlocked: dsaCount >= 5, progress: `${Math.min(5, dsaCount)}/5` },
    { title: 'AI Builder', desc: 'Complete 3 AI Engineering builds.', icon: 'trophy', unlocked: aiCount >= 3, progress: `${Math.min(3, aiCount)}/3` },
    { title: 'Checklist Pro', desc: 'Tick 25 build checklist steps.', icon: 'checklist', unlocked: totalCheckSteps >= 25, progress: `${Math.min(25, totalCheckSteps)}/25` },
    { title: 'Architect Notes', desc: 'Write engineering notes on 3 projects.', icon: 'bookmark', unlocked: noteCount >= 3, progress: `${Math.min(3, noteCount)}/3` },
    { title: 'Halfway There', desc: 'Complete 25 projects in the catalog.', icon: 'star', unlocked: solved.length >= 25, progress: `${Math.min(25, solved.length)}/25` }
  ]

  const unlockedCount = badges.filter(b => b.unlocked).length

  const handleFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'))
        const ok = onImport(parsed)
        setStatusMsg(ok ? 'Progress backup imported successfully!' : 'Invalid backup file format.')
      } catch {
        setStatusMsg('Could not parse JSON backup file.')
      }
      e.target.value = ''
    }
    reader.readAsText(file)
  }

  return (
    <div>
      <div className="section-head">
        <div>
          <h1>Ranks, badges & backup</h1>
          <p>100% private in your browser — level up your builder rank, unlock badges, and export your data anytime.</p>
        </div>
        <span className="mono dim">{unlockedCount}/{badges.length} badges unlocked</span>
      </div>

      <div className="rank-hero">
        <div>
          <span className="eyebrow-sm"><Icon name="award" size={14} /> Current rank</span>
          <h2 style={{ fontSize: 28, marginTop: 8 }}>{currentRank.name}</h2>
          <p className="muted" style={{ marginTop: 6 }}>{currentRank.desc}</p>
          <div style={{ marginTop: 16 }}>
            <div className="spread" style={{ fontSize: 12, marginBottom: 7 }}>
              <span className="mono" style={{ color: 'var(--signal)' }}>{xp.toLocaleString()} XP</span>
              <span className="dim mono">{nextRank ? `${nextRank.minXp.toLocaleString()} XP for ${nextRank.name}` : 'Max rank reached'}</span>
            </div>
            <div className="bar"><div style={{ width: `${rankPct}%` }} /></div>
          </div>
        </div>
        <div className="stats-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="stat"><span className="stat-label">Built</span><span className="stat-value">{solved.length}/{problems.length}</span></div>
          <div className="stat"><span className="stat-label">Streak</span><span className="stat-value">{streak}d</span></div>
          <div className="stat"><span className="stat-label">Steps ticked</span><span className="stat-value">{totalCheckSteps}</span></div>
          <div className="stat"><span className="stat-label">Badges</span><span className="stat-value">{unlockedCount}/{badges.length}</span></div>
        </div>
      </div>

      <div className="section">
        <div className="section-head"><div><h2>Milestones & badges</h2><p>Earned automatically as you build projects, verify tests, and write notes.</p></div></div>
        <div className="badges-grid">
          {badges.map(b => (
            <div className={`badge-card ${b.unlocked ? 'unlocked' : ''}`} key={b.title}>
              <span className="badge-icon"><Icon name={b.icon} size={18} filled={b.unlocked} /></span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="spread">
                  <b style={{ fontSize: 14 }}>{b.title}</b>
                  <span className="mono dim" style={{ fontSize: 11 }}>{b.unlocked ? '✓' : b.progress}</span>
                </div>
                <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>{b.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="section">
        <div className="section-head"><div><h2>Backup & restore progress</h2><p>Because BuildLab runs with zero backend, export a JSON backup before clearing browser storage or switching devices.</p></div></div>
        <div className="backup-box">
          <div>
            <h4>Local progress archive</h4>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>Includes built projects, checklists, saved stars, verified tests, streak history, and notes.</p>
            {statusMsg && <p style={{ fontSize: 12.5, color: 'var(--verify)', marginTop: 8 }}>{statusMsg}</p>}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-primary" onClick={onExport}><Icon name="download" size={14} /> Export JSON</button>
            <button className="btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={14} /> Import JSON</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={handleFile} />
            {!confirmReset ? (
              <button className="btn btn-ghost" onClick={() => setConfirmReset(true)}><Icon name="trash" size={14} /> Reset</button>
            ) : (
              <button className="btn btn-danger" onClick={() => { onReset(); setConfirmReset(false); setStatusMsg('All progress has been reset.') }}>
                Confirm reset?
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}