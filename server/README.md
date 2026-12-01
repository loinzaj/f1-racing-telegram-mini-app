# F1 Racing — Backend

Node + Express + SQLite (`better-sqlite3`, with a JSON-file fallback if the
native module cannot build). Validates Telegram `initData` (HMAC-SHA256),
issues one-time race sessions, and computes points server-side from the
validated finishing position only.

## Run

```bash
cd server
npm install
cp .env.example .env   # set BOT_TOKEN from @BotFather
npm start              # listens on :3000
```

## Endpoints

- `GET /api/health` — `{ ok, db, time }`
- `GET /api/leaderboard` — top 50 by total points
- `POST /api/session/start` `{ initData }` → `{ sessionId, serverTime }`
- `POST /api/session/finish` `{ sessionId, initData, position, totalTimeMs, bestLapMs, lapTimes }`
  → `{ ok, position, points, totalPoints }`

Finish validation: session must exist, belong to the user, be unused and
< 15 min old; position 1–8; total time 45–600 s; 3 lap times 15–200 s each
summing to the total (±5 s); best lap must equal the fastest lap.
Duplicate claims are rejected (409).
