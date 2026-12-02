// Database layer.
// Priority: PostgreSQL (via `pg`) when DATABASE_URL is set (e.g. Supabase),
// else better-sqlite3 (SQLite file), else a JSON file with the same API.
// The rest of the server only uses the functions exported here and awaits
// them, so sync (SQLite/JSON) and async (Postgres) backends are
// interchangeable. `pg` is an optional dependency — if it cannot be
// required, Postgres is skipped and the SQLite/JSON fallback is used.
'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'f1-racing.db');
const JSON_PATH = path.join(DATA_DIR, 'f1-racing.json');

let mode = 'json';
let db = null;      // better-sqlite3 handle
let pgPool = null;  // pg Pool (Postgres mode)
let pgReady = null; // promise that resolves once Postgres tables exist

const PG_DDL = `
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
`;

if (process.env.DATABASE_URL) {
  try {
    const { Pool } = require('pg');
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: /supabase\.co|sslmode=require/i.test(process.env.DATABASE_URL)
        ? { rejectUnauthorized: false }
        : undefined,
    });
    mode = 'postgres';
    pgReady = (async () => {
      await pgPool.query(PG_DDL);
      console.log('[db] postgres tables ready');
    })().catch(e => {
      console.warn('[db] postgres init failed, falling back:', e.message);
      pgPool = null;
      mode = 'json';
      initJson();
    });
  } catch (e) {
    console.warn('[db] pg module unavailable, using SQLite/JSON fallback:', e.message);
  }
}

if (mode !== 'postgres') {
  try {
    const Database = require('better-sqlite3');
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    mode = 'sqlite';
  } catch (e) {
    console.warn('[db] better-sqlite3 unavailable, using JSON fallback:', e.message);
  }
}

function initJson() {
  if (!fs.existsSync(JSON_PATH)) {
    fs.writeFileSync(JSON_PATH, JSON.stringify({ users: [], sessions: [], race_results: [], lap_times: [], reward_history: [] }, null, 2));
  }
  return JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
}
function saveJson(data) { fs.writeFileSync(JSON_PATH, JSON.stringify(data, null, 2)); }

if (mode === 'sqlite') {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      telegram_id INTEGER PRIMARY KEY,
      username TEXT NOT NULL DEFAULT '',
      first_name TEXT NOT NULL DEFAULT '',
      total_points INTEGER NOT NULL DEFAULT 0,
      races INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      telegram_id INTEGER NOT NULL,
      started_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS race_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_id INTEGER NOT NULL,
      session_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      points INTEGER NOT NULL,
      total_time_ms INTEGER NOT NULL,
      best_lap_ms INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS lap_times (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      race_result_id INTEGER NOT NULL,
      lap INTEGER NOT NULL,
      time_ms INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reward_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_id INTEGER NOT NULL,
      session_id TEXT,
      points INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT 'race',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
} else if (mode === 'json') {
  initJson();
}

async function pgReadyOrFallback() {
  if (mode === 'postgres' && pgReady) await pgReady;
  return mode === 'postgres' && pgPool;
}

async function upsertUser(user) {
  if (await pgReadyOrFallback()) {
    await pgPool.query(
      `INSERT INTO users (telegram_id, username, first_name) VALUES ($1, $2, $3)
       ON CONFLICT (telegram_id) DO UPDATE SET username = EXCLUDED.username, first_name = EXCLUDED.first_name, updated_at = now()`,
      [user.id, user.username || '', user.first_name || '']
    );
    return;
  }
  if (mode === 'sqlite') {
    db.prepare(`INSERT INTO users (telegram_id, username, first_name) VALUES (?, ?, ?)
      ON CONFLICT(telegram_id) DO UPDATE SET username=excluded.username, first_name=excluded.first_name, updated_at=datetime('now')`)
      .run(user.id, user.username || '', user.first_name || '');
  } else {
    const d = initJson();
    const ex = d.users.find(u => u.telegram_id === user.id);
    if (ex) { ex.username = user.username || ''; ex.first_name = user.first_name || ''; }
    else d.users.push({ telegram_id: user.id, username: user.username || '', first_name: user.first_name || '', total_points: 0, races: 0 });
    saveJson(d);
  }
}

async function createSession(id, telegramId, startedAt) {
  if (await pgReadyOrFallback()) {
    await pgPool.query('INSERT INTO sessions (id, telegram_id, started_at) VALUES ($1, $2, $3)', [id, telegramId, startedAt]);
    return;
  }
  if (mode === 'sqlite') db.prepare('INSERT INTO sessions (id, telegram_id, started_at) VALUES (?, ?, ?)').run(id, telegramId, startedAt);
  else { const d = initJson(); d.sessions.push({ id, telegram_id: telegramId, started_at: startedAt, used: 0 }); saveJson(d); }
}

async function getSession(id) {
  if (await pgReadyOrFallback()) {
    const r = await pgPool.query('SELECT id, telegram_id, started_at, used FROM sessions WHERE id = $1', [id]);
    if (!r.rows.length) return null;
    const s = r.rows[0];
    return { id: s.id, telegram_id: Number(s.telegram_id), started_at: Number(s.started_at), used: s.used ? 1 : 0 };
  }
  if (mode === 'sqlite') return db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) || null;
  const d = initJson();
  return d.sessions.find(s => s.id === id) || null;
}

async function markSessionUsed(id) {
  if (await pgReadyOrFallback()) {
    await pgPool.query('UPDATE sessions SET used = TRUE WHERE id = $1', [id]);
    return;
  }
  if (mode === 'sqlite') db.prepare('UPDATE sessions SET used = 1 WHERE id = ?').run(id);
  else { const d = initJson(); const s = d.sessions.find(x => x.id === id); if (s) s.used = 1; saveJson(d); }
}

async function recordResult({ telegramId, sessionId, position, points, totalTimeMs, bestLapMs, lapTimes }) {
  if (await pgReadyOrFallback()) {
    const r = await pgPool.query(
      'INSERT INTO race_results (telegram_id, session_id, position, points, total_time_ms, best_lap_ms) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [telegramId, sessionId, position, points, totalTimeMs, bestLapMs]
    );
    const raceId = r.rows[0].id;
    for (let i = 0; i < lapTimes.length; i++) {
      await pgPool.query('INSERT INTO lap_times (race_result_id, lap, time_ms) VALUES ($1, $2, $3)', [raceId, i + 1, lapTimes[i]]);
    }
    await pgPool.query(
      'INSERT INTO reward_history (telegram_id, session_id, points, reason) VALUES ($1, $2, $3, $4)',
      [telegramId, sessionId, points, 'race position ' + position]
    );
    const u = await pgPool.query(
      'UPDATE users SET total_points = total_points + $1, races = races + 1, updated_at = now() WHERE telegram_id = $2 RETURNING total_points',
      [points, telegramId]
    );
    return u.rows.length ? Number(u.rows[0].total_points) : points;
  }
  if (mode === 'sqlite') {
    const info = db.prepare('INSERT INTO race_results (telegram_id, session_id, position, points, total_time_ms, best_lap_ms) VALUES (?, ?, ?, ?, ?, ?)')
      .run(telegramId, sessionId, position, points, totalTimeMs, bestLapMs);
    const insertLap = db.prepare('INSERT INTO lap_times (race_result_id, lap, time_ms) VALUES (?, ?, ?)');
    lapTimes.forEach((t, i) => insertLap.run(info.lastInsertRowid, i + 1, t));
    db.prepare('INSERT INTO reward_history (telegram_id, session_id, points, reason) VALUES (?, ?, ?, ?)').run(telegramId, sessionId, points, 'race position ' + position);
    db.prepare('UPDATE users SET total_points = total_points + ?, races = races + 1, updated_at = datetime(\'now\') WHERE telegram_id = ?').run(points, telegramId);
    return db.prepare('SELECT total_points FROM users WHERE telegram_id = ?').get(telegramId).total_points;
  }
  const d = initJson();
  const raceId = d.race_results.length + 1;
  d.race_results.push({ id: raceId, telegram_id: telegramId, session_id: sessionId, position, points, total_time_ms: totalTimeMs, best_lap_ms: bestLapMs });
  lapTimes.forEach((t, i) => d.lap_times.push({ race_result_id: raceId, lap: i + 1, time_ms: t }));
  d.reward_history.push({ id: (d.reward_history || []).length + 1, telegram_id: telegramId, session_id: sessionId, points, reason: 'race position ' + position });
  const u = d.users.find(x => x.telegram_id === telegramId);
  if (u) { u.total_points = (u.total_points || 0) + points; u.races = (u.races || 0) + 1; }
  saveJson(d);
  return u ? u.total_points : points;
}

async function leaderboard(limit) {
  if (await pgReadyOrFallback()) {
    const r = await pgPool.query(
      'SELECT telegram_id, username, total_points AS points, races FROM users WHERE total_points > 0 ORDER BY total_points DESC, races ASC LIMIT $1',
      [limit || 50]
    );
    return r.rows.map(row => ({ telegram_id: Number(row.telegram_id), username: row.username, points: Number(row.points), races: Number(row.races) }));
  }
  if (mode === 'sqlite') {
    return db.prepare('SELECT telegram_id, username, total_points AS points, races FROM users WHERE total_points > 0 ORDER BY total_points DESC, races ASC LIMIT ?').all(limit || 50);
  }
  const d = initJson();
  return d.users.filter(u => (u.total_points || 0) > 0)
    .sort((a, b) => b.total_points - a.total_points)
    .slice(0, limit || 50)
    .map(u => ({ telegram_id: u.telegram_id, username: u.username || u.first_name || 'player', points: u.total_points, races: u.races || 0 }));
}

module.exports = { mode, upsertUser, createSession, getSession, markSessionUsed, recordResult, leaderboard };
