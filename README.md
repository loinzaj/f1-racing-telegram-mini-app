# F1 Racing — Telegram Mini App

Complete, playable single-player Formula racing game for Telegram Mini Apps:
first-person pseudo-3D cockpit view (Phaser 3, OutRun-style road renderer),
3 laps against 7 AI cars, auto-acceleration, hold-to-steer + brake touch
controls, live position / lap / speed / timer HUD, result screen with points,
and a global leaderboard backed by a Node + SQLite backend that validates
Telegram `initData` and computes points server-side.

## Play locally (frontend only)

```bash
# from this folder
python3 -m http.server 8000
# open http://localhost:8000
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

## Deploy

- **Frontend:** GitHub Pages — push this repo, enable Pages (GitHub Actions,
  see `.github/workflows/pages.yml`), it deploys the repo root statically.
- **Backend:** Render / Railway — set root to `server/`, build `npm install`,
  start `npm start`, set env `BOT_TOKEN` (and `FRONTEND_ORIGIN` to your
  Pages URL), then set `API_BASE` in `js/config.js` to the backend URL.

## Project structure

```
index.html            Home / HUD / cockpit / result screens
css/style.css         Mobile-first styles, touch controls, cockpit
js/config.js          API_BASE, laps, points, physics tuning
js/track.js           Circuit definition (segments, curves, length)
js/cars.js            Player + 7 AI cars, points table
js/game.js           Phaser 3 scene: pseudo-3D renderer, physics,
                      collisions, lap/position timing, finish flow
js/ui.js              DOM UI, HUD, leaderboard rendering, hold controls
js/telegram.js        Telegram WebApp init, guest fallback, haptics
js/api.js             Backend client + localStorage leaderboard fallback
server/server.js      Express API: health, leaderboard, session start/finish
server/db.js          SQLite (better-sqlite3) with JSON fallback
server/auth.js        Telegram initData HMAC-SHA256 validation
```

## Points

1st 100 · 2nd 80 · 3rd 60 · 4th 40 · 5th–8th 20. Points are computed on the
server from the validated finishing position only; the client never sends
points. A session can be claimed once, expires after 15 minutes, and race
times are checked for plausibility (3 laps, 45 s–600 s total).

## Controls

- Hold **◀** / **▶** to steer (also ← / → keys)
- Car accelerates automatically — no accelerator button
- Hold **BRAKE** to slow down (also ↓ / Space)
