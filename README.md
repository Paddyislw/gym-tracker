# Gym Tracker

A personal 6-day Push/Pull/Legs plan and weight tracker, built as an installable web app (PWA).

- Pick a training day from the sidebar to see that day's exercises, photos, warm-ups and targets.
- Log weight and reps for each set; when every set reaches the top of the rep range, the next session's target goes up automatically.
- Works offline once installed. Logged data stays in the phone's browser storage; use **Backup and restore** in the app to keep a copy.

## Develop

React + Vite, still deployed as static files (no server).

```
npm install
npm run dev          # local dev server
npm test             # progression rules checked against the original app
npm run check-plan   # plan JSON checked field by field against the original PLAN
npm run build        # static build in dist/, including the offline service worker
```

- The workout plan lives in `src/plans/paddy-v1.json`.
- Logged data stays in the browser under the same key as before (`gymtracker.v1`).
- `scripts/fixtures/legacy-index.html` is the original single-file app, kept for the checks above.

## Deploy

Vercel builds it on every push to `main` (`vercel.json` sets the Vite build and `dist` output).

## Install on a phone

- iPhone (Safari): Share → Add to Home Screen
- Android (Chrome): menu → Install app

Exercise photos: [Free Exercise DB](https://github.com/yuhonas/free-exercise-db), public domain.
