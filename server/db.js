// Database layer. Prefers better-sqlite3 (SQLite file); if the native
// module cannot be loaded, falls back to a JSON file with the same API.
// The rest of the server only uses the functions exported here.
'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'f1-racing.db');
const JSON_PATH = path.join(DATA_DIR, 'f1-racing.json');

let mode = 'json';
let db = null;
try {
  const Database = require('better-sqlite3');
  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  mode = 'sqlite';
} catch (e) {
  console.warn('[db] better-sqlite3 unavailable, using JSON fallback:', e.message);
}

function initJson() {
  if (!fs.existsSync(JSON_PATH)) {
    fs.writeFileSync(JSON_PATH, JSON.stringify({ users: [], sessions: [], race_results: [], lap_times: [] }, null, 2));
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
  `);
} else {
  initJson();
}

function upsertUser(user) {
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

function createSession(id, telegramId, startedAt) {
  if (mode === 'sqlite') db.prepare('INSERT INTO sessions (id, telegram_id, started_at) VALUES (?, ?, ?)').run(id, telegramId, startedAt);
  else { const d = initJson(); d.sessions.push({ id, telegram_id: telegramId, started_at: startedAt, used: 0 }); saveJson(d); }
}

function getSession(id) {
  if (mode === 'sqlite') return db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) || null;
  const d = initJson();
  return d.sessions.find(s => s.id === id) || null;
}

function markSessionUsed(id) {
  if (mode === 'sqlite') db.prepare('UPDATE sessions SET used = 1 WHERE id = ?').run(id);
  else { const d = initJson(); const s = d.sessions.find(x => x.id === id); if (s) s.used = 1; saveJson(d); }
}

function recordResult({ telegramId, sessionId, position, points, totalTimeMs, bestLapMs, lapTimes }) {
  if (mode === 'sqlite') {
    const info = db.prepare('INSERT INTO race_results (telegram_id, session_id, position, points, total_time_ms, best_lap_ms) VALUES (?, ?, ?, ?, ?, ?)')
      .run(telegramId, sessionId, position, points, totalTimeMs, bestLapMs);
    const insertLap = db.prepare('INSERT INTO lap_times (race_result_id, lap, time_ms) VALUES (?, ?, ?)');
    lapTimes.forEach((t, i) => insertLap.run(info.lastInsertRowid, i + 1, t));
    db.prepare('UPDATE users SET total_points = total_points + ?, races = races + 1, updated_at = datetime(\'now\') WHERE telegram_id = ?').run(points, telegramId);
    return db.prepare('SELECT total_points FROM users WHERE telegram_id = ?').get(telegramId).total_points;
  }
  const d = initJson();
  const raceId = d.race_results.length + 1;
  d.race_results.push({ id: raceId, telegram_id: telegramId, session_id: sessionId, position, points, total_time_ms: totalTimeMs, best_lap_ms: bestLapMs });
  lapTimes.forEach((t, i) => d.lap_times.push({ race_result_id: raceId, lap: i + 1, time_ms: t }));
  const u = d.users.find(x => x.telegram_id === telegramId);
  if (u) { u.total_points = (u.total_points || 0) + points; u.races = (u.races || 0) + 1; }
  saveJson(d);
  return u ? u.total_points : points;
}

function leaderboard(limit) {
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
