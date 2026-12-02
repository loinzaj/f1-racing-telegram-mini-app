// F1 Racing v2 — Three.js 3D game.
// True first-person cockpit camera, spline circuit, 3 laps, 7 AI cars,
// all-cars-finish rule, hold-to-steer + brake, synthesised sound.
// Race logic (createRaceState / stepRace) is renderer-independent so it
// can be tested headlessly in Node; rendering only syncs meshes to it.
'use strict';
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { buildTrack, buildCircuit } from './track.js';
import { AI_DEFS, PLAYER_DEF, makePlayer, makeAI, createF1Car, loadCarTemplate, createF1CarFromTemplate, pointsForPosition } from './cars.js';
import { createCockpit, setWheelSteer, setWheelDisplay } from './cockpit.js';
import { buildSunsetEnvironment } from './env.js';
import { stepAI } from './ai.js';
import {
  stepPlayer, collideCars, recoverDamage, livePosition, allFinished,
  computeResults, gearFromSpeedKmh, rpmFromSpeedKmh, clamp,
} from './physics.js';
import { sound } from './sound.js';
import { UI } from './ui.js';
import { TELEGRAM } from './telegram.js';
import { API } from './api.js';

export { pointsForPosition };

// ---------- Renderer-independent race state (headless-testable) ----------

export function createRaceState(track) {
  const player = makePlayer();
  const ai = AI_DEFS.map(d => makeAI(d));
  const cars = [player, ...ai];
  // Grid slots: player at the back (8th), AI ahead in speed order.
  const grid = [
    { s: -14, lat: -3 }, { s: -18, lat: 3 }, { s: -23, lat: -3 }, { s: -27, lat: 3 },
    { s: -32, lat: -3 }, { s: -36, lat: 3 }, { s: -41, lat: -3 }, { s: -45, lat: 3 },
  ];
  // Fastest AI on pole, player last.
  const order = [ai[0], ai[1], ai[2], ai[3], ai[4], ai[5], ai[6], player];
  order.forEach((car, i) => {
    car.s = grid[i].s;
    car.lat = grid[i].lat;
    car.totalDistance = car.s;
    car.speed = 0;
  });
  // Finished cars cruise on alternating edges of the road.
  ai.forEach((car, i) => { car.cruiseLat = (i % 2 === 0) ? 4.2 : -4.2; });
  return {
    phase: 'countdown',
    track,
    player, ai, cars,
    countdownT: 3.0, // 3-2-1-GO
    countdownStep: 3,
    raceStartMs: 0,
    lapStartMs: 0,
    lapTimes: [],
    bestLapMs: null,
    sessionId: null,
    sessionFailed: false,
    results: null,
    playerPosition: 8,
    finishedAtMs: 0,
  };
}

// One race step. input: { left, right, brake }. dt seconds.
// nowMs: race clock in ms (performance.now() in the browser).
// Returns events { go, lapCompleted, playerFinished, allFinished, collided }.
export function stepRace(state, input, dt, nowMs) {
  const ev = { go: false, lapCompleted: false, playerFinished: false, allFinished: false, collided: false };
  if (state.phase === 'countdown') {
    state.countdownT -= dt;
    const step = Math.ceil(state.countdownT);
    if (step !== state.countdownStep) {
      state.countdownStep = step;
      ev.countdownStep = step;
    }
    if (state.countdownT <= 0) {
      state.phase = 'racing';
      state.raceStartMs = nowMs;
      state.lapStartMs = nowMs;
      ev.go = true;
    }
    return ev;
  }
  if (state.phase !== 'racing') return ev;

  const pEv = stepPlayer(state.player, input, dt, state.track, nowMs);
  for (const car of state.ai) stepAI(car, dt, state.track, state.cars, state.player, nowMs);
  for (const car of state.cars) {
    car.collided = false;
    car.collideCd = Math.max(0, (car.collideCd || 0) - dt);
  }
  collideCars(state.cars, dt);
  if (state.cars.some(c => c.collided)) ev.collided = true;
  for (const car of state.cars) recoverDamage(car, dt);

  if (pEv.lapCompleted) {
    const lapMs = nowMs - state.lapStartMs;
    state.lapTimes.push(lapMs);
    if (state.bestLapMs == null || lapMs < state.bestLapMs) state.bestLapMs = lapMs;
    state.lapStartMs = nowMs;
    ev.lapCompleted = true;
    if (state.player.finished) ev.playerFinished = true;
  }
  state.playerPosition = livePosition(state.cars, state.player);

  if (allFinished(state.cars)) {
    state.phase = 'finished';
    state.finishedAtMs = nowMs;
    state.results = computeResults(state.cars);
    ev.allFinished = true;
  }
  return ev;
}

// ---------- Three.js scene / rendering ----------

let renderer = null, scene = null, camera = null, sunLight = null;
let track = null, circuit = null;
let raceState = null;
let carMeshes = new Map(); // car state -> THREE.Group
let cockpit = null;
let attractAngle = 0;
let fpsEMA = 60, fpsTimer = 0, perfDowngraded = false;
let clockLast = 0;
let webglFailed = false;

function fmtKmh(speedMs) { return speedMs * 3.6; }

// Async: the real GLB car model is loaded first (1.1 MB, local file).
// If it fails or times out, the detailed procedural car is used instead.
export async function createGame() {
  track = buildTrack();
  const container = document.getElementById('game-container');
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  } catch (e) {
    webglFailed = true;
    if (container) container.innerHTML = '<div style="padding:40px;text-align:center">WebGL is not available on this device, so the 3D race cannot start.</div>';
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CONFIG.MAX_PIXEL_RATIO));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  container.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xff8a4d, 150, 800);
  // Sunset environment map — without this, clearcoat paint had nothing
  // to reflect and read as flat plastic. Generated once, procedurally.
  try { scene.environment = buildSunsetEnvironment(THREE, renderer); } catch (e) { /* env is a bonus, not fatal */ }

  camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 2000);
  camera.position.set(0, 120, 320);

  // Sunset lighting: warm LOW directional sun + warm hemisphere.
  const hemi = new THREE.HemisphereLight(0xffd9a0, 0x2a4d2a, 0.9);
  scene.add(hemi);
  sunLight = new THREE.DirectionalLight(0xffb36b, 2.8);
  sunLight.position.set(-180, 55, -220);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(CONFIG.SHADOW_MAP_SIZE, CONFIG.SHADOW_MAP_SIZE);
  sunLight.shadow.camera.left = -90; sunLight.shadow.camera.right = 90;
  sunLight.shadow.camera.top = 90; sunLight.shadow.camera.bottom = -90;
  sunLight.shadow.camera.near = 1; sunLight.shadow.camera.far = 600;
  sunLight.shadow.bias = -0.0006;
  scene.add(sunLight);
  scene.add(sunLight.target);

  circuit = buildCircuit(THREE, track);
  scene.add(circuit.group);

  // Cars: player + 7 AI meshes — real GLB model, procedural fallback.
  let template = null;
  try {
    template = await Promise.race([
      loadCarTemplate(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('car model timeout')), 8000)),
    ]);
  } catch (e) { template = null; }
  const allDefs = [PLAYER_DEF, ...AI_DEFS];
  const states = [];
  const playerState = makePlayer();
  states.push(playerState);
  for (const d of AI_DEFS) states.push(makeAI(d));
  for (let i = 0; i < allDefs.length; i++) {
    const mesh = template
      ? createF1CarFromTemplate(THREE, template, allDefs[i], i === 0)
      : createF1Car(THREE, allDefs[i]);
    scene.add(mesh);
    carMeshes.set(states[i], mesh);
  }
  // Cockpit attached to the player car mesh.
  const playerMesh = carMeshes.get(playerState);
  cockpit = createCockpit(THREE, PLAYER_DEF.color);
  playerMesh.add(cockpit);
  // Park all cars on the grid for the attract background.
  const tmpState = createRaceState(track);
  tmpState.cars.forEach((car, i) => {
    const mesh = i === 0 ? playerMesh : carMeshes.get(states[i]);
    if (mesh) placeMesh(mesh, car);
  });

  window.addEventListener('resize', onResize);
  clockLast = performance.now();
  renderer.setAnimationLoop(onFrame);
  return { renderer, scene };
}

function onResize() {
  if (!renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function placeMesh(mesh, car) {
  const p = track.positionAt(car.s, car.lat);
  mesh.position.set(p.x, 0, p.z);
  mesh.rotation.set(0, Math.atan2(-p.tx, -p.tz), 0);
}

// Sync a car mesh to its race state; spin wheels by distance travelled
// and yaw the front wheels with steering (GLB cars).
function syncMesh(mesh, car, dt) {
  placeMesh(mesh, car);
  // Subtle yaw with steering for the player, slight weave for AI.
  mesh.rotation.y += -car.steer * 0.08;
  const wheels = mesh.userData.wheels || [];
  const spin = (car.speed * dt) / 0.36 * (mesh.userData.spinSign || 1);
  for (const w of wheels) w.rotateX(spin);
  for (const g of mesh.userData.steerGroups || []) g.rotation.y = -car.steer * 0.32;
}

function onFrame(now) {
  const dt = Math.min((now - clockLast) / 1000, 0.05);
  clockLast = now;
  // Adaptive performance: drop pixel ratio, then shadows, if fps is low.
  if (dt > 0) {
    fpsEMA = fpsEMA * 0.95 + (1 / dt) * 0.05;
    fpsTimer += dt;
    if (fpsTimer > 2) {
      fpsTimer = 0;
      if (fpsEMA < 45 && renderer.getPixelRatio() > 1) {
        renderer.setPixelRatio(1);
      } else if (fpsEMA < 38 && renderer.shadowMap.enabled) {
        renderer.shadowMap.enabled = false;
        if (sunLight) sunLight.castShadow = false;
      }
      perfDowngraded = fpsEMA < 45;
    }
  }

  if (!raceState || raceState.phase === 'home') {
    // Attract mode: low slow orbit around the starting grid at sunset,
    // behind the home screen — cars on the grid, grandstands and the
    // low sun in frame (REF 3 palette). The old 300 m orbit showed
    // mostly empty grass and sky.
    attractAngle += dt * 0.035;
    const gridCentre = track.positionAt(-28, 0);
    const r = 34;
    camera.position.set(
      gridCentre.x + Math.cos(attractAngle) * r, 9,
      gridCentre.z + Math.sin(attractAngle) * r);
    const look = track.positionAt(0, 0);
    camera.lookAt(look.x, 1.5, look.z);
    camera.rotation.z = 0;
  } else if (raceState.phase === 'countdown' || raceState.phase === 'racing' || raceState.phase === 'finished') {
    const ev = raceState.phase === 'finished' ? null : stepRace(raceState, UI.input, dt, now);
    if (ev) {
      if (ev.countdownStep != null && ev.countdownStep >= 1 && ev.countdownStep <= 3) {
        UI.setCountdown(String(ev.countdownStep));
        sound.countdownBeep();
      }
      if (ev.go) {
        UI.setCountdown('GO!');
        sound.goTone();
        sound.startRaceSound();
        setTimeout(() => UI.setCountdown(null), 700);
        TELEGRAM.haptic('medium');
      }
      if (ev.lapCompleted) TELEGRAM.haptic('light');
      if (ev.collided) { sound.thud(); TELEGRAM.haptic('heavy'); }
      if (ev.allFinished) onAllFinished();
    }
    // Sync meshes.
    for (const car of raceState.cars) {
      const mesh = carMeshes.get(car);
      if (mesh) syncMesh(mesh, car, dt);
    }
    // First-person cockpit camera at driver eye level.
    // Eye height 1.24 (not a literal driver's 1.08): the references are
    // shot from just above the driver's head, and only from this height
    // does the red nose tip peek over the steering wheel — at 1.08 the
    // wheel hides the whole nose. The DOM dash follows the wheel down.
    const playerMesh = carMeshes.get(raceState.player);
    if (playerMesh) {
      playerMesh.updateMatrixWorld(true);
      const eye = playerMesh.localToWorld(new THREE.Vector3(0, 1.24, 0.45));
      const speed01 = clamp(raceState.player.speed / CONFIG.MAX_SPEED_MS, 0, 1);
      const t = now / 1000;
      eye.y += Math.sin(t * 31) * 0.006 * speed01 + Math.sin(t * 17) * 0.004 * speed01; // subtle high-speed vibration
      camera.position.copy(eye);
      const ahead = track.positionAt(raceState.player.s + 22, raceState.player.lat * 0.4);
      camera.lookAt(ahead.x, 0.9, ahead.z);
      camera.rotateZ(Math.sin(t * 23) * 0.0015 * speed01);
      setWheelSteer(cockpit, raceState.player.steer);
      // Shadow frustum follows the player; sun stays low for long shadows.
      const pp = track.positionAt(raceState.player.s, 0);
      sunLight.position.set(pp.x - 180, 55, pp.z - 220);
      sunLight.target.position.set(pp.x, 0, pp.z);
      sunLight.target.updateMatrixWorld();
      // HUD + cockpit dashboard + engine sound.
      if (raceState.phase === 'racing' || raceState.phase === 'finished') {
        const kmh = fmtKmh(raceState.player.speed);
        const gear = gearFromSpeedKmh(kmh);
        const rpm = rpmFromSpeedKmh(kmh, gear);
        UI.setHud(raceState.playerPosition, Math.min(raceState.player.lap, CONFIG.TOTAL_LAPS), CONFIG.TOTAL_LAPS, kmh, now - raceState.raceStartMs);
        UI.setDash(kmh, rpm, gear);
        setWheelDisplay(cockpit, gear, kmh, rpm / 13500);
        sound.setEngine(rpm / 13500, speed01);
        sound.setBrakeSqueal(UI.input.brake && raceState.player.speed > 12);
        sound.setScrub(!!raceState.player.scrubbing);
      }
    }
  }

  if (renderer && scene && camera) renderer.render(scene, camera);
}

// ---------- Race flow ----------

export function startRace() {
  if (webglFailed) return;
  if (!renderer) return; // scene is built at boot (async); never race it
  sound.ensure();
  sound.stopMusic();
  raceState = createRaceState(track);
  // Rebind meshes to the fresh state objects (meshes are keyed by state).
  const states = [raceState.player, ...raceState.ai];
  const oldMeshes = Array.from(carMeshes.values());
  carMeshes = new Map();
  states.forEach((car, i) => carMeshes.set(car, oldMeshes[i]));
  // Re-attach the cockpit to the new player mesh.
  const playerMesh = carMeshes.get(raceState.player);
  if (cockpit && cockpit.parent) cockpit.parent.remove(cockpit);
  if (playerMesh) playerMesh.add(cockpit);
  for (const car of raceState.cars) {
    const mesh = carMeshes.get(car);
    if (mesh) placeMesh(mesh, car);
  }
  UI.show('hud');
  UI.setHud(8, 1, CONFIG.TOTAL_LAPS, 0, 0);
  UI.setDash(0, 9000, 1);
  UI.setCountdown('3');
  sound.countdownBeep();
  TELEGRAM.haptic('medium');
  // Server session (best effort; guest/local play works without it).
  const initData = TELEGRAM.initData;
  if (initData) {
    API.startSession(initData).then(d => { if (raceState) raceState.sessionId = d.sessionId; })
      .catch(() => { if (raceState) raceState.sessionFailed = true; });
  }
}

function onAllFinished() {
  const p = raceState.player;
  const totalMs = p.finishTimeMs;
  const position = raceState.results.find(r => r.isPlayer).position;
  const points = pointsForPosition(position);
  sound.stopRaceSound();
  TELEGRAM.haptic('heavy');
  UI.showResult({
    position,
    totalTimeMs: totalMs,
    bestLapMs: raceState.bestLapMs,
    points,
    results: raceState.results,
    leaderboardRows: [],
  });
  submitResult(position, totalMs, points);
}

async function submitResult(position, totalMs, points) {
  const user = TELEGRAM.user || { id: 0, username: 'guest', first_name: 'Guest' };
  let leaderboardRows = [];
  try {
    if (raceState.sessionId && TELEGRAM.initData) {
      const res = await API.finishSession({
        sessionId: raceState.sessionId,
        initData: TELEGRAM.initData,
        position,
        totalTimeMs: totalMs,
        bestLapMs: raceState.bestLapMs,
        lapTimes: raceState.lapTimes,
      });
      const ptsEl = document.getElementById('res-points');
      if (ptsEl && typeof res.points === 'number') ptsEl.textContent = '+' + res.points + ' pts';
      leaderboardRows = (await API.getLeaderboard()).rows;
    } else {
      leaderboardRows = API.recordLocalResult(user, position, points);
    }
  } catch (e) {
    leaderboardRows = API.recordLocalResult(user, position, points);
  }
  UI.renderLeaderboard(leaderboardRows, 'res-leaderboard');
}

export const GAME = {
  createGame, startRace, createRaceState, stepRace,
  get state() { return raceState; },
  get track() { return track; },
};
if (typeof window !== 'undefined') window.F1_GAME = GAME;
