export default function ProblemCard({p,onOpen,bookmarked,onBookmark,solved,onToggleSolved}){
  const diff = p.difficulty==="Easy"?"diff easy":p.difficulty==="Medium"?"diff med":"diff hard"
  return <article className="card">
    <div className="card-top"><span className="icon">{p.icon}</span><button className="heart" onClick={()=>onBookmark(p.id)}>{bookmarked?"❤️":"🤍"}</button></div>
    <h3>{p.title}</h3><p className="muted">{p.description}</p>
    <div className="tags"><span className={diff}>{p.difficulty}</span><span className="tag">{p.time}</span><span className="tag">{p.category}</span></div>
    <div className="tags"><span className="tag dsa">DSA: {p.dsa}</span><span className="tag">{p.platform}</span></div>
    <div className="card-actions"><button className="primary" onClick={()=>onOpen(p)}>Open →</button><button className="ghost" onClick={()=>onToggleSolved(p.id)}>{solved?"✓ Solved":"Mark Solved"}</button></div>
  </article>
}
