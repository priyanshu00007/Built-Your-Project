export default function Dashboard({problems,solved,bookmarks,checkProgress}){
  return <div><h1>From Coding to Building.</h1><p className="muted">Build real-world skills through projects. Pick a problem → follow checklist → use playground → run tests.</p>
  <div className="hero"><div><h2>Split the Bill (Tutorial) ⭐</h2><p>Build with your AI mentor Leet. Get scored on coding, design, and AI collaboration.</p><button className="primary">Quick Start →</button></div><div className="code">{"// Split the Bill\nfunction splitBill(total, people){\n  return total / people\n}"}</div></div>
  <div className="how"><h3>How to use this platform</h3><div className="how-grid">{[["1. Pick a problem","Choose by Category, DSA topic or Platform."],["2. Read + Checklist","Follow Instructions + 9-step checklist."],["3. Use Hints wisely","Reveal Hint 1 → 2 → 3 only when stuck."],["4. Test in Playground","Run operations, burst, edge cases, then Run Tests."]].map(([t,d])=><div key={t} className="how-card"><b>{t}</b><p className="muted">{d}</p></div>)}</div></div>
  <div className="stats-row"><div className="stat">Solved<br/><b>{solved.length} / {problems.length}</b></div><div className="stat">Bookmarked<br/><b>{bookmarks.length}</b></div><div className="stat">Checklist<br/><b>{checkProgress}% avg</b></div><div className="stat">Streak<br/><b>🔥 7 days</b></div></div>
  </div>
}
