// Cars: player + 7 AI opponents.
// Pure definitions + state factories (testable in Node), plus the 3D car
// factory.
//
// PRIMARY (v3 graphics): the free "Formula Racer" GLB by vinish.dev
// (CC BY 4.0, https://vinish.dev/free-3d-models/racing) — a real
// open-wheel single-seater with halo, wings, sidepods and slick tyres.
// Its Wheel_FL/FR/RL/RR and Steering_Wheel are separate named nodes, so
// wheel spin and front-wheel steering keep working. Each livery recolours
// the model's Paint_Red / Paint_White materials with clearcoat physical
// materials (generic colours only — no real team liveries or trademarks).
//
// FALLBACK: if the GLB cannot load, a detailed procedural F1 car is built
// instead (never the old plain-box car). The game never shows a missing car.
'use strict';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { pointsForPosition } from './physics.js';
import { makeCarbonTexture } from './textures.js';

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

// ---------------------------------------------------------------- GLB car

let templatePromise = null;
export function loadCarTemplate() {
  if (!templatePromise) {
    templatePromise = new GLTFLoader()
      .loadAsync('assets/models/formula-racer.glb')
      .then(gltf => gltf.scene);
  }
  return templatePromise;
}

const paintCache = new Map();
function clearcoatPaint(THREE, color, accent) {
  const key = color + ':' + accent;
  if (!paintCache.has(key)) {
    paintCache.set(key, {
      paint: new THREE.MeshPhysicalMaterial({
        color, metalness: 0.55, roughness: 0.22,
        clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.4,
      }),
      trim: new THREE.MeshPhysicalMaterial({
        color: accent, metalness: 0.4, roughness: 0.3,
        clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 1.0,
      }),
    });
  }
  return paintCache.get(key);
}

// Clone the GLB template into a drivable car.
// The model faces +Z; the game drives towards -Z, so the clone lives in
// an inner group rotated PI. Returns the outer group (game-oriented).
// userData: wheels (4 nodes), steerGroups (2 front groups),
// steeringWheel (node or null), spinSign (-1: parent flip reverses spin).
export function createF1CarFromTemplate(THREE, template, def, isPlayer) {
  const outer = new THREE.Group();
  const inner = new THREE.Group();
  inner.rotation.y = Math.PI;
  outer.add(inner);
  const clone = template.clone(true);
  inner.add(clone);
  const paints = clearcoatPaint(THREE, def.color, def.accent);
  clone.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const replaced = mats.map(m => {
      if (!m) return m;
      if (m.name === 'Paint_Red') return paints.paint;
      if (m.name === 'Paint_White') return paints.trim;
      // The GLB tyre rubber is near-black (0x0a0a0a): from the cockpit
      // the front slicks vanished into the dark tub. Lighten slightly.
      // (Materials are shared with the template, so this applies once
      // for every car — the assignment above is per-clone, this is not.)
      if (m.name === 'Tyre') { m.color.set(0x1e1e20); m.roughness = 0.85; m.envMapIntensity = 0.7; }
      else if (m.envMapIntensity !== undefined) m.envMapIntensity = 1.1;
      return m;
    });
    o.material = Array.isArray(o.material) ? replaced : replaced[0];
  });
  // Front wheels: wrap each in a steer group (vinish.dev's own advice)
  // so they can yaw with steering while the wheel itself spins.
  const steerGroups = [];
  for (const name of ['Wheel_FL', 'Wheel_FR']) {
    const wheel = clone.getObjectByName(name);
    if (!wheel || !wheel.parent) continue;
    const g = new THREE.Group();
    g.position.copy(wheel.position);
    wheel.parent.add(g);
    g.add(wheel);
    wheel.position.set(0, 0, 0);
    steerGroups.push(g);
  }
  const wheels = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR']
    .map(n => clone.getObjectByName(n)).filter(Boolean);
  // Light sidewall ring on each wheel's inboard face — from the cockpit
  // the front slicks are black-on-black without it (no brand marks, just
  // a plain silver ring). Static ring on the wheel's holder: it stays put
  // while the tyre spins inside it, and yaws with the steer group.
  const ringMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.5, metalness: 0.3, envMapIntensity: 0.8 });
  const ringGeo = new THREE.TorusGeometry(0.30, 0.014, 8, 28);
  for (const w of wheels) {
    const holder = steerGroups.find(g => g.children.includes(w)) || w.parent;
    if (!holder) continue;
    const holderX = holder === w.parent ? w.position.x : holder.position.x;
    const inboard = -Math.sign(holderX || 1) * 0.20;
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.y = Math.PI / 2; // torus axis -> wheel axle (local X)
    if (holder === w.parent) ring.position.set(w.position.x + inboard, w.position.y, w.position.z);
    else ring.position.set(inboard, 0, 0);
    holder.add(ring);
  }
  const steeringWheel = clone.getObjectByName('Steering_Wheel') || null;
  // The player gets the detailed cockpit steering wheel instead; the
  // GLB's own wheel would z-fight with it.
  if (isPlayer && steeringWheel) steeringWheel.visible = false;
  outer.userData.wheels = wheels;
  outer.userData.steerGroups = steerGroups;
  outer.userData.steeringWheel = steeringWheel;
  outer.userData.spinSign = -1;
  outer.userData.isGLB = true;
  outer.userData.def = def;
  return outer;
}

// ------------------------------------------------------- procedural fallback

const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}
const matCache = new Map();
function mat(THREE, key, color, opts) {
  const k = key + ':' + color;
  if (!matCache.has(k)) {
    matCache.set(k, new THREE.MeshPhysicalMaterial(Object.assign(
      { color, roughness: 0.35, metalness: 0.5, clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 1.2 },
      opts || {})));
  }
  return matCache.get(k);
}

// Detailed procedural F1 car — used only if the GLB fails to load.
// Curved nose (lathe), sculpted sidepods, multi-element wings, torus
// halo, slick tyres with sidewall rings, suspension arms.
export function createF1Car(THREE, def) {
  const group = new THREE.Group();
  const carbonTex = makeCarbonTexture(THREE);
  const main = mat(THREE, 'main', def.color);
  const dark = mat(THREE, 'dark', 0x14161c, { roughness: 0.6, metalness: 0.2, clearcoat: 0.2 });
  const accent = mat(THREE, 'accent', def.accent, { roughness: 0.35, metalness: 0.5 });
  const tyre = mat(THREE, 'tyre', 0x0a0a0a, { roughness: 0.95, metalness: 0, clearcoat: 0 });
  const carbon = new THREE.MeshStandardMaterial({ map: carbonTex, roughness: 0.5, metalness: 0.55, envMapIntensity: 1.0 });

  function add(mesh, x, y, z) { mesh.position.set(x, y, z); mesh.castShadow = true; group.add(mesh); return mesh; }

  add(new THREE.Mesh(geo('floor', () => new THREE.BoxGeometry(1.9, 0.08, 5.2)), carbon), 0, 0.14, 0);
  add(new THREE.Mesh(geo('chassis', () => new THREE.BoxGeometry(0.72, 0.38, 2.7)), main), 0, 0.48, 0.25);
  add(new THREE.Mesh(geo('cover', () => new THREE.BoxGeometry(0.5, 0.3, 1.6)), main), 0, 0.62, 1.15);
  add(new THREE.Mesh(geo('fin', () => new THREE.BoxGeometry(0.05, 0.42, 1.3)), accent), 0, 0.85, 1.35);
  // Curved nose: lathe profile, tapered towards the front.
  const nosePts = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    nosePts.push(new THREE.Vector2(0.26 - 0.19 * t * t, t * 1.7));
  }
  const nose = new THREE.Mesh(geo('nose', () => new THREE.LatheGeometry(nosePts, 12)), main);
  nose.rotation.x = -Math.PI / 2;
  add(nose, 0, 0.42, -2.7);
  // Front wing: main plane + flap + endplates.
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
  // Sculpted sidepods (tapered boxes) + intakes.
  for (const s of [-1, 1]) {
    const pod = add(new THREE.Mesh(geo('pod', () => new THREE.BoxGeometry(0.48, 0.38, 1.7)), main), s * 0.58, 0.42, 0.35);
    pod.rotation.y = s * 0.06;
    add(new THREE.Mesh(geo('intake', () => new THREE.BoxGeometry(0.3, 0.16, 0.1)), dark), s * 0.58, 0.5, -0.5);
  }
  // Cockpit opening + helmet + halo (torus arc).
  add(new THREE.Mesh(geo('cockpit', () => new THREE.BoxGeometry(0.52, 0.14, 0.95)), dark), 0, 0.66, 0.15);
  add(new THREE.Mesh(geo('helmet', () => new THREE.SphereGeometry(0.17, 16, 12)), accent), 0, 0.72, 0.35);
  const halo = new THREE.Mesh(geo('halo', () => new THREE.TorusGeometry(0.34, 0.045, 8, 20, Math.PI)), carbon);
  halo.rotation.set(-Math.PI / 2 + 0.35, Math.PI, 0);
  add(halo, 0, 0.72, 0.1);
  // Mirrors on stalks.
  add(new THREE.Mesh(geo('mirror', () => new THREE.BoxGeometry(0.16, 0.08, 0.1)), dark), -0.52, 0.72, -0.45);
  add(new THREE.Mesh(geo('mirror2', () => new THREE.BoxGeometry(0.16, 0.08, 0.1)), dark), 0.52, 0.72, -0.45);
  // Suspension arms.
  for (const [sx, sz] of [[-1, -1.75], [1, -1.75], [-1, 1.65], [1, 1.65]]) {
    const arm = new THREE.Mesh(geo('arm', () => new THREE.BoxGeometry(0.5, 0.05, 0.12)), carbon);
    add(arm, sx * 0.55, 0.32, sz);
    arm.rotation.z = sx * 0.35;
  }
  // Wheels: slick tyre + coloured hub + sidewall ring.
  const wheels = [];
  const wheelGeo = geo('wheel', () => new THREE.CylinderGeometry(0.36, 0.36, 0.42, 20));
  const hubGeo = geo('hub', () => new THREE.CylinderGeometry(0.19, 0.19, 0.44, 12));
  const ringGeo = geo('ring', () => new THREE.TorusGeometry(0.3, 0.02, 6, 24));
  for (const [x, z] of [[-0.88, -1.75], [0.88, -1.75], [-0.88, 1.65], [0.88, 1.65]]) {
    const w = new THREE.Group();
    const tyreMesh = new THREE.Mesh(wheelGeo, tyre);
    tyreMesh.rotation.z = Math.PI / 2;
    const hub = new THREE.Mesh(hubGeo, accent);
    hub.rotation.z = Math.PI / 2;
    const ring = new THREE.Mesh(ringGeo, accent);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = x < 0 ? -0.22 : 0.22;
    tyreMesh.castShadow = true;
    w.add(tyreMesh, hub, ring);
    w.position.set(x, 0.36, z);
    group.add(w);
    wheels.push(w);
  }
  add(new THREE.Mesh(geo('tcam', () => new THREE.BoxGeometry(0.16, 0.08, 0.12)), dark), 0, 0.82, -0.15);
  add(new THREE.Mesh(geo('ant', () => new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6)), dark), 0.2, 0.95, 0.6);

  group.userData.wheels = wheels;
  group.userData.steerGroups = [];
  group.userData.steeringWheel = null;
  group.userData.spinSign = 1;
  group.userData.isGLB = false;
  group.userData.def = def;
  return group;
}
