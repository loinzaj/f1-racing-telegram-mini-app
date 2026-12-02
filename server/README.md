# F1 Racing — Backend (v2)

Node + Express. Validates Telegram `initData` (HMAC-SHA256), issues
one-time race sessions, and computes points server-side from the
validated finishing position only.

**Database priority:** PostgreSQL when `DATABASE_URL` is set (e.g.
Supabase — see `supabase.md` and `schema.sql`), else SQLite
(`better-sqlite3`), else a JSON file. Same API and endpoints in all
three modes. `pg` is an optional dependency: `npm install` still
succeeds if it cannot be installed.

## Run

```bash
cd server
npm install
cp .env.example .env   # set BOT_TOKEN from @BotFather
npm start              # listens on :3000
```

With Postgres:

```bash
DATABASE_URL=postgresql://postgres.<ref>:<password>@<host>:6543/postgres npm start
# GET /api/health -> {"ok":true,"db":"postgres",...}
```

## Endpoints

- `GET /api/health` — `{ ok, db, time }` (`db` is `postgres`, `sqlite` or `json`)
- `GET /api/leaderboard` — top 50 by total points
- `POST /api/session/start` `{ initData }` → `{ sessionId, serverTime }`
- `POST /api/session/finish` `{ sessionId, initData, position, totalTimeMs, bestLapMs, lapTimes }`
  → `{ ok, position, points, totalPoints }`

Finish validation: session must exist, belong to the user, be unused and
< 15 min old; position 1–8; total time 45–600 s; 3 lap times 15–200 s each
summing to the total (±5 s); best lap must equal the fastest lap.
Duplicate claims are rejected (409). Every points award is also written
to `reward_history`.

## Tables

`users`, `sessions`, `race_results`, `lap_times`, `reward_history`
— see `schema.sql` for the Postgres DDL (the server creates the same
tables automatically on startup in Postgres mode).
