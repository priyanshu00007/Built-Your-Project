import { useState, useMemo } from 'react'
import { PROBLEMS, CATEGORIES, PLATFORMS, DSA_TOPICS } from './data/problems.js'
import Sidebar from './components/Sidebar.jsx'
import ProblemCard from './components/ProblemCard.jsx'
import ProblemDetail from './components/ProblemDetail.jsx'
import Dashboard from './components/Dashboard.jsx'
import Leaderboard from './components/Leaderboard.jsx'
import { useLocalStorage } from './hooks/useLocalStorage.js'

export default function App(){
  const [view,setView]=useState("dashboard")
  const [search,setSearch]=useState("")
  const [cat,setCat]=useState("All")
  const [platform,setPlatform]=useState("All Platforms")
  const [diff,setDiff]=useState("All")
  const [selected,setSelected]=useState(null)
  const [solved,setSolved]=useLocalStorage("bl-solved",[])
  const [bookmarks,setBookmarks]=useLocalStorage("bl-bookmarks",[])
  const [checks,setChecks]=useLocalStorage("bl-checks",{})

  const filtered=useMemo(()=>PROBLEMS.filter(p=>{
    if(view==="bookmarks" && !bookmarks.includes(p.id)) return false
    if(view==="dsa" && !p.category.startsWith("DSA")) return false
    if(view==="ai" && !(p.category==="AI Engineering"||p.category==="AI/ML")) return false
    if(cat!=="All" && p.category!==cat) return false
    if(platform!=="All Platforms" && p.platform!==platform) return false
    if(diff!=="All" && p.difficulty!==diff) return false
    if(search && !(p.title+" "+p.dsa+" "+p.category+" "+p.tags.join(" ")).toLowerCase().includes(search.toLowerCase())) return false
    return true
  }),[view,cat,platform,diff,search,bookmarks])

  const open=(p)=>{ setSelected(p); setView("detail") }
  const toggle=(list,set,id)=> set(list.includes(id)?list.filter(x=>x!==id):[...list,id])
  const checklistFor=(id)=> checks[id]||Array(9).fill(false)
  const toggleCheck=(id,i)=>{ const cur=checklistFor(id); const n=[...cur]; n[i]=!n[i]; setChecks({...checks,[id]:n}) }
  const avgCheck = PROBLEMS.length? Math.round(Object.values(checks).flat().filter(Boolean).length / (PROBLEMS.length*9) *100):0

  const showGrid = ["problems","dsa","ai","bookmarks","checklists","paths","progress"].includes(view)

  return <div className="layout">
    <Sidebar view={view} setView={setView} search={search} setSearch={setSearch} bookmarksCount={bookmarks.length} solvedCount={solved.length}/>
    <main className="main">
      {view==="dashboard" && <><Dashboard problems={PROBLEMS} solved={solved} bookmarks={bookmarks} checkProgress={avgCheck}/><h2 style={{marginTop:24}}>Continue Learning — All Problems ({PROBLEMS.length})</h2><p className="muted">Use filters below, or open any card for Instructions, Checklist, Hints & Playground.</p></>}
      {view==="leaderboard" && <Leaderboard/>}
      {view==="checklists" && <div><h1>My Checklists ✅</h1><p className="muted">Your checklist progress per problem. Open a problem to tick steps.</p>{PROBLEMS.filter(p=>checks[p.id]?.some(Boolean)).map(p=>{const done=checks[p.id].filter(Boolean).length; return <div key={p.id} className="check-row"><b>{p.title}</b><span>{done}/9 done</span><button className="primary" onClick={()=>open(p)}>Open</button></div>})||<p>No checklists started yet.</p>}{Object.keys(checks).length===0 && <p>No checklists started yet — open any problem → Checklist tab.</p>}</div>}
      {view==="paths" && <div><h1>Paths / Roadmaps 🗺️</h1><div className="paths">{[["30-Day DSA","Arrays → Hashing → Stack → Trees → Graphs → DP"],["System Design Path","Rate Limiter → URL Shortener → Consistent Hashing → Ledger"],["AI Engineering Path","Spam Detector → Semantic Search → RAG Chatbot → Prompt Evaluator"]].map(([t,d])=><div key={t} className="path-card"><h3>{t}</h3><p className="muted">{d}</p><button className="primary" onClick={()=>setView("problems")}>Start Path →</button></div>)}</div></div>}
      {view==="progress" && <div><h1>Your Progress 📈</h1><div className="stats-row"><div className="stat">Solved<b>{solved.length}</b></div><div className="stat">Checklist avg<b>{avgCheck}%</b></div><div className="stat">Bookmarks<b>{bookmarks.length}</b></div></div><p className="muted">Solved problems:</p><ul>{solved.map(id=>{const p=PROBLEMS.find(x=>x.id===id); return p?<li key={id}>{p.title}</li>:null})}</ul></div>}
      {view==="detail" && selected && <ProblemDetail p={selected} onBack={()=>setView("problems")} checklist={checklistFor(selected.id)} toggleCheck={(i)=>toggleCheck(selected.id,i)} bookmarks={bookmarks.includes(selected.id)} onBookmark={()=>toggle(bookmarks,setBookmarks,selected.id)} solved={solved.includes(selected.id)} onToggleSolved={()=>toggle(solved,setSolved,selected.id)}/>}
      {(view==="dashboard"||showGrid) && view!=="detail" && <>
        <div className="filters">
          <div className="cat-scroll">{CATEGORIES.map(c=><button key={c} className={cat===c?"cat active":"cat"} onClick={()=>{setCat(c); setView("problems")}}>{c}</button>)}</div>
          <div className="row wrap"><select value={platform} onChange={e=>setPlatform(e.target.value)}>{PLATFORMS.map(p=><option key={p}>{p}</option>)}</select><select value={diff} onChange={e=>setDiff(e.target.value)}><option>All</option><option>Easy</option><option>Medium</option><option>Hard</option></select><span className="muted">{filtered.length} problems</span></div>
          <div className="row wrap"><span className="muted">DSA Topics:</span>{DSA_TOPICS.map(t=><button key={t} className="tag" onClick={()=>setSearch(t==="All DSA"?"":t)}>{t}</button>)}</div>
        </div>
        <div className="grid">{filtered.map(p=><ProblemCard key={p.id} p={p} onOpen={open} bookmarked={bookmarks.includes(p.id)} onBookmark={()=>toggle(bookmarks,setBookmarks,p.id)} solved={solved.includes(p.id)} onToggleSolved={()=>toggle(solved,setSolved,p.id)}/>)}</div>
        {filtered.length===0 && <p className="muted">No problems match. Clear search / filters.</p>}
      </>}
    </main>
  </div>
}
