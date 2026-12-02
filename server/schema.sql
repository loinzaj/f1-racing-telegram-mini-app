-- F1 Racing backend — PostgreSQL schema (Supabase / any Postgres).
-- Run once in the Supabase SQL editor, or:  psql "$DATABASE_URL" -f schema.sql
-- The server also creates these tables automatically on startup when
-- DATABASE_URL is set, so this file is mainly documentation / manual setup.

CREATE TABLE IF NOT EXISTS users (
  telegram_id BIGINT PRIMARY KEY,
  username TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  total_points INTEGER NOT NULL DEFAULT 0,
  races INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  telegram_id BIGINT NOT NULL,
  started_at BIGINT NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS race_results (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL,
  session_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  points INTEGER NOT NULL,
  total_time_ms INTEGER NOT NULL,
  best_lap_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lap_times (
  id SERIAL PRIMARY KEY,
  race_result_id INTEGER NOT NULL REFERENCES race_results(id),
  lap INTEGER NOT NULL,
  time_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reward_history (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL,
  session_id TEXT,
  points INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT 'race',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_race_results_telegram ON race_results(telegram_id);
CREATE INDEX IF NOT EXISTS idx_reward_history_telegram ON reward_history(telegram_id);
CREATE INDEX IF NOT EXISTS idx_sessions_telegram ON sessions(telegram_id);
