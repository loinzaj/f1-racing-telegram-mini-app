// Cars: player + 7 AI opponents.
// Pure definitions + state factories (testable in Node), plus
// createF1Car(THREE, def) — a detailed F1-style car built from real
// Three.js primitives: chassis, nose cone, front/rear wings, 4 wheels,
// cockpit opening, halo, sidepods, floor, mirrors, helmet. No flat
// placeholder rectangles.
'use strict';
import { pointsForPosition } from './physics.js';

export { pointsForPosition };

export const AI_DEFS = [
  { name: 'VER', color: 0x1e3fae, accent: 0xffd166, speedFactor: 0.97, baseOffset: -2.2 },
  { name: 'LEC', color: 0xe10600, accent: 0xffffff, speedFactor: 0.95, baseOffset: 1.8 },
  { name: 'NOR', color: 0xff8000, accent: 0x111111, speedFactor: 0.94, baseOffset: 0.0 },
  { name: 'HAM', color: 0x00f5d0, accent: 0x111111, speedFactor: 0.92, baseOffset: -1.4 },
  { name: 'RUS', color: 0x00d2be, accent: 0x111111, speedFactor: 0.90, baseOffset: 2.2 },
  { name: 'PIA', color: 0xff8700, accent: 0x111111, speedFactor: 0.89, baseOffset: -0.6 },
  { name: 'ALO', color: 0x229971, accent: 0xffd166, speedFactor: 0.87, baseOffset: 1.0 },
];

export const PLAYER_DEF = { name: 'YOU', color: 0xe10600, accent: 0xffffff, speedFactor: 1.0, baseOffset: 0 };

function baseState(def, isPlayer) {
  return {
    isPlayer,
    name: def.name,
    color: def.color,
    accent: def.accent,
    speedFactor: def.speedFactor || 1,
    baseOffset: def.baseOffset || 0,
    s: 0, lat: 0, latVel: 0, speed: 0, steer: 0,
    lap: 1, checkpointPassed: false,
    finished: false, finishTimeMs: null,
    totalDistance: 0, damage: 1, scrubbing: false, collided: false,
    collideCd: 0, cruiseLat: isPlayer ? -4.2 : 4.2,
    weavePhase: Math.random() * Math.PI * 2,
  };
}

export function makePlayer() { return baseState(PLAYER_DEF, true); }
export function makeAI(def) { return baseState(def, false); }

// ---- 3D car factory (caller passes THREE) ----
// Forward is local -Z (camera looks down -Z): nose at -Z, rear wing +Z.
const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
const matCache = new Map();
function mat(THREE, key, color, opts) {
  const k = key + ':' + color;
  if (!matCache.has(k)) {
    matCache.set(k, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.45, metalness: 0.35 }, opts || {})));
  }
  return matCache.get(k);
}

export function createF1Car(THREE, def) {
  const group = new THREE.Group();
  const main = mat(THREE, 'main', def.color);
  const dark = mat(THREE, 'dark', 0x14161c, { roughness: 0.6, metalness: 0.2 });
  const accent = mat(THREE, 'accent', def.accent, { roughness: 0.4, metalness: 0.4 });
  const tyre = mat(THREE, 'tyre', 0x0a0a0a, { roughness: 0.95, metalness: 0 });
  const carbon = mat(THREE, 'carbon', 0x1c1e24, { roughness: 0.55, metalness: 0.5 });

  function add(mesh, x, y, z) { mesh.position.set(x, y, z); mesh.castShadow = true; group.add(mesh); return mesh; }

  // Floor + diffuser.
  add(new THREE.Mesh(geo('floor', () => new THREE.BoxGeometry(1.9, 0.08, 5.2)), carbon), 0, 0.14, 0);
  // Main chassis / monocoque.
  add(new THREE.Mesh(geo('chassis', () => new THREE.BoxGeometry(0.72, 0.38, 2.7)), main), 0, 0.48, 0.25);
  // Engine cover + shark fin.
  add(new THREE.Mesh(geo('cover', () => new THREE.BoxGeometry(0.5, 0.3, 1.6)), main), 0, 0.62, 1.15);
  add(new THREE.Mesh(geo('fin', () => new THREE.BoxGeometry(0.05, 0.42, 1.3)), accent), 0, 0.85, 1.35);
  // Nose cone (tapered cylinder, forward = -Z).
  const nose = new THREE.Mesh(geo('nose', () => new THREE.CylinderGeometry(0.07, 0.26, 1.7, 10)), main);
  nose.rotation.x = Math.PI / 2; nose.scale.set(1, 1, 1);
  add(nose, 0, 0.42, -1.85);
  // Front wing: wide main plane + flaps + endplates.
  add(new THREE.Mesh(geo('fwing', () => new THREE.BoxGeometry(2.0, 0.06, 0.55)), main), 0, 0.18, -2.62);
  add(new THREE.Mesh(geo('fwing2', () => new THREE.BoxGeometry(1.9, 0.05, 0.3)), dark), 0, 0.26, -2.5);
  add(new THREE.Mesh(geo('fwend', () => new THREE.BoxGeometry(0.06, 0.3, 0.6)), accent), -1.0, 0.3, -2.6);
  add(new THREE.Mesh(geo('fwend2', () => new THREE.BoxGeometry(0.06, 0.3, 0.6)), accent), 1.0, 0.3, -2.6);
  // Rear wing: main plane + top flap + endplates + beam.
  add(new THREE.Mesh(geo('rwing', () => new THREE.BoxGeometry(1.15, 0.07, 0.42)), main), 0, 0.92, 2.55);
  add(new THREE.Mesh(geo('rwing2', () => new THREE.BoxGeometry(1.15, 0.06, 0.3)), dark), 0, 1.08, 2.58);
  add(new THREE.Mesh(geo('rwend', () => new THREE.BoxGeometry(0.06, 0.5, 0.5)), accent), -0.58, 0.85, 2.55);
  add(new THREE.Mesh(geo('rwend2', () => new THREE.BoxGeometry(0.06, 0.5, 0.5)), accent), 0.58, 0.85, 2.55);
  add(new THREE.Mesh(geo('beam', () => new THREE.BoxGeometry(0.9, 0.05, 0.25)), dark), 0, 0.55, 2.5);
  // Sidepods + air intakes.
  add(new THREE.Mesh(geo('pod', () => new THREE.BoxGeometry(0.48, 0.38, 1.7)), main), -0.58, 0.42, 0.35);
  add(new THREE.Mesh(geo('pod2', () => new THREE.BoxGeometry(0.48, 0.38, 1.7)), main), 0.58, 0.42, 0.35);
  add(new THREE.Mesh(geo('intake', () => new THREE.BoxGeometry(0.3, 0.16, 0.1)), dark), -0.58, 0.5, -0.5);
  add(new THREE.Mesh(geo('intake2', () => new THREE.BoxGeometry(0.3, 0.16, 0.1)), dark), 0.58, 0.5, -0.5);
  // Cockpit opening (dark) + driver helmet + halo.
  add(new THREE.Mesh(geo('cockpit', () => new THREE.BoxGeometry(0.52, 0.14, 0.95)), dark), 0, 0.66, 0.15);
  const helmet = new THREE.Mesh(geo('helmet', () => new THREE.SphereGeometry(0.17, 16, 12)), accent);
  add(helmet, 0, 0.72, 0.35);
  const halo = new THREE.Mesh(geo('halo', () => new THREE.TorusGeometry(0.34, 0.04, 8, 20, Math.PI)), carbon);
  halo.rotation.x = 0; halo.rotation.z = 0; halo.rotation.y = 0;
  // Torus arc spans the top when rotated so its opening faces backwards.
  halo.rotation.set(0, 0, 0);
  halo.position.set(0, 0.72, 0.1);
  halo.rotation.x = -Math.PI / 2 + 0.35;
  halo.rotation.y = Math.PI;
  group.add(halo);
  // Mirrors on stalks.
  add(new THREE.Mesh(geo('mirror', () => new THREE.BoxGeometry(0.16, 0.08, 0.1)), dark), -0.52, 0.72, -0.45);
  add(new THREE.Mesh(geo('mirror2', () => new THREE.BoxGeometry(0.16, 0.08, 0.1)), dark), 0.52, 0.72, -0.45);
  // Suspension arms (thin angled boxes) front + rear.
  for (const [sx, sz] of [[-1, -1.75], [1, -1.75], [-1, 1.65], [1, 1.65]]) {
    const arm = new THREE.Mesh(geo('arm', () => new THREE.BoxGeometry(0.5, 0.05, 0.12)), carbon);
    add(arm, sx * 0.55, 0.32, sz);
    arm.rotation.z = sx * 0.35;
  }
  // Wheels: dark tyre cylinder + coloured hub. Axis along X.
  const wheels = [];
  const wheelGeo = geo('wheel', () => new THREE.CylinderGeometry(0.36, 0.36, 0.42, 20));
  const hubGeo = geo('hub', () => new THREE.CylinderGeometry(0.19, 0.19, 0.44, 12));
  for (const [x, z] of [[-0.88, -1.75], [0.88, -1.75], [-0.88, 1.65], [0.88, 1.65]]) {
    const w = new THREE.Group();
    const tyreMesh = new THREE.Mesh(wheelGeo, tyre);
    tyreMesh.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(hubGeo, accent);
    hub.rotation.z = Math.PI / 2;
    tyreMesh.castShadow = true;
    w.add(tyreMesh, hub);
    w.position.set(x, 0.36, z);
    group.add(w);
    wheels.push(w);
  }
  // T-cam on top of the airbox + antenna.
  add(new THREE.Mesh(geo('tcam', () => new THREE.BoxGeometry(0.16, 0.08, 0.12)), dark), 0, 0.82, -0.15);
  add(new THREE.Mesh(geo('ant', () => new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6)), dark), 0.2, 0.95, 0.6);

  group.userData.wheels = wheels;
  group.userData.def = def;
  return group;
}
