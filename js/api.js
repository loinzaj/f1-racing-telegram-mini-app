// Backend API client. Never sends points from the client — the server
// computes points from the validated finishing position only.
// When the backend is unreachable, the leaderboard falls back to localStorage.
(function () {
  'use strict';
  const LOCAL_KEY = 'f1_racing_local_leaderboard_v1';
  const LOCAL_POINTS_KEY = 'f1_racing_local_points_v1';

  function base() {
    return (window.F1_CONFIG && window.F1_CONFIG.API_BASE) || '';
  }

  async function request(path, options) {
    const url = base() + path;
    const res = await fetch(url, Object.assign({ headers: { 'Content-Type': 'application/json' } }, options || {}));
    if (!res.ok) {
      let msg = 'HTTP ' + res.status;
      try { const j = await res.json(); if (j && j.error) msg = j.error; } catch (e) { /* keep status */ }
      throw new Error(msg);
    }
    return res.json();
  }

  async function getLeaderboard() {
    try {
      const data = await request('/api/leaderboard');
      if (data && Array.isArray(data.leaderboard)) return { source: 'server', rows: data.leaderboard };
    } catch (e) { /* fall through to local */ }
    return { source: 'local', rows: loadLocal() };
  }

  async function startSession(initData) {
    const data = await request('/api/session/start', { method: 'POST', body: JSON.stringify({ initData: initData || '' }) });
    return data; // { sessionId, serverTime }
  }

  async function finishSession(payload) {
    // payload: { sessionId, initData, position, totalTimeMs, bestLapMs, lapTimes }
    const data = await request('/api/session/finish', { method: 'POST', body: JSON.stringify(payload) });
    return data; // { points, position, totalPoints, ... }
  }

  // --- Local fallback (guest / no backend) ---
  function loadLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveLocal(rows) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(rows.slice(0, 50))); } catch (e) { /* storage full/blocked */ }
  }
  function recordLocalResult(user, position, points) {
    const rows = loadLocal();
    const name = (user && (user.username || user.first_name)) || 'guest';
    const existing = rows.find(r => String(r.username) === String(name));
    if (existing) { existing.points = (existing.points || 0) + points; existing.races = (existing.races || 0) + 1; }
    else rows.push({ telegram_id: user ? user.id : 0, username: name, points, races: 1 });
    rows.sort((a, b) => b.points - a.points);
    saveLocal(rows);
    try { localStorage.setItem(LOCAL_POINTS_KEY, String(rows.reduce((s, r) => s + (String(r.username) === String(name) ? r.points : 0), 0))); } catch (e) { /* ignore */ }
    return rows;
  }

  window.F1_API = { getLeaderboard, startSession, finishSession, recordLocalResult, loadLocal };
})();
