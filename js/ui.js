// DOM UI: home screen, HUD, result screen, leaderboard, touch controls.
// The Phaser canvas is only the road; all UI is DOM for crisp text on mobile.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  let input = { left: false, right: false, brake: false };

  function fmtTime(ms) {
    if (ms == null || !isFinite(ms)) return '--:--.---';
    const total = Math.floor(ms / 1000);
    const m = Math.floor(total / 60), s = total % 60, milli = Math.floor(ms % 1000);
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(milli).padStart(3, '0');
  }

  function show(screen) {
    for (const id of ['home-screen', 'hud', 'result-screen']) {
      const el = $(id);
      if (el) el.classList.toggle('hidden', id !== screen);
    }
    // Cockpit is only visible during the race.
    const cockpit = $('cockpit');
    if (cockpit) cockpit.classList.toggle('hidden', screen !== 'hud');
  }

  function setHud(pos, lap, totalLaps, speedKmh, timeMs) {
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('hud-position', pos + '/' + (window.F1_CONFIG ? window.F1_CONFIG.NUM_CARS : 8));
    set('hud-lap', lap + '/' + totalLaps);
    set('hud-speed', Math.round(speedKmh));
    set('hud-time', fmtTime(timeMs));
  }

  function setWheel(steer) {
    const wheel = $('steering-wheel');
    if (wheel) wheel.style.transform = 'rotate(' + (steer * 90).toFixed(1) + 'deg)';
  }

  function renderLeaderboard(rows, elId) {
    const el = $(elId);
    if (!el) return;
    if (!rows || rows.length === 0) {
      el.innerHTML = '<div class="lb-empty">No results yet — be the first to race.</div>';
      return;
    }
    el.innerHTML = rows.slice(0, 10).map((r, i) =>
      '<div class="lb-row"><span class="lb-rank">' + (i + 1) + '</span>' +
      '<span class="lb-name">' + escapeHtml(r.username || 'player') + '</span>' +
      '<span class="lb-points">' + (r.points || 0) + ' pts</span></div>'
    ).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function showResult(result) {
    // result: { position, totalTimeMs, bestLapMs, points, results:[{name,position,totalTimeMs}] }
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
    set('res-position', result.position + ordinal(result.position));
    set('res-time', fmtTime(result.totalTimeMs));
    set('res-best-lap', fmtTime(result.bestLapMs));
    set('res-points', '+' + result.points + ' pts');
    const list = $('res-list');
    if (list) {
      list.innerHTML = result.results.map(r =>
        '<div class="lb-row' + (r.isPlayer ? ' lb-me' : '') + '"><span class="lb-rank">' + r.position + '</span>' +
        '<span class="lb-name">' + escapeHtml(r.name) + '</span>' +
        '<span class="lb-points">' + fmtTime(r.totalTimeMs) + '</span></div>'
      ).join('');
    }
    renderLeaderboard(result.leaderboardRows || [], 'res-leaderboard');
    show('result-screen');
  }

  function ordinal(n) {
    if (n === 1) return 'st'; if (n === 2) return 'nd'; if (n === 3) return 'rd'; return 'th';
  }

  // Bind a hold button: pointerdown = on, pointerup/leave/cancel = off.
  // preventDefault + touch-action:none stop scrolling and gestures.
  function bindHold(el, key) {
    if (!el) return;
    const on = e => { e.preventDefault(); input[key] = true; el.classList.add('active'); };
    const off = e => { if (e) e.preventDefault(); input[key] = false; el.classList.remove('active'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  function bindControls() {
    bindHold($('btn-left'), 'left');
    bindHold($('btn-right'), 'right');
    bindHold($('btn-brake'), 'brake');
    window.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') input.left = true;
      if (e.key === 'ArrowRight') input.right = true;
      if (e.key === 'ArrowDown' || e.key === ' ') { input.brake = true; e.preventDefault(); }
    });
    window.addEventListener('keyup', e => {
      if (e.key === 'ArrowLeft') input.left = false;
      if (e.key === 'ArrowRight') input.right = false;
      if (e.key === 'ArrowDown' || e.key === ' ') input.brake = false;
    });
    // Never let the page scroll during play.
    document.addEventListener('touchmove', e => { if (!$('hud').classList.contains('hidden')) e.preventDefault(); }, { passive: false });
  }

  window.F1_UI = { $, show, setHud, setWheel, renderLeaderboard, showResult, bindControls, fmtTime, get input() { return input; } };
})();
