import { useState } from 'react'
import Playground from './Playground.jsx'
export default function ProblemDetail({p,onBack,checklist, toggleCheck, bookmarks, onBookmark, solved, onToggleSolved}){
  const [tab,setTab]=useState("description")
  const [revealed,setRevealed]=useState(0)
  const done=checklist.filter(Boolean).length
  return <div className="detail">
    <button className="ghost" onClick={onBack}>← Back to Problems</button>
    <div className="detail-head"><span className="bigicon">{p.icon}</span><div><h1>{p.title}</h1><p className="muted">{p.category} • {p.difficulty} • {p.time} • DSA: {p.dsa} • {p.platform}</p></div><div className="row"><button className="primary" onClick={()=>onToggleSolved(p.id)}>{solved?"✓ Solved":"Mark Solved"}</button><button onClick={()=>onBookmark(p.id)}>{bookmarks?"❤️ Saved":"🤍 Save"}</button></div></div>
    <div className="tabs">{["description","instructions","checklist","hints","playground","tests"].map(t=><button key={t} className={tab===t?"tab active":"tab"} onClick={()=>setTab(t)}>{t[0].toUpperCase()+t.slice(1)}</button>)}</div>
    {tab==="description"&&<div className="panel"><h3>Background</h3><p>{p.background}</p><h3>Task</h3><p>{p.task}</p><h3>What This Problem Tests</h3><ul>{p.tests.map((t,i)=><li key={i}>{t}</li>)}</ul><div className="callout"><b>DSA Pattern:</b> {p.dsa} — ask: what operation must be fast? That decides the structure.</div></div>}
    {tab==="instructions"&&<div className="panel"><h3>Instructions — What to do</h3><ol><li>Read Background + Task (5 min) — restate the problem in your words.</li><li>Identify DSA pattern: {p.dsa} (5 min).</li><li>Design data structures + APIs on paper (10 min).</li><li>Implement core operations in Playground (15 min).</li><li>Handle edge cases: empty, duplicate, invalid, large input.</li><li>Run Tests tab + tick Checklist.</li></ol><p><b>Time-box:</b> {p.time}. If stuck &gt;10 min, reveal Hint 1.</p></div>}
    {tab==="checklist"&&<div className="panel"><h3>Checklist — {done}/{p.checklist.length} done</h3><div className="bar"><div style={{width:done/p.checklist.length*100+"%"}}/></div>{p.checklist.map((c,i)=><label key={i} className="check"><input type="checkbox" checked={!!checklist[i]} onChange={()=>toggleCheck(i)}/> {c}</label>)}<p className="muted">Tip: Tick as you go. Progress shows on Dashboard.</p></div>}
    {tab==="hints"&&<div className="panel"><h3>Hints — reveal one by one</h3><p>Progress: {revealed}/3 revealed</p>{p.hints.map((h,i)=><div key={i} className="hint"><b>Hint {i+1}</b>{i<revealed?<p>{h}</p>:<button className="primary" onClick={()=>setRevealed(i+1)}>Reveal Hint {i+1}</button>}</div>)}<div className="callout"><b>How to use Playground:</b> Start with smallest input, then edge case, then burst / large input. Watch output + log.</div></div>}
    {tab==="playground"&&<div className="panel"><Playground p={p}/></div>}
    {tab==="tests"&&<div className="panel"><h3>Tests</h3>{p.tests.map((t,i)=><div key={i} className="test">✅ {t} — <span className="muted">Run in Playground to verify</span></div>)}<button className="primary" onClick={()=>alert("Tests: Check each item in Playground, then tick Checklist.")}>Run Tests (simulate)</button></div>}
  </div>
}
