import Icon from './Icon.jsx'

export default function Sidebar({ view, setView, search, setSearch, bookmarksCount, solvedCount, total, checkProgress, streak, stopOpen, onToggleStopwatch, onOpenRandom, mobileOpen, setMobileOpen }) {
  const go = (id) => { setView(id); setMobileOpen(false) }
  const groups = [
    ['Workspace', [
      ['dashboard', 'home', 'Dashboard'],
      ['problems', 'grid', 'All Projects'],
      ['today', 'calendar', "Today's Build"],
      ['paths', 'route', 'Learning Paths'],
      ['progress', 'progress', 'Your Progress']
    ]],
    ['Build', [
      ['checklists', 'checklist', 'My Checklists'],
      ['bookmarks', 'bookmark', 'Saved'],
      ['__timer', 'timer', 'Stopwatch']
    ]],
    ['Community', [
      ['leaderboard', 'trophy', 'Leaderboard']
    ]]
  ]

  return <>
    <aside className={`sidebar ${mobileOpen ? 'mobile-drawer open' : ''}`}>
      <div className="brand">
        <span className="brand-mark">B</span>
        <div><span className="brand-name">BuildLab</span><span className="brand-sub">From coding to building</span></div>
      </div>
      <div className="search-wrap">
        <span className="search-icon"><Icon name="search" size={15} /></span>
        <input className="input search" placeholder={`Search ${total} projects, stacks...`} value={search} onChange={e => { setSearch(e.target.value); setView('problems'); setMobileOpen(false) }} />
      </div>
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {groups.map(([label, items]) => <div className="nav-group" key={label}>
          <div className="nav-label">{label}</div>
          {items.map(([id, icon, text]) => {
            const isTimer = id === '__timer'
            const active = isTimer ? stopOpen : (view === id || (view === 'detail' && id === 'problems'))
            const onClick = isTimer ? () => { onToggleStopwatch(); setMobileOpen(false) } : () => go(id)
            return <button key={id} className={`nav ${active ? 'active' : ''}`} onClick={onClick}>
              <span className="nav-icon"><Icon name={icon} size={16} /></span>{text}
              {id === 'bookmarks' && bookmarksCount > 0 && <span className="count">{bookmarksCount}</span>}
              {id === 'progress' && <span className="count">{solvedCount}</span>}
              {id === 'today' && <span className="count">Daily</span>}
              {isTimer && <span className="count">{stopOpen ? 'On' : 'Off'}</span>}
            </button>
          })}
        </div>)}
      </nav>
      <div className="side-foot">
        <div className="side-progress">
          <div className="side-progress-head"><span>Build progress</span><b>{solvedCount}/{total}</b></div>
          <div className="bar"><div style={{ width: `${total ? Math.round(solvedCount / total * 100) : 0}%` }} /></div>
          <div className="side-meta" style={{ marginTop: 9, padding: 0 }}><span>{total ? Math.round(solvedCount / total * 100) : 0}% built</span><span>{checkProgress}% checklist</span></div>
        </div>
        <div className="side-meta"><span>{streak}-day streak</span><span>{bookmarksCount} saved</span></div>
      </div>
    </aside>
    {mobileOpen && <div className="drawer-backdrop" onClick={() => setMobileOpen(false)} />}
    <nav className="bottomnav">
      {[['dashboard', 'home', 'Home'], ['problems', 'grid', 'Projects'], ['today', 'calendar', 'Today'], ['progress', 'progress', 'Progress']].map(([id, icon, label]) => (
        <button key={id} className={`bn ${view === id ? 'active' : ''}`} onClick={() => go(id)}><Icon name={icon} size={18} />{label}</button>
      ))}
      <button className={`bn ${stopOpen ? 'active' : ''}`} onClick={onToggleStopwatch} aria-label="Toggle stopwatch"><Icon name="timer" size={18} />Timer</button>
    </nav>
  </>
}
