// Physics + race rules — pure maths, no DOM / Three.js.
// Shared by the browser game loop and the headless Node test.
'use strict';
import { CONFIG } from './config.js';

export const POINTS_TABLE = CONFIG.POINTS;

export function pointsForPosition(pos) {
  return POINTS_TABLE[pos] || 20;
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Lap detection with a mid-track checkpoint: crossing the start/finish
// line only counts when the car passed the checkpoint since the last
// crossing, so shortcuts / duplicate crossings cannot create a lap.
// car: { lap, checkpointPassed, finished, ... } — mutated in place.
// Returns true when a lap was completed by this crossing.
export function advanceLap(car, prevWrapped, newWrapped, trackLength, checkpoint) {
  // Wrapped around the start/finish line: prev near the end of the lap,
  // new near the start (prev > new with prev in the second half and new
  // in the first half). A plain prev > new is not enough — going
  // backwards across mid-track would also satisfy it.
  const crossed = prevWrapped > newWrapped && prevWrapped > trackLength / 2 && newWrapped < trackLength / 2;
  if (!crossed) return false;
  if (!car.checkpointPassed) return false; // no checkpoint: not a real lap
  car.checkpointPassed = false;
  car.lap += 1;
  return true;
}

// Mark the checkpoint when the car passes the middle of the lap.
export function checkCheckpoint(car, wrapped, checkpoint) {
  // Checkpoint is a band so a fast car cannot jump over it in one step.
  if (!car.checkpointPassed && Math.abs(wrapped - checkpoint) < 12) car.checkpointPassed = true;
}

// One player physics step. car fields: s (unwrapped distance), lat (m),
// latVel, speed (m/s), steer (-1..1 smoothed), damage (0.6..1), lap,
// checkpointPassed, finished, finishTimeMs, totalDistance.
// input: { left, right, brake }. dt seconds. track: built track object.
// nowMs: race clock (ms since GO). Returns { lapCompleted }.
export function stepPlayer(car, input, dt, track, nowMs) {
  const ev = { lapCompleted: false };
  if (car.finished) {
    // Finished cars auto-cruise at moderate speed on the edge of the road
    // (out of the racing line) so the race continues visibly and they
    // do not block cars still racing.
    car.speed += (CONFIG.CRUISE_MS - car.speed) * Math.min(1, dt * 1.5);
    car.lat += ((car.cruiseLat || -4.2) - car.lat) * Math.min(1, dt * 0.8);
    car.latVel = 0;
  } else {
    const steerTarget = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    car.steer += (steerTarget - car.steer) * Math.min(1, dt * 8);
    const maxSpeed = CONFIG.MAX_SPEED_MS * car.damage;
    if (input.brake) {
      car.speed = Math.max(0, car.speed - (CONFIG.BRAKE_BASE_MS2 + car.speed * 0.12) * dt);
    } else if (car.speed < maxSpeed) {
      const taper = 1 - car.speed / (CONFIG.MAX_SPEED_MS * 1.15);
      car.speed = Math.min(maxSpeed, car.speed + CONFIG.ACCEL_MS2 * Math.max(0.25, taper) * dt);
    }
    const offTrack = Math.abs(car.lat) > CONFIG.ROAD_HALF_WIDTH - 0.2;
    if (offTrack && car.speed > CONFIG.OFFROAD_MAX_MS) {
      car.speed = Math.max(CONFIG.OFFROAD_MAX_MS, car.speed - 26 * dt);
    }
    // Cornering: curvature pushes the car outward (understeer). The
    // player must steer into the corner to hold the line.
    const p = track.getPointAt(car.s);
    const k = p.curvature;
    const latDemand = car.speed * car.speed * Math.abs(k); // m/s^2 outward
    const outward = -Math.sign(k); // +k = left turn -> pushed right (+lat)
    if (latDemand > CONFIG.GRIP_LAT_MS2) {
      // Too fast: wider line + speed scrub.
      car.latVel += outward * (latDemand - CONFIG.GRIP_LAT_MS2) * 0.35 * dt;
      car.speed = Math.max(0, car.speed - (latDemand - CONFIG.GRIP_LAT_MS2) * 0.12 * dt);
      car.scrubbing = true;
    } else {
      car.scrubbing = false;
    }
    car.latVel += outward * Math.min(latDemand, CONFIG.GRIP_LAT_MS2) * 0.12 * dt;
    // Steering moves the car laterally; effectiveness grows with speed.
    const steerRate = (5 + car.speed * 0.075) * (offTrack ? 0.55 : 1);
    car.latVel += car.steer * steerRate * 3.2 * dt;
    car.latVel *= Math.max(0, 1 - dt * 2.4); // tyre damping
    car.lat += car.latVel * dt;
    // Barrier: soft wall at |lat| = 9 m.
    if (car.lat < -9) { car.lat = -9; car.latVel = Math.abs(car.latVel) * 0.4; car.speed *= (1 - dt * 0.4); }
    if (car.lat > 9) { car.lat = 9; car.latVel = -Math.abs(car.latVel) * 0.4; car.speed *= (1 - dt * 0.4); }
  }
  const prevWrapped = track.wrap(car.s);
  car.s += car.speed * dt;
  car.totalDistance = car.s;
  const newWrapped = track.wrap(car.s);
  checkCheckpoint(car, newWrapped, track.checkpoint);
  if (!car.finished && advanceLap(car, prevWrapped, newWrapped, track.length, track.checkpoint)) {
    ev.lapCompleted = true;
    if (car.lap > CONFIG.TOTAL_LAPS) {
      car.finished = true;
      car.finishTimeMs = nowMs;
      car.lap = CONFIG.TOTAL_LAPS;
    }
  }
  return ev;
}

// Pairwise collision: player-AI and AI-AI. Cars closer than ~4.6 m along
// the track and ~1.9 m laterally bump apart, lose speed and take damage
// (damage factor recovers slowly, capped at 1). No pass-through.
// A per-car cooldown (0.7 s) stops one long contact from applying damage
// every frame — damage is charged once per impact, not per step.
export function collideCars(cars, dt) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      let ds = b.s - a.s;
      // Shortest wrapped distance is not needed: cars share the same
      // unwrapped lap count, so raw ds is correct while racing.
      const dlat = b.lat - a.lat;
      if (Math.abs(ds) < 4.6 && Math.abs(dlat) < 1.9) {
        const push = (dlat >= 0 ? 1 : -1) * 2.2 * dt;
        a.lat -= push; b.lat += push;
        a.lat = clamp(a.lat, -9, 9); b.lat = clamp(b.lat, -9, 9);
        if ((a.collideCd || 0) > 0 || (b.collideCd || 0) > 0) continue;
        const avg = (a.speed + b.speed) / 2;
        a.speed = Math.max(0, Math.min(a.speed, avg * 0.92));
        b.speed = Math.max(0, Math.min(b.speed, avg * 0.92));
        a.damage = Math.max(0.6, (a.damage || 1) * 0.88);
        b.damage = Math.max(0.6, (b.damage || 1) * 0.88);
        a.collided = true; b.collided = true;
        a.collideCd = 0.7; b.collideCd = 0.7;
      }
    }
  }
}

// Damage recovers slowly towards 1.
export function recoverDamage(car, dt) {
  car.damage = Math.min(1, (car.damage || 1) + dt * 0.05);
}

// Live position (1..8) by total distance travelled.
export function livePosition(cars, car) {
  const sorted = cars.slice().sort((a, b) => b.totalDistance - a.totalDistance);
  return sorted.indexOf(car) + 1;
}

// All-cars-finish: the race ends ONLY when every car has finished.
export function allFinished(cars) {
  return cars.length > 0 && cars.every(c => c.finished);
}

// Final results, ordered by actual finish time.
export function computeResults(cars) {
  const ordered = cars.slice().sort((a, b) => (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity));
  return ordered.map((c, i) => ({
    name: c.isPlayer ? 'YOU' : c.name,
    isPlayer: !!c.isPlayer,
    position: i + 1,
    totalTimeMs: c.finishTimeMs,
    points: pointsForPosition(i + 1),
  }));
}

export function gearFromSpeedKmh(kmh) {
  // 8 gears across 0..320 km/h.
  return clamp(Math.floor(kmh / 40) + 1, 1, 8);
}

export function rpmFromSpeedKmh(kmh, gear) {
  const inGear = (kmh - (gear - 1) * 40) / 40; // 0..1 inside the gear
  return Math.round(9000 + clamp(inGear, 0, 1) * 4500);
}
