import { LEADERBOARD } from '../data/problems.js'
export default function Leaderboard(){ return <div><h1>Leaderboard 🏆</h1><table className="table"><thead><tr><th>Rank</th><th>Name</th><th>Solved</th><th>XP</th></tr></thead><tbody>{LEADERBOARD.map(u=><tr key={u.rank}><td>#{u.rank}</td><td>{u.name}</td><td>{u.solved}</td><td>{u.xp}</td></tr>)}</tbody></table></div> }
