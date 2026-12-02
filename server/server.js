// F1 Racing backend: Express + Postgres (Supabase) / SQLite / JSON fallback.
// Points are NEVER taken from the client — the server computes them from
// the validated finishing position only, after anti-cheat checks.
'use strict';
try { require('dotenv').config(); } catch (e) { /* dotenv is optional; env vars work without it */ }
const crypto = require('crypto');
const express = require('express');
const db = require('./db');
const { validateInitData } = require('./auth');

const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const POINTS = { 1: 100, 2: 80, 3: 60, 4: 40, 5: 20, 6: 20, 7: 20, 8: 20 };
const SESSION_MAX_MS = 15 * 60 * 1000; // sessions expire after 15 minutes

const app = express();
app.use(express.json({ limit: '64kb' }));
// CORS: allow the Telegram Mini App / GitHub Pages frontend to call us.
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.FRONTEND_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true, db: db.mode, time: new Date().toISOString() }));

app.get('/api/leaderboard', async (req, res) => {
  try {
    res.json({ leaderboard: await db.leaderboard(50) });
  } catch (e) {
    res.status(500).json({ error: 'leaderboard unavailable: ' + e.message });
  }
});

app.post('/api/session/start', async (req, res) => {
  const user = validateInitData(req.body && req.body.initData, BOT_TOKEN);
  if (!user) return res.status(401).json({ error: 'invalid initData — open the app from Telegram with a valid BOT_TOKEN configured' });
  try {
    await db.upsertUser(user);
    const sessionId = crypto.randomUUID();
    await db.createSession(sessionId, user.id, Date.now());
    res.json({ sessionId, serverTime: Date.now() });
  } catch (e) {
    res.status(500).json({ error: 'could not create session: ' + e.message });
  }
});

app.post('/api/session/finish', async (req, res) => {
  const body = req.body || {};
  const user = validateInitData(body.initData, BOT_TOKEN);
  if (!user) return res.status(401).json({ error: 'invalid initData' });
  if (!body.sessionId) return res.status(400).json({ error: 'sessionId required' });
  let session;
  try {
    session = await db.getSession(body.sessionId);
  } catch (e) {
    return res.status(500).json({ error: 'session lookup failed: ' + e.message });
  }
  if (!session) return res.status(400).json({ error: 'unknown session' });
  if (session.telegram_id !== user.id) return res.status(403).json({ error: 'session belongs to another user' });
  if (session.used) return res.status(409).json({ error: 'session already used — duplicate claim rejected' });
  if (Date.now() - session.started_at > SESSION_MAX_MS) return res.status(400).json({ error: 'session expired' });

  // Anti-cheat: validate times are plausible for 3 laps.
  const position = Number(body.position);
  const totalTimeMs = Number(body.totalTimeMs);
  const bestLapMs = Number(body.bestLapMs);
  const lapTimes = Array.isArray(body.lapTimes) ? body.lapTimes.map(Number) : [];
  if (!Number.isInteger(position) || position < 1 || position > 8) return res.status(400).json({ error: 'invalid position' });
  if (!isFinite(totalTimeMs) || totalTimeMs < 45000 || totalTimeMs > 600000) return res.status(400).json({ error: 'total time out of plausible range (45s–600s)' });
  if (lapTimes.length !== 3 || lapTimes.some(t => !isFinite(t) || t < 15000 || t > 200000)) return res.status(400).json({ error: 'lap times invalid (need 3 laps, 15s–200s each)' });
  const sum = lapTimes.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - totalTimeMs) > 5000) return res.status(400).json({ error: 'lap times do not sum to total time' });
  if (!isFinite(bestLapMs) || bestLapMs !== Math.min.apply(null, lapTimes)) return res.status(400).json({ error: 'best lap does not match lap times' });

  const points = POINTS[position];
  try {
    await db.markSessionUsed(body.sessionId);
    await db.upsertUser(user);
    const totalPoints = await db.recordResult({ telegramId: user.id, sessionId: body.sessionId, position, points, totalTimeMs, bestLapMs, lapTimes });
    res.json({ ok: true, position, points, totalPoints });
  } catch (e) {
    res.status(500).json({ error: 'could not record result: ' + e.message });
  }
});

app.listen(PORT, () => console.log('[f1-backend] listening on :' + PORT + ' db=' + db.mode));
