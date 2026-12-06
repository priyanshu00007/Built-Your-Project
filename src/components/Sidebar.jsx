export default function Sidebar({view,setView,search,setSearch,bookmarksCount,solvedCount}){
  const items=[
    ["dashboard","🏠 Dashboard"],["problems","🧩 All Problems"],["checklists","✅ My Checklists"],["paths","🗺️ Paths / Roadmaps"],["dsa","📚 DSA Lab"],["ai","🤖 AI Lab"],["leaderboard","🏆 Leaderboard"],["bookmarks","🔖 Bookmarks"],["progress","📈 Progress"]
  ]
  return <>
    <aside className="sidebar">
      <div className="logo">⚡ <b>BuildLab</b><span>From Coding to Building</span></div>
      <input className="search" placeholder="Search problems, DSA, tags..." value={search} onChange={e=>setSearch(e.target.value)} />
      <nav>{items.map(([id,label])=>(
        <button key={id} className={view===id||(view==='detail'&&id==='problems')?"nav active":"nav"} onClick={()=>setView(id)}>{label}</button>
      ))}</nav>
      <div className="side-bottom"><div className="pill">🔥 7 day streak • {solvedCount} solved • {bookmarksCount} saved</div><div className="profile">👤 You • Learner</div></div>
    </aside>
    <nav className="bottomnav">
      {[["dashboard","🏠 Home"],["problems","🧩 Problems"],["dsa","📚 DSA"],["checklists","✅ Checklists"],["progress","👤 Profile"]].map(([id,label])=>(
        <button key={id} className={view===id?"bn active":"bn"} onClick={()=>setView(id)}>{label}</button>
      ))}
    </nav>
  </>
}
