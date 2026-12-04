# JIIM

A personal workout log that tells you, set by set, whether you beat last session.

- Offline-first installable web app (PWA): Android phone for logging, PC browser for analytics
- Workouts, custom exercises and an 800-exercise library (free-exercise-db, public domain)
- Effort on every set (2 / 1 / 0 / Failure), kg or lb on any set, warm-up / drop sets, supersets, rest timer
- Rule-based progressive overload: session-over-session comparison per exercise, stall flags, PRs, estimated 1-rep max
- Calisthenics tab with max reps, added weight and hold PRs, plus goals
- Body metrics with a trend line, and gym body-scan printouts read by AI
- Spreadsheet import (CSV / Excel), JSON backup, CSV export
- Google sign-in and sync through Supabase; AI reviews through Gemini (key kept server-side)

- Multiple accounts: anyone can sign in with Google and gets a private log of their own
- Installs to the home screen, updates itself, and is ready to wrap for the Play Store

Setup: see [SETUP.md](SETUP.md). Play Store: see [PLAY_STORE.md](PLAY_STORE.md).

## Design

Dark-first, built around one accent. Depth comes from tonal elevation (page →
group → control → raised), because shadows do not read on a dark canvas. Ember
marks anything interactive or achieved; green and red are reserved for "better
than last session" and "worse", so colour never decorates. Archivo throughout,
using its width axis deliberately: condensed for scoreboard numbers, normal for
reading, wide only in the wordmark. Icons are drawn for this app on one 24px
grid, with solid weights for the active tab.

## Development

```
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

Copy `.env.example` to `.env.local` and fill in the Supabase values to test sync locally. The AI endpoint (`api/ai.ts`) runs on Vercel.

## How progress is judged

For each exercise, working sets are paired with the same set number in the previous session of that exercise. A set beats its pair if the weight is higher with the same or more reps, or the weight is equal with more reps (bodyweight moves: added weight, then reps; holds: seconds). If weight went up and reps went down, estimated strength (Epley) breaks the tie. Exercise status: Progressed (at least one set beat its pair, none fell behind), Mixed, Held, Dropped. Doing fewer working sets than last time counts as falling behind. An exercise is flagged as stalled after 3 compared sessions without Progressed.
