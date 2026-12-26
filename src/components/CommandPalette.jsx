import { useEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon.jsx'

export default function CommandPalette({
  open, onClose, problems, solved, onOpenProject, onNavigate,
  onOpenRandom, onToggleStopwatch, onExport, theme, onSetTheme
}) {
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setCursor(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const actions = useMemo(() => [
    { id: 'act-today', group: 'Quick Actions', title: "Open Today's Build", sub: 'Daily challenge', run: () => onNavigate('today') },
    { id: 'act-random', group: 'Quick Actions', title: 'Surprise Me (Random Project)', sub: 'Jump to build guide', run: onOpenRandom },
    { id: 'act-timer', group: 'Quick Actions', title: 'Toggle Stopwatch', sub: 'Time-box your build', run: onToggleStopwatch },
    { id: 'act-paths', group: 'Quick Actions', title: 'Browse Learning Paths', sub: 'Curated sequences', run: () => onNavigate('paths') },
    { id: 'act-export', group: 'Quick Actions', title: 'Export Progress Backup (.json)', sub: 'Save local data', run: onExport },
    {
      id: 'act-theme',
      group: 'Quick Actions',
      title: `Switch Theme (Current: ${theme})`,
      sub: 'Cycle Slate / Midnight / Light',
      run: () => onSetTheme(theme === 'slate' ? 'midnight' : theme === 'midnight' ? 'light' : 'slate')
    }
  ], [theme, onNavigate, onOpenRandom, onToggleStopwatch, onExport, onSetTheme])

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matchingActions = q
      ? actions.filter(a => `${a.title} ${a.sub}`.toLowerCase().includes(q))
      : actions.slice(0, 4)

    const matchingProjects = problems
      .filter(p => {
        if (!q) return true
        const hay = `${p.id} ${p.title} ${p.category} ${p.platform} ${p.dsa} ${(p.stack || []).join(' ')}`.toLowerCase()
        return hay.includes(q)
      })
      .slice(0, q ? 12 : 6)
      .map(p => ({
        id: `p-${p.id}`,
        group: q ? 'Matching Projects' : 'Suggested Projects',
        title: `#${String(p.id).padStart(2, '0')} ${p.title}`,
        sub: `${p.category} · ${p.platform} · ${p.difficulty}`,
        built: solved.includes(p.id),
        run: () => onOpenProject(p, 'Overview')
      }))

    return [...matchingActions, ...matchingProjects]
  }, [query, actions, problems, solved, onOpenProject])

  useEffect(() => {
    if (cursor >= items.length) setCursor(Math.max(0, items.length - 1))
  }, [items.length, cursor])

  if (!open) return null

  const runSelected = (item) => {
    if (!item) return
    onClose()
    item.run()
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursor(c => (items.length ? (c + 1) % items.length : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursor(c => (items.length ? (c - 1 + items.length) % items.length : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      runSelected(items[cursor])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  let lastGroup = ''

  return (
    <div className="cmdk-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="cmdk-modal" onClick={e => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="cmdk-head">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            className="cmdk-input"
            placeholder="Search projects, stacks (Redis, Mobile, DevOps), or actions..."
            value={query}
            onChange={e => { setQuery(e.target.value); setCursor(0) }}
          />
          <button className="btn btn-sm btn-ghost" style={{ padding: '3px 7px', fontSize: 11 }} onClick={onClose}>ESC</button>
        </div>

        <div className="cmdk-list">
          {items.length ? items.map((item, idx) => {
            const showGroup = item.group !== lastGroup
            lastGroup = item.group
            return (
              <div key={item.id}>
                {showGroup && <div className="cmdk-group">{item.group}</div>}
                <button
                  className={`cmdk-item ${idx === cursor ? 'active' : ''}`}
                  onMouseEnter={() => setCursor(idx)}
                  onClick={() => runSelected(item)}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.title}</div>
                    <div className="muted" style={{ fontSize: 11.5 }}>{item.sub}</div>
                  </div>
                  {item.built ? <span className="card-built-badge">✓ Built</span> : <Icon name="arrowRight" size={13} />}
                </button>
              </div>
            )
          }) : (
            <div style={{ padding: 28, textAlign: 'center' }} className="muted">
              No projects or commands match "{query}".
            </div>
          )}
        </div>

        <div className="cmdk-foot">
          <span>↑↓ navigate · ↵ open · esc close</span>
          <span className="mono">{problems.length} projects indexed</span>
        </div>
      </div>
    </div>
  )
}