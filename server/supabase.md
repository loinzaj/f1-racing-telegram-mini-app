# F1 Racing — Supabase (PostgreSQL) setup

Supabase *is* PostgreSQL: the backend uses it through a plain
`DATABASE_URL` connection string. No Supabase JS client is needed.

## 1. Create the project

1. Go to https://supabase.com/dashboard → **New project**.
2. Pick a name (e.g. `f1-racing`), a database password, a region close to
   your players. Wait for the project to finish provisioning.

## 2. Create the tables

Open **SQL Editor → New query** in the Supabase dashboard, paste the
contents of `schema.sql` (in this folder) and run it. It creates:

- `users` — Telegram users + total points / race count
- `sessions` — one-time race sessions
- `race_results` — one row per finished race
- `lap_times` — 3 rows per race (one per lap)
- `reward_history` — every points award, with reason

The server also runs the same DDL automatically on startup when
`DATABASE_URL` is set, so this step is optional — but running it once
in the SQL editor is the easiest way to verify the connection.

## 3. Get the connection string

**Project Settings → Database → Connection string → URI**
(or **Connect → Transaction pooler** for serverless hosts — use port
6543 with `?pgbouncer=true`).

It looks like:

```
postgresql://postgres.<project-ref>:<db-password>@aws-0-<region>.pooler.supabase.com:6543/postgres
```

## 4. Configure the backend

Set the environment variable on your host (Render / Railway / Fly):

```
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@<host>:6543/postgres
BOT_TOKEN=123456789:AAxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
FRONTEND_ORIGIN=https://<your-pages-site>
```

Locally, put the same values in `server/.env` (copy `.env.example`).

## 5. Verify

```bash
cd server
npm install
npm start
curl http://localhost:3000/api/health
# expect: {"ok":true,"db":"postgres",...}
```

## Notes

- Without `DATABASE_URL` the backend falls back to SQLite
  (`better-sqlite3`) and then to a JSON file — same API, same
  endpoints, no code changes.
- `pg` is an **optional** dependency: `npm install` still succeeds if
  it cannot be installed, and the server keeps working on the fallback.
- Row Level Security is off by default in this setup because only the
  backend (with the service connection string) talks to the database —
  the Mini App frontend never connects to Postgres directly.
- If you deploy the backend on a serverless host, prefer the Supabase
  **transaction pooler** (port 6543) connection string to avoid
  exhausting direct connections.
