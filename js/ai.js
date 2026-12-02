// AI drivers — pure maths, no DOM / Three.js.
// Each AI follows the spline racing line with a lateral offset, targets a
// speed set by the curvature ahead (slow in corners, fast on straights),
// overtakes slower cars ahead, defends when the player is close behind,
// and competes (and collides) with the other AI cars.
'use strict';
import { CONFIG } from './config.js';
import { advanceLap, checkCheckpoint, clamp } from './physics.js';

// One AI step. car fields mirror the player car (see physics.js).
// others: all cars (for overtake/defend checks). player: the player car.
// nowMs: race clock. Returns { lapCompleted }.
export function stepAI(car, dt, track, others, player, nowMs) {
  const ev = { lapCompleted: false };
  if (car.finished) {
    // Finished AI cruise on the edge of the road, out of the racing line.
    car.speed += (CONFIG.AI_CRUISE_MS - car.speed) * Math.min(1, dt * 1.5);
    car.lat += ((car.cruiseLat || 4.2) - car.lat) * Math.min(1, dt * 0.8);
    car.latVel = 0;
  } else {
    // Target speed: corner speed ahead (look 45 m forward) capped by the
    // car's own top speed.
    const ahead = track.getPointAt(car.s + 45);
    const cornerSpeed = Math.abs(ahead.curvature) < 1e-5
      ? Infinity
      : Math.sqrt(CONFIG.GRIP_LAT_MS2 / Math.abs(ahead.curvature));
    let target = Math.min(CONFIG.MAX_SPEED_MS * car.speedFactor * car.damage, cornerSpeed * 0.98);
    // Racing line: base offset + gentle weave.
    let targetLat = car.baseOffset + Math.sin(nowMs / 1000 * 0.35 + car.weavePhase) * 0.35;

    // Overtaking: a slower car within 30 m ahead on a similar line ->
    // move to the other side and carry a little extra speed.
    let carAhead = null;
    for (const o of others) {
      if (o === car || o.finished) continue;
      const ds = o.s - car.s;
      if (ds > 2 && ds < 30 && Math.abs(o.lat - car.lat) < 3) {
        if (!carAhead || o.s < carAhead.s) carAhead = o;
      }
    }
    if (carAhead && carAhead.speed < car.speed + 2) {
      targetLat = clamp(carAhead.lat + (carAhead.lat >= 0 ? -3.4 : 3.4), -4.5, 4.5);
      target = Math.min(target * 1.06, CONFIG.MAX_SPEED_MS * car.speedFactor);
    }
    // Defending: the player close behind -> hold the centre line.
    if (player && !player.finished) {
      const behind = car.s - player.s;
      if (behind > 0 && behind < 14 && Math.abs(player.lat - car.lat) < 3.5) {
        targetLat = car.lat * 0.4; // drift towards the centre, blocking
      }
    }
    // Lateral movement towards the target line.
    const latErr = targetLat - car.lat;
    car.latVel = clamp(latErr * 1.6, -3.5, 3.5);
    car.lat += car.latVel * dt;
    car.lat = clamp(car.lat, -5.2, 5.2);
    // Longitudinal: accelerate towards target, brake harder than accelerate.
    if (car.speed < target) car.speed = Math.min(target, car.speed + 15 * dt);
    else car.speed = Math.max(target, car.speed - 32 * dt);
    // AI cars stay on the road: no off-track penalty needed.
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
