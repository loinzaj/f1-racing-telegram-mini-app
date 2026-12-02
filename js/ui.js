// DOM UI: home screen, HUD, cockpit dashboard, countdown, result screen,
// leaderboard, hold-to-steer / brake controls, first-race steer hints.
// The 3D scene is the canvas; all text UI is DOM for crisp text on mobile.
// (No rotate prompt anywhere: the game must launch and play in portrait
// as well as landscape — never block or nag the user about rotating.)
'use strict';

const $ = id => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const input = { left: false, right: false, brake: false };

export function fmtTime(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60), s = total % 60, milli = Math.floor(ms % 1000);
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(milli).padStart(3, '0');
}

let steerHintShown = false;
let steerHintTimer = null;
export function showSteerHint() {
  if (steerHintShown) return;
  steerHintShown = true;
  for (const id of ['steer-hint-left', 'steer-hint-right']) {
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }
  steerHintTimer = setTimeout(hideSteerHint, 5000);
}
export function hideSteerHint() {
  if (steerHintTimer) { clearTimeout(steerHintTimer); steerHintTimer = null; }
  for (const id of ['steer-hint-left', 'steer-hint-right']) {
    const el = $(id);
    if (el) el.classList.add('hidden');
  }
}

export function show(screen) {
  for (const id of ['home-screen', 'hud', 'result-screen']) {
    const el = $(id);
    if (el) el.classList.toggle('hidden', id !== screen);
  }
  // First race only: show the press-and-hold steer hints, then fade them.
  if (screen === 'hud') showSteerHint();
  else hideSteerHint();
  // Cockpit dashboard is only visible during the race.
  const dash = $('cockpit-dash');
  if (dash) dash.classList.toggle('hidden', screen !== 'hud');
}

export function setHud(pos, lap, totalLaps, speedKmh, timeMs) {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('hud-position', pos + '/8');
  set('hud-lap', lap + '/' + totalLaps);
  set('hud-speed', Math.round(speedKmh));
  set('hud-time', fmtTime(timeMs));
}

// Cockpit dashboard: speed, RPM, gear (1-8).
export function setDash(speedKmh, rpm, gear) {
  const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
  set('dash-speed', Math.round(speedKmh));
  set('dash-rpm', rpm);
  set('dash-gear', gear);
}

export function setCountdown(text) {
  const el = $('countdown');
  if (!el) return;
  if (text == null) { el.classList.add('hidden'); el.textContent = ''; return; }
  el.textContent = text;
  el.classList.remove('hidden');
}

export function renderLeaderboard(rows, elId) {
  const el = $(elId);
  if (!el) return;
  if (!rows || rows.length === 0) {
    el.innerHTML = '<div class="lb-empty">No results yet — be the first to race.</div>';
    return;
  }
  el.innerHTML = rows.slice(0, 10).map((r, i) =>
    '<div class="lb-row"><span class="lb-rank">' + (i + 1) + '</span>' +
    '<span class="lb-name">' + escapeHtml(r.username || r.first_name || 'player') + '</span>' +
    '<span class="lb-points">' + (r.points || 0) + ' pts</span></div>'
  ).join('');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function showResult(result) {
  // result: { position, totalTimeMs, bestLapMs, points, results:[{name,position,totalTimeMs,isPlayer}] }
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
// pointercancel + a window-level pointerup guard prevent stuck buttons.
function bindHold(el, key) {
  if (!el) return;
  const on = e => { e.preventDefault(); input[key] = true; el.classList.add('active'); };
  const off = e => { if (e) e.preventDefault(); input[key] = false; el.classList.remove('active'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('lostpointercapture', off);
  el.addEventListener('contextmenu', e => e.preventDefault());
}

export function bindControls() {
  bindHold($('btn-left'), 'left');
  bindHold($('btn-right'), 'right');
  bindHold($('btn-brake'), 'brake');
  window.addEventListener('pointerup', () => {
    // Safety net: if every pointer is up, no button may stay stuck on.
    if (input.left || input.right || input.brake) {
      // Only clear when no button is currently pressed (checked by class).
      const anyActive = document.querySelector('.ctrl-btn.active');
      if (!anyActive) { input.left = input.right = input.brake = false; }
    }
  });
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
  window.addEventListener('blur', () => { input.left = input.right = input.brake = false; });
  // Never let the page scroll during play.
  document.addEventListener('touchmove', e => {
    const hud = $('hud');
    if (hud && !hud.classList.contains('hidden')) e.preventDefault();
  }, { passive: false });
  // Hide the steer hints as soon as the player actually steers.
  window.addEventListener('pointerdown', hideSteerHint);
}

export const UI = {
  $, show, setHud, setDash, setCountdown, renderLeaderboard, showResult,
  bindControls, fmtTime, showSteerHint, hideSteerHint,
  get input() { return input; },
};
if (typeof window !== 'undefined') window.F1_UI = UI;
