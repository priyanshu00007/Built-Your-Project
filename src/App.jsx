import { useState, useMemo } from 'react'
import { PROBLEMS, CATEGORIES, PLATFORMS, DSA_TOPICS } from './data/problems.js'
import Sidebar from './components/Sidebar.jsx'
import ProblemCard from './components/ProblemCard.jsx'
import ProblemDetail from './components/ProblemDetail.jsx'
import Dashboard from './components/Dashboard.jsx'
import TodayBuild from './components/TodayBuild.jsx'
import Leaderboard from './components/Leaderboard.jsx'
import Stopwatch from './components/Stopwatch.jsx'
import Icon from './components/Icon.jsx'
import { useLocalStorage } from './hooks/useLocalStorage.js'
import { dateKey, computeStreak } from './data/daily.js'

const PATHS = [
  { title: 'System Design Foundations', desc: 'Start with traffic control, move to distribution and money movement.', ids: [1, 3, 6, 34, 36, 14] },
  { title: 'Backend Reliability', desc: 'Fix races, make retries safe, and keep stock and ledgers consistent.', ids: [4, 11, 15, 13, 33, 37] },
  { title: 'Job-Ready Backend', desc: 'Auth, permissions, real-time gateways, tracing, CI/CD and scalable APIs.', ids: [82, 83, 84, 85, 86, 87] },
  { title: 'DSA to Production', desc: 'Turn classic patterns into caches, search, routing and streaming systems.', ids: [22, 24, 28, 35, 41, 49] },
  { title: 'AI Engineering', desc: 'From scoring signals to embeddings, retrieval and evaluation harnesses.', ids: [9, 12, 51, 52, 53, 54] },
  { title: 'Production AI & Agents', desc: 'Search relevance, RAG, prompt evals and guarded tool-calling agents.', ids: [89, 90, 53, 54, 52, 12] },
  { title: 'DSA Pattern Sprint', desc: 'One small, memorable project per pattern — stacks, heaps, trees, DP and two pointers.', ids: [59, 60, 61, 63, 64, 66, 69, 70, 73, 77, 79, 81] }
]

const DIFF_ORDER = { Easy: 0, Medium: 1, Hard: 2 }

export default function App() {
  const [view, setView] = useState('dashboard')
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('All')
  const [platform, setPlatform] = useState('All Platforms')
  const [diff, setDiff] = useState('All')
  const [status, setStatus] = useState('All')
  const [sort, setSort] = useState('order')
  const [topic, setTopic] = useState('All DSA')
  const [selected, setSelected] = useState(null)
  const [selectedTab, setSelectedTab] = useState('Overview')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [stopOpen, setStopOpen] = useState(false)
  const [solved, setSolved] = useLocalStorage('bl-solved', [])
  const [bookmarks, setBookmarks] = useLocalStorage('bl-bookmarks', [])
  const [checks, setChecks] = useLocalStorage('bl-checks', {})
  const [activity, setActivity] = useLocalStorage('bl-activity', [])

  const touch = () => {
    const key = dateKey()
    setActivity(prev => (prev.includes(key) ? prev : [...prev, key]))
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = PROBLEMS.filter(p => {
      if (view === 'bookmarks' && !bookmarks.includes(p.id)) return false
      if (cat !== 'All' && p.category !== cat) return false
      if (platform !== 'All Platforms' && p.platform !== platform) return false
      if (diff !== 'All' && p.difficulty !== diff) return false
      if (topic !== 'All DSA' && !(p.topics || []).includes(topic)) return false
      if (status === 'Built' && !solved.includes(p.id)) return false
      if (status === 'Not built' && solved.includes(p.id)) return false
      if (status === 'Saved' && !bookmarks.includes(p.id)) return false
      if (q) {
        const hay = [p.title, p.summary, p.description, p.category, p.dsa, p.platform, ...(p.topics || []), ...(p.stack || []), ...p.tags].join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    if (sort === 'difficulty') list.sort((a, b) => DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty] || a.id - b.id)
    if (sort === 'xp') list.sort((a, b) => b.xp - a.xp)
    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title))
    return list
  }, [view, cat, platform, diff, status, sort, topic, search, bookmarks, solved])

  const open = (p, tab = 'Overview') => {
    if (!p) return
    setSelected(p); setSelectedTab(tab); setView('detail'); window.scrollTo({ top: 0 })
  }
  const go = (v) => { setView(v); setSelected(null); window.scrollTo({ top: 0 }) }
  const toggle = (list, set, id) => set(list.includes(id) ? list.filter(x => x !== id) : [...list, id])
  const toggleSolved = (id) => {
    const was = solved.includes(id)
    setSolved(was ? solved.filter(x => x !== id) : [...solved, id])
    if (!was) touch()
  }
  const checklistFor = (p) => {
    const n = p.checklist.length
    const cur = checks[p.id] || []
    return Array.from({ length: n }, (_, i) => !!cur[i])
  }
  const toggleCheck = (p, i) => {
    const cur = checklistFor(p); const next = [...cur]; next[i] = !next[i]
    setChecks({ ...checks, [p.id]: next })
    if (next[i]) touch()
  }
  const checkDone = (p) => checklistFor(p).filter(Boolean).length
  const totalChecks = PROBLEMS.reduce((a, p) => a + p.checklist.length, 0)
  const doneChecks = PROBLEMS.reduce((a, p) => a + checkDone(p), 0)
  const avgCheck = totalChecks ? Math.round(doneChecks / totalChecks * 100) : 0
  const totalXp = solved.reduce((a, id) => a + (PROBLEMS.find(p => p.id === id)?.xp || 0), 0)
  const streak = computeStreak(activity)
  const showGrid = ['dashboard', 'problems', 'bookmarks'].includes(view)

  const resetFilters = () => { setCat('All'); setPlatform('All Platforms'); setDiff('All'); setStatus('All'); setTopic('All DSA'); setSearch('') }
  const exploreTopic = (t) => {
    setCat('All'); setPlatform('All Platforms'); setDiff('All'); setStatus('All'); setSearch(''); setTopic(t)
    setView('problems'); setSelected(null); window.scrollTo({ top: 0 })
  }
  const openRandom = () => {
    const pool = PROBLEMS.filter(p => p.id !== selected?.id)
    const p = pool[Math.floor(Math.random() * pool.length)] || PROBLEMS[0]
    open(p, 'Build Guide')
  }
  const filtersActive = cat !== 'All' || platform !== 'All Platforms' || diff !== 'All' || status !== 'All' || topic !== 'All DSA' || search

  return <div className="layout">
    <Sidebar view={view} setView={go} search={search} setSearch={setSearch} bookmarksCount={bookmarks.length} solvedCount={solved.length} total={PROBLEMS.length} checkProgress={avgCheck} streak={streak} stopOpen={stopOpen} onToggleStopwatch={() => setStopOpen(o => !o)} onOpenRandom={openRandom} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />
    <main className="main">
      {view !== 'detail' && <div className="mobile-top">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">B</span><div><span className="brand-name">BuildLab</span><span className="brand-sub">{PROBLEMS.length} engineering projects</span></div></div>
        <div className="row" style={{ gap: 6 }}>
          <button className="btn mobile-menu" onClick={() => setStopOpen(o => !o)} aria-label="Toggle stopwatch"><Icon name="timer" size={18} /></button>
          <button className="btn mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Icon name="menu" size={18} /></button>
        </div>
      </div>}

      {view === 'dashboard' && <Dashboard
        problems={PROBLEMS} solved={solved} bookmarks={bookmarks} activity={activity} streak={streak}
        checkProgress={avgCheck} xp={totalXp} checkDone={checkDone} paths={PATHS}
        onOpen={open} onOpenProjects={() => go('problems')} onExploreTopic={exploreTopic}
        onOpenPath={() => go('paths')} onOpenToday={() => go('today')} onOpenRandom={openRandom}
        onToggleStopwatch={() => setStopOpen(o => !o)} stopOpen={stopOpen}
      />}

      {view === 'today' && <TodayBuild
        problems={PROBLEMS} solved={solved} bookmarks={bookmarks} activity={activity} checkDone={checkDone}
        onOpen={open} onToggleBookmark={(id) => toggle(bookmarks, setBookmarks, id)}
        onToggleStopwatch={() => setStopOpen(o => !o)} stopOpen={stopOpen}
      />}

      {view === 'leaderboard' && <Leaderboard solvedCount={solved.length} total={PROBLEMS.length} xp={totalXp} streak={streak} />}

      {view === 'checklists' && <div>
        <div className="section-head"><div><h1>My checklists</h1><p>Every build plan is saved automatically as you tick steps inside a project.</p></div><b className="mono" style={{ color: 'var(--signal)' }}>{doneChecks}/{totalChecks} steps · {avgCheck}%</b></div>
        <div className="bar verify" style={{ marginBottom: 18 }}><div style={{ width: `${avgCheck}%` }} /></div>
        {PROBLEMS.filter(p => checkDone(p) > 0).map(p => {
          const done = checkDone(p), n = p.checklist.length
          return <div className="check-row" key={p.id}>
            <div><b>{p.title}</b><div className="muted" style={{ fontSize: 12 }}>{p.category} · {done}/{n} steps</div></div>
            <div className="row"><div className="bar verify" style={{ width: 90 }}><div style={{ width: `${done / n * 100}%` }} /></div><button className="btn btn-sm btn-primary" onClick={() => open(p, 'Checklist')}>Continue</button></div>
          </div>
        })}
        {doneChecks === 0 && <div className="empty-state"><h3>No checklists started yet</h3><p>Open any project and tick your first build step to track progress here.</p><button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => go('problems')}>Explore projects</button></div>}
      </div>}

      {view === 'paths' && <div>
        <div className="section-head"><div><h1>Learning paths</h1><p>Curated sequences of projects. Click any chip to jump straight into its build guide and playground.</p></div></div>
        <div className="paths">{PATHS.map(path => {
          const items = path.ids.map(id => PROBLEMS.find(x => x.id === id)).filter(Boolean)
          const built = items.filter(p => solved.includes(p.id)).length
          return <div className="path-card" key={path.title}>
            <div className="spread"><h3>{path.title}</h3><span className="mono dim">{built}/{items.length}</span></div>
            <p className="muted">{path.desc}</p>
            <div className="bar verify"><div style={{ width: `${items.length ? built / items.length * 100 : 0}%` }} /></div>
            <div className="path-steps">{items.map(p => <button key={p.id} className="path-chip" onClick={() => open(p, 'Build Guide')}>{solved.includes(p.id) ? '✓ ' : ''}{p.title}</button>)}</div>
            <button className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => open(items.find(p => !solved.includes(p.id)) || items[0], 'Build Guide')}>Start next project</button>
          </div>
        })}</div>
      </div>}

      {view === 'progress' && <div>
        <div className="section-head"><div><h1>Your progress</h1><p>Solved projects, XP earned and coverage across categories.</p></div></div>
        <div className="stats-row">
          <div className="stat"><span className="stat-label">Projects built</span><span className="stat-value">{solved.length} / {PROBLEMS.length}</span><span className="stat-sub">{Math.round(solved.length / PROBLEMS.length * 100)}% of catalog</span></div>
          <div className="stat"><span className="stat-label">Total XP</span><span className="stat-value">{totalXp.toLocaleString()}</span><span className="stat-sub">From completed builds</span></div>
          <div className="stat"><span className="stat-label">Checklist steps</span><span className="stat-value">{avgCheck}%</span><span className="stat-sub">{doneChecks} of {totalChecks} ticked</span></div>
          <div className="stat"><span className="stat-label">Current streak</span><span className="stat-value">{streak} days</span><span className="stat-sub">{bookmarks.length} projects saved</span></div>
        </div>
        <div className="panel section">
          <h3>Category coverage</h3>
          <div className="cat-breakdown">{CATEGORIES.filter(c => c !== 'All').map(c => {
            const items = PROBLEMS.filter(p => p.category === c)
            const n = items.filter(p => solved.includes(p.id)).length
            return <div className="cat-bar-row" key={c}>
              <div className="spread"><span>{c}</span><span className="mono dim">{n}/{items.length}</span></div>
              <div className="bar verify"><div style={{ width: `${items.length ? n / items.length * 100 : 0}%` }} /></div>
            </div>
          })}</div>
        </div>
        <div className="panel section">
          <h3>DSA topic coverage</h3>
          <p className="muted" style={{ fontSize: 12.5, marginTop: 4, marginBottom: 14 }}>Numbers show built projects out of projects tagged with that topic.</p>
          <div className="cat-breakdown">{DSA_TOPICS.filter(t => t !== 'All DSA').map(t => {
            const items = PROBLEMS.filter(p => (p.topics || []).includes(t))
            const n = items.filter(p => solved.includes(p.id)).length
            return <div className="cat-bar-row" key={t}>
              <div className="spread"><span>{t}</span><span className="mono dim">{n}/{items.length}</span></div>
              <div className="bar verify"><div style={{ width: `${items.length ? n / items.length * 100 : 0}%` }} /></div>
            </div>
          })}</div>
        </div>
        <div className="panel section">
          <h3>Projects you built</h3>
          {solved.length ? <div className="path-steps" style={{ marginTop: 12 }}>{solved.map(id => {
            const p = PROBLEMS.find(x => x.id === id)
            return p ? <button key={id} className="path-chip" onClick={() => open(p, 'Build Guide')}>✓ {p.title} · {p.xp} XP</button> : null
          })}</div> : <p className="muted" style={{ marginTop: 8 }}>Nothing built yet. Open a project, follow its guide and mark it as built.</p>}
        </div>
      </div>}

      {view === 'detail' && selected && <ProblemDetail
        key={`${selected.id}:${selectedTab}`}
        p={selected}
        initialTab={selectedTab}
        onBack={() => go('problems')}
        checklist={checklistFor(selected)}
        toggleCheck={(i) => toggleCheck(selected, i)}
        bookmarks={bookmarks.includes(selected.id)}
        onBookmark={() => toggle(bookmarks, setBookmarks, selected.id)}
        solved={solved.includes(selected.id)}
        onToggleSolved={() => toggleSolved(selected.id)}
      />}

      {showGrid && <>
        <div className="section-head" style={{ marginTop: view === 'dashboard' ? 34 : 0 }}>
          <div>
            <h1>{view === 'bookmarks' ? 'Saved projects' : view === 'dashboard' ? 'Explore all projects' : 'All projects'}</h1>
            <p>{view === 'bookmarks' ? 'Projects you saved for later. Filters apply on top of your saved list.' : `Filter ${PROBLEMS.length} projects by track, platform, DSA topic or difficulty. Open any project for its build guide and playground.`}</p>
          </div>
          {filtersActive && view !== 'bookmarks' && <button className="btn btn-sm" onClick={resetFilters}>Clear filters</button>}
        </div>

        {view !== 'bookmarks' && <div className="filters">
          <div className="cat-scroll">{CATEGORIES.map(c => <button key={c} className={`cat ${cat === c ? 'active' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
          <div className="filter-bottom">
            <select aria-label="Platform" value={platform} onChange={e => setPlatform(e.target.value)}>{PLATFORMS.map(p => <option key={p}>{p}</option>)}</select>
            <select aria-label="Difficulty" value={diff} onChange={e => setDiff(e.target.value)}>{['All', 'Easy', 'Medium', 'Hard'].map(d => <option key={d}>{d}</option>)}</select>
            <select aria-label="Status" value={status} onChange={e => setStatus(e.target.value)}>{['All', 'Not built', 'Built', 'Saved'].map(s => <option key={s}>{s}</option>)}</select>
            <select aria-label="Sort" value={sort} onChange={e => setSort(e.target.value)}><option value="order">Sort: default</option><option value="difficulty">Sort: difficulty</option><option value="xp">Sort: XP</option><option value="title">Sort: name</option></select>
            <span className="filter-count">{filtered.length} of {PROBLEMS.length} projects</span>
          </div>
          <div className="topic-row"><span>DSA topics:</span>{DSA_TOPICS.map(t => <button key={t} className={`tag ${topic === t ? 'active' : ''}`} onClick={() => setTopic(t === 'All DSA' ? 'All DSA' : topic === t ? 'All DSA' : t)}>{t}</button>)}<span style={{ marginLeft: 'auto' }} className="dim">{topic === 'All DSA' ? '' : `Tagged ${topic}`}</span></div>
        </div>}

        {filtered.length ? <div className="grid">{filtered.map(p => <ProblemCard key={p.id} p={p} onOpen={open} bookmarked={bookmarks.includes(p.id)} onBookmark={() => toggle(bookmarks, setBookmarks, p.id)} solved={solved.includes(p.id)} onToggleSolved={() => toggleSolved(p.id)} checkDone={checkDone(p)} />)}</div>
          : <div className="empty-state"><h3>No projects match these filters</h3><p>Try clearing a filter or searching for a different stack or pattern.</p><button className="btn btn-primary" style={{ marginTop: 14 }} onClick={() => { resetFilters(); if (view === 'bookmarks') go('problems') }}>{view === 'bookmarks' ? 'Browse all projects' : 'Reset all filters'}</button></div>}
      </>}
    </main>
    <Stopwatch open={stopOpen} onOpenChange={setStopOpen} />
  </div>
}
