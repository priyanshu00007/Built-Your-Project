# BuildLab — From Coding to Building (React + Vite)

An interactive engineering workbench with **55 real-world projects**. Every project includes a tailored stack recommendation, architecture flow, data model, step-by-step build plan, complexity target, edge cases, starter code, progressive hints, acceptance tests, and a working interactive playground.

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

## What is inside
```
src/
  main.jsx                       -> entry
  App.jsx                        -> state, filters, views, XP/checklist persistence
  index.css                      -> design system + responsive workbench layout
  data/
    problems.js                  -> 55 project records merged with detailed guides
    guides/part1.js              -> build guides for projects 1-20
    guides/part2.js              -> build guides for projects 21-40
    guides/part3.js              -> build guides for projects 40-55
  components/
    Sidebar.jsx                  -> grouped navigation, search, progress meter, mobile nav
    Dashboard.jsx                -> blueprint hero, starter snippet, how-it-works, stats
    ProblemCard.jsx              -> project cards with stack chips and checklist progress
    ProblemDetail.jsx            -> two-column workbench with 6 tabs
    Playground.jsx               -> interactive simulation shell + execution trace
    playground/                  -> 53 working engines (system, DSA, AI)
    Leaderboard.jsx              -> live ranking including your XP
  hooks/useLocalStorage.js       -> persistence for built projects, bookmarks, checklists
```

## Features
- **55 projects** across System Design, Implementation, Debugging, AI Engineering, DSA and more — each with project-specific written guides, not shared boilerplate.
- **53 interactive playgrounds** with real algorithms and stateful simulations (rate limiter with sliding window & token bucket, LRU/LFU, consistent hashing ring, Dijkstra, two heaps, RAG retrieval, anomaly detection, and more). Every playground shows an output panel and an execution trace.
- **Build Guide tab**: recommended stack, architecture diagram, data model, numbered steps, complexity, edge cases, study resources and a starter code skeleton.
- **Progress tracking**: per-project checklists derived from the build steps, XP, category coverage, saved bookmarks, paths/roadmaps and a live leaderboard.
- **Filters & search**: category, platform, difficulty, status, sort order, DSA topic and full-text search across titles and stacks.
- **Responsive**: desktop sidebar, mobile drawer + bottom navigation, keyboard focus states and reduced-motion support.
