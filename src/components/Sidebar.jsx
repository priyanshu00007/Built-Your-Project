import Icon from './Icon.jsx'

export default function Sidebar({
  view, setView, search, setSearch, bookmarksCount, solvedCount,
  total, checkProgress, streak, mobileOpen, setMobileOpen,
  onOpenPalette, theme, onSetTheme
}) {
  const go = (id) => { setView(id); setMobileOpen(false) }
  const pct = total ? Math.round(solvedCount / total * 100) : 0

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
      ['leaderboard', 'award', 'Ranks & Backup']
    ]]
  ]

  return (
    <>
      <aside className={`sidebar ${mobileOpen ? 'mobile-drawer open' : ''}`}>
        <div className="brand" onClick={() => go('dashboard')}>
          <span className="brand-mark">B</span>
          <div>
            <span className="brand-name">BuildLab</span>
            <span className="brand-sub">From coding to building</span>
          </div>
        </div>

        <div className="search-wrap">
          <span className="search-icon"><Icon name="search" size={15} /></span>
          <input
            className="input search"
            placeholder={`Search ${total} projects...`}
            value={search}
            onChange={e => {
              setSearch(e.target.value)
              if (view !== 'problems') setView('problems')
              setMobileOpen(false)
            }}
          />
          <button
            type="button"
            className="search-kbd"
            style={{ pointerEvents: 'auto', cursor: 'pointer' }}
            title="Open Command Palette (Ctrl/Cmd + K)"
            onClick={() => { setMobileOpen(false); onOpenPalette() }}
          >
            ⌘K
          </button>
        </div>

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {groups.map(([label, items]) => (
            <div className="nav-group" key={label}>
              <div className="nav-label">{label}</div>
              {items.map(([id, icon, text]) => {
                const active = view === id || (view === 'detail' && id === 'problems')
                return (
                  <button key={id} className={`nav ${active ? 'active' : ''}`} onClick={() => go(id)}>
                    <span className="nav-icon"><Icon name={icon} size={16} /></span>
                    {text}
                    {id === 'bookmarks' && bookmarksCount > 0 && <span className="count">{bookmarksCount}</span>}
                    {id === 'progress' && solvedCount > 0 && <span className="count">{solvedCount}</span>}
                    {id === 'today' && <span className="count">Daily</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>

        <div className="side-foot">
          <div className="side-progress">
            <div className="side-progress-head"><span>Build progress</span><b>{solvedCount}/{total}</b></div>
            <div className="bar"><div style={{ width: `${pct}%` }} /></div>
            <div className="side-meta" style={{ marginTop: 9, padding: 0 }}>
              <span>{pct}% built</span>
              <span>{checkProgress}% checklist</span>
            </div>
          </div>

          <div className="theme-switch" role="group" aria-label="Color theme">
            {[
              ['slate', 'Slate'],
              ['midnight', 'OLED'],
              ['light', 'Light']
            ].map(([id, label]) => (
              <button key={id} className={theme === id ? 'active' : ''} onClick={() => onSetTheme(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className="side-meta">
            <span>{streak}-day streak</span>
            <span>{bookmarksCount} saved</span>
          </div>
        </div>
      </aside>

      {mobileOpen && <div className="drawer-backdrop" onClick={() => setMobileOpen(false)} />}

      <nav className="bottomnav">
        {[
          ['dashboard', 'home', 'Home'],
          ['problems', 'grid', 'Projects'],
          ['today', 'calendar', 'Today'],
          ['progress', 'progress', 'Progress'],
          ['leaderboard', 'award', 'Ranks']
        ].map(([id, icon, label]) => (
          <button key={id} className={`bn ${view === id ? 'active' : ''}`} onClick={() => go(id)}>
            <Icon name={icon} size={18} />
            {label}
          </button>
        ))}
      </nav>
    </>
  )
}