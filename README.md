# BuildLab — From Coding to Building (React + Vite)

A working prototype platform with 55+ projects, DSA playgrounds, checklists, hints, and categories.

## Run
```bash
npm install
npm run dev
# open http://localhost:5173
```

## Build
```bash
npm run build
npm run preview
```

## Structure
```
src/
  main.jsx          -> entry
  App.jsx           -> layout + routing (sidebar-only nav)
  index.css         -> dark theme + responsive
  data/problems.js  -> 55 problems, categories, hints, checklists
  components/
    Sidebar.jsx     -> ONLY navigation (desktop sidebar / mobile bottom nav)
    ProblemCard.jsx
    ProblemDetail.jsx -> Description / Instructions / Checklist / Hints / Playground / Tests
    Playground.jsx  -> Rate Limiter, LRU, Comments, URL Shortener, etc.
    Dashboard.jsx
    Leaderboard.jsx
  hooks/useLocalStorage.js
```

## Features
- Sidebar-only navigation (no top navbar). Mobile shows bottom nav only.
- Categories: All, System Design, Implementation, Debugging, AI Engineering, DSA - Arrays & Strings, DSA - Hashing & Maps, DSA - Stack & Queue, DSA - Trees & Graphs, DSA - DP & Greedy, DSA - Heap & Sorting, AI/ML, Backend, Frontend
- Platforms: Web, Backend, Mobile, AI/ML, Data
- DSA Topics filter, Search, Difficulty, Bookmarks
- Per-problem: Instructions, 9-step Checklist with progress, 3 progressive Hints, How-to-use Playground, Tests
- Playgrounds: Rate Limiter (Sliding Window + Token Bucket), Comments & Replies, URL Shortener, Feature Flag, Shopping Cart, Payment Reconciliation, LRU Cache, Valid Parentheses, Sliding Window Max, Autocomplete (Trie), Two Sum, Top K
- Responsive: 3-col desktop, 2-col tablet, 1-col mobile
