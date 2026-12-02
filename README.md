# F1 Racing — Telegram Mini App (v2, Three.js 3D)

Real-time 3D Formula racing game for Telegram Mini Apps, built with
**Three.js 0.160.0** (WebGL): a true first-person cockpit view inside a
detailed F1 car, a sunset Grand Prix circuit, 3 laps against 7 AI cars,
auto-acceleration, hold-to-steer + brake touch controls, live position /
lap / speed / timer HUD, cockpit dashboard (speed, RPM, gear), synthesised
engine sound, and a result screen with points and a global leaderboard
backed by a Node backend that validates Telegram `initData` and computes
points server-side.

**All-cars-finish rule:** the race does not end when the first car
finishes. Every car runs all 3 laps; finished cars keep cruising while
the rest of the field completes the race, and results are only shown
once all 8 cars have finished.

## Play locally (frontend only)

```bash
# from this folder
python3 -m http.server 8000
# open http://localhost:8000 (landscape window works best)
```

Guest mode works in a normal browser. In Telegram, open it as a Mini App
(BotFather → your bot → Menu Button → Web App URL) for real auth + points.

## Run the backend

```bash
cd server
npm install
cp .env.example .env   # set BOT_TOKEN from @BotFather
npm start              # http://localhost:3000, GET /api/health
```

The frontend talks to the same origin by default (`API_BASE: ''` in
`js/config.js`). If the backend runs on another host, set `API_BASE` there
to the backend URL. Without a reachable backend the leaderboard falls back
to `localStorage` and the game still plays fully.

PostgreSQL (Supabase) is supported: set `DATABASE_URL` and the backend
uses Postgres (tables in `server/schema.sql`, setup in
`server/supabase.md`); otherwise it falls back to SQLite, then JSON.

## Deploy

- **Frontend:** GitHub Pages — push this repo, enable Pages (GitHub Actions,
  see `.github/workflows/pages.yml`), it deploys the repo root statically.
- **Backend:** Render / Railway — set root to `server/`, build `npm install`,
  start `npm start`, set env `BOT_TOKEN` (and `FRONTEND_ORIGIN` to your
  Pages URL, plus `DATABASE_URL` for Supabase), then set `API_BASE` in
  `js/config.js` to the backend URL.

## Project structure

```
index.html            Home / HUD / cockpit dashboard / result screens
                      (Three.js importmap, pinned 0.160.0 via jsdelivr)
css/style.css         Landscape layout, glass controls, safe areas
js/config.js          API_BASE, laps, points, physics tuning
js/track.js           Spline circuit (pure maths) + 3D circuit build
                      (road ribbon, curbs, barriers, grandstands, trees,
                      buildings, start line, sunset sky)
js/cars.js            Player + 7 AI cars, detailed F1 car factory
                      (Three.js primitives — no flat placeholders)
js/cockpit.js         3D cockpit interior + rotating steering wheel
js/ai.js              AI racing line, corner speeds, overtake / defend
js/physics.js         Player physics, collisions, lap detection with
                      checkpoint, all-cars-finish rule, points
js/sound.js           Synthesised WebAudio: engine, squeal, scrub,
                      thud, countdown, ambient home music
js/game.js           Three.js scene, race loop, laps, all-finish flow
js/ui.js              DOM UI, HUD, dashboard, hold controls, rotate hint
js/telegram.js        Telegram WebApp init, guest fallback, haptics
js/api.js             Backend client + localStorage leaderboard fallback
server/server.js      Express API: health, leaderboard, session start/finish
server/db.js          Postgres (pg, optional) / SQLite / JSON fallback
server/schema.sql     Postgres schema: users, sessions, race_results,
                      lap_times, reward_history
server/supabase.md    Supabase setup guide
server/auth.js        Telegram initData HMAC-SHA256 validation
```

## Points

1st 100 · 2nd 80 · 3rd 60 · 4th 40 · 5th–8th 20. Points are computed on the
server from the validated finishing position only; the client never sends
points. A session can be claimed once, expires after 15 minutes, and race
times are checked for plausibility (3 laps, 45 s–600 s total).

## Controls

- Hold **◀** / **▶** to steer (also ← / → keys); steering returns to
  neutral on release
- Car accelerates automatically — no accelerator button
- Hold **BRAKE** to slow down (also ↓ / Space)
- Best played in landscape; a rotate hint appears in portrait
