import { useRef, useState } from 'react'
import Icon from './Icon.jsx'

const RANKS = [
  { name: 'Apprentice', minXp: 0, desc: 'Just getting started — open your first build.' },
  { name: 'Builder', minXp: 300, desc: 'Shipping working features with clean patterns.' },
  { name: 'Engineer', minXp: 1000, desc: 'Comfortable across systems, concurrency, and DSA.' },
  { name: 'Systems Architect', minXp: 2500, desc: 'Designing resilient services, mobile & cloud pipelines.' },
  { name: 'Principal Builder', minXp: 5000, desc: 'Mastered the BuildLab engineering catalog.' }
]

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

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

  const downloadBuilderCard = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 960
    canvas.height = 480
    const ctx = canvas.getContext('2d')

    ctx.fillStyle = '#0f151f'
    ctx.fillRect(0, 0, 960, 480)

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(127, 179, 255, 0.06)'
    ctx.lineWidth = 1
    for (let x = 0; x < 960; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 480); ctx.stroke() }
    for (let y = 0; y < 480; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(960, y); ctx.stroke() }

    // Outer card
    drawRoundRect(ctx, 36, 36, 888, 408, 22)
    ctx.fillStyle = '#161f2b'
    ctx.fill()
    ctx.strokeStyle = '#2b3a4c'
    ctx.lineWidth = 2
    ctx.stroke()

    // Brand badge
    drawRoundRect(ctx, 72, 72, 46, 46, 12)
    ctx.fillStyle = '#f5b74f'
    ctx.fill()
    ctx.fillStyle = '#0f151f'
    ctx.font = 'bold 24px system-ui, sans-serif'
    ctx.fillText('B', 87, 103)

    ctx.fillStyle = '#eef2f6'
    ctx.font = 'bold 22px system-ui, sans-serif'
    ctx.fillText('BuildLab', 132, 95)
    ctx.fillStyle = '#96a7ba'
    ctx.font = '14px system-ui, sans-serif'
    ctx.fillText('Engineering Workbench · Verified Local Progress', 132, 116)

    // Rank title
    ctx.fillStyle = '#f5b74f'
    ctx.font = 'bold 13px monospace'
    ctx.fillText('BUILDER RANK', 72, 172)
    ctx.fillStyle = '#eef2f6'
    ctx.font = 'bold 42px system-ui, sans-serif'
    ctx.fillText(currentRank.name, 72, 220)
    ctx.fillStyle = '#96a7ba'
    ctx.font = '16px system-ui, sans-serif'
    ctx.fillText(currentRank.desc, 72, 250)

    // 4 stat boxes
    const stats = [
      ['PROJECTS BUILT', `${solved.length} / ${problems.length}`],
      ['TOTAL XP', xp.toLocaleString()],
      ['STREAK', `${streak} days`],
      ['BADGES', `${unlockedCount} / ${badges.length}`]
    ]
    stats.forEach(([label, val], i) => {
      const bx = 72 + i * 206
      drawRoundRect(ctx, bx, 290, 190, 98, 14)
      ctx.fillStyle = '#1d2836'
      ctx.fill()
      ctx.strokeStyle = '#2b3a4c'
      ctx.lineWidth = 1.5
      ctx.stroke()

      ctx.fillStyle = '#6f8298'
      ctx.font = 'bold 11px monospace'
      ctx.fillText(label, bx + 18, 320)
      ctx.fillStyle = i === 0 ? '#5fd0a4' : '#eef2f6'
      ctx.font = 'bold 28px system-ui, sans-serif'
      ctx.fillText(val, bx + 18, 360)
    })

    // Footer date
    ctx.fillStyle = '#6f8298'
    ctx.font = '12px monospace'
    ctx.fillText(`Generated ${new Date().toISOString().slice(0, 10)} · Zero-Backend Snapshot`, 72, 420)

    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = `buildlab-card-${new Date().toISOString().slice(0, 10)}.png`
    a.click()
  }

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
          <p>100% private in your browser — level up your rank, download a shareable card, and back up your data.</p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={downloadBuilderCard}>
          <Icon name="download" size={14} /> Download Builder Card (PNG)
        </button>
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
        <div className="section-head"><div><h2>Backup & restore progress</h2><p>Export a JSON backup before clearing browser storage or switching devices.</p></div></div>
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