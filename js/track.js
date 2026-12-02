// Track: original fictional closed-loop Grand Prix circuit.
// Pure maths (no Three.js import) so the spline / progress / lap logic can
// be unit-tested in Node. The 3D meshes are built by buildCircuit(THREE,
// track) at the bottom of this file; the caller passes THREE in.
'use strict';
import {
  makeAsphaltTexture, makeAsphaltBumpTexture, makeGrassTexture,
  makeSkyTexture, makeHoardingTexture, makeFenceTexture,
} from './textures.js';

// Control points (x, z) in metres — straights, a hairpin, sweeping
// curves, left and right turns. Roughly 2.6 km per lap.
export const CONTROL_POINTS = [
  [0, -260], [180, -240], [320, -160], [360, -20], [300, 120],
  [340, 260], [180, 300], [40, 260], [-80, 300], [-240, 260],
  [-340, 140], [-360, 0], [-300, -140], [-180, -230],
];

const SAMPLES = 1400; // spline samples per lap

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (
    (2 * p1) + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

// Build the sampled centreline: points[], cumulative distance cum[], length.
export function buildTrack() {
  const pts = CONTROL_POINTS;
  const n = pts.length;
  const raw = [];
  const perSeg = Math.max(4, Math.floor(SAMPLES / n));
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg;
      raw.push({ x: catmullRom(p0[0], p1[0], p2[0], p3[0], t), z: catmullRom(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  // Cumulative distance.
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const length = cum[raw.length];
  // Tangent angle + curvature at each sample (smoothed over neighbours).
  const count = raw.length;
  const angles = new Array(count);
  for (let i = 0; i < count; i++) {
    const a = raw[(i - 2 + count) % count], b = raw[(i + 2) % count];
    angles[i] = Math.atan2(b.x - a.x, b.z - a.z); // heading, 0 = +Z
  }
  const curvature = new Array(count);
  for (let i = 0; i < count; i++) {
    let d = angles[(i + 3) % count] - angles[(i - 3 + count) % count];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const ds = cum[Math.min(i + 3, count)] - cum[Math.max(i - 3, 0)] || 1;
    curvature[i] = d / ds; // rad per metre; + = turning left (heading grows)
  }
  const track = {
    points: raw, cum, length, angles, curvature,
    checkpoint: length * 0.5,
    wrap(s) { let v = s % length; if (v < 0) v += length; return v; },
    // Index of the sample at distance s (wrapped).
    indexAt(s) {
      const w = this.wrap(s);
      let lo = 0, hi = cum.length - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] <= w) lo = mid + 1; else hi = mid; }
      return Math.max(0, lo - 1);
    },
    // Interpolated centreline point + tangent + curvature at distance s.
    getPointAt(s) {
      const i = this.indexAt(s);
      const j = (i + 1) % raw.length;
      const segLen = (cum[i + 1] - cum[i]) || 1;
      const t = Math.min(1, Math.max(0, (this.wrap(s) - cum[i]) / segLen));
      const x = raw[i].x + (raw[j].x - raw[i].x) * t;
      const z = raw[i].z + (raw[j].z - raw[i].z) * t;
      const tx = Math.sin(angles[i]), tz = Math.cos(angles[i]);
      // Right-hand normal (car's right when facing the tangent):
      // right = cross(tangent, up) = (-tz, tx) in (x, z).
      return { x, z, tx, tz, nx: -tz, nz: tx, angle: angles[i], curvature: curvature[i] };
    },
    // World position of a car at distance s with lateral offset lat (m,
    // + = to the car's right of the centreline).
    positionAt(s, lat) {
      const p = this.getPointAt(s);
      return { x: p.x + p.nx * lat, z: p.z + p.nz * lat, y: 0, ...p };
    },
    curvatureAt(s) { return this.getPointAt(s).curvature; },
    // Max speed (m/s) a car can carry through the corner at s.
    cornerSpeedAt(s, grip) {
      const k = Math.abs(this.curvatureAt(s));
      if (k < 1e-5) return Infinity;
      return Math.sqrt(grip / k);
    },
  };
  return track;
}

// ---- 3D circuit construction (caller passes THREE) ----

function asphaltTexture(THREE) {
  // Dark worn asphalt with tyre-mark racing lines and white edge lines.
  // No centre line — F1 circuits have none.
  return makeAsphaltTexture(THREE);
}

function checkerTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 32;
  const g = c.getContext('2d');
  for (let r = 0; r < 2; r++) for (let col = 0; col < 8; col++) {
    g.fillStyle = (r + col) % 2 ? '#111' : '#fff';
    g.fillRect(col * 16, r * 16, 16, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyTexture(THREE) {
  // Sunset gradient + cloud bands + low sun glow (see textures.js).
  return makeSkyTexture(THREE);
}

// Build all static circuit meshes. Returns { group, startGrid } where
// startGrid is an array of { s, lat } grid slots (player last, at the back).
export function buildCircuit(THREE, track) {
  const group = new THREE.Group();
  const HALF = 6; // road half-width (m)
  const step = 4; // ribbon sample stride (samples are ~1.9 m apart)
  const idx = [];
  for (let i = 0; i < track.points.length; i += step) idx.push(i);
  const N = idx.length;

  // --- Ground (textured grass) ---
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(950, 48),
    new THREE.MeshStandardMaterial({ map: makeGrassTexture(THREE), roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true;
  group.add(ground);

  // --- Sky dome (sunset gradient + clouds) + fog handled by the scene ---
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(880, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(THREE), side: THREE.BackSide, fog: false })
  );
  group.add(sky);
  // Low sun disc + wide glow, low on the horizon like the references.
  const sunGlow = new THREE.Mesh(
    new THREE.CircleGeometry(120, 32),
    new THREE.MeshBasicMaterial({ color: 0xff9a3d, transparent: true, opacity: 0.35, fog: false })
  );
  sunGlow.position.set(-420, 95, -620); sunGlow.lookAt(0, 40, 0);
  group.add(sunGlow);
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(48, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff3d0, fog: false })
  );
  sun.position.set(-420, 95, -620); sun.lookAt(0, 40, 0);
  group.add(sun);
  // Distant hills / mountains silhouette ring (hazy purple, like REF 3).
  // Broad and low (h 25-50, w 160-260): the old tall narrow cones
  // (h 45-90, w 90-150) read as flat paper pyramids on the horizon.
  const hillMat = new THREE.MeshBasicMaterial({ color: 0x6b4a68, fog: true });
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const r = 830 + ((i * 37) % 70);
    const h = 25 + ((i * 53) % 25);
    const w = 160 + ((i * 29) % 100);
    const hill = new THREE.Mesh(new THREE.ConeGeometry(w / 2, h, 7), hillMat);
    hill.position.set(Math.cos(a) * r, h / 2 - 6, Math.sin(a) * r);
    hill.rotation.y = a;
    group.add(hill);
  }

  // --- Road ribbon ---
  const pos = [], uv = [], norm = [], indices = [];
  for (let k = 0; k <= N; k++) {
    const i = idx[k % N];
    const p = track.getPointAt(track.cum[i]);
    pos.push(p.x - p.nx * HALF, 0, p.z - p.nz * HALF, p.x + p.nx * HALF, 0, p.z + p.nz * HALF);
    norm.push(0, 1, 0, 0, 1, 0);
    const u = track.cum[i] / 24;
    uv.push(u, 0, u, 1);
    if (k < N) {
      const a = k * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  roadGeo.setIndex(indices);
  const roadTex = asphaltTexture(THREE);
  const road = new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial({
    map: roadTex, bumpMap: makeAsphaltBumpTexture(THREE), bumpScale: 0.6,
    roughness: 0.88, metalness: 0.05, envMapIntensity: 0.5,
  }));
  road.receiveShadow = true;
  group.add(road);

  // --- Green runoff ribbon under the road edges (visible beyond the
  // asphalt, like the references) ---
  {
    const gpos = [], guv = [], gind = [];
    for (let k = 0; k <= N; k++) {
      const i = idx[k % N];
      const p = track.getPointAt(track.cum[i]);
      gpos.push(p.x - p.nx * 9.5, -0.02, p.z - p.nz * 9.5, p.x + p.nx * 9.5, -0.02, p.z + p.nz * 9.5);
      guv.push(0, 0, 1, 0);
      if (k < N) { const a = k * 2; gind.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3));
    gg.setAttribute('uv', new THREE.Float32BufferAttribute(guv, 2));
    gg.setIndex(gind);
    gg.computeVertexNormals();
    const runoff = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ color: 0x4d8f33, roughness: 1 }));
    runoff.receiveShadow = true;
    group.add(runoff);
  }

  // --- Barriers: continuous low walls both sides (ribbon strips) ---
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.8 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.8 });
  for (const side of [-1, 1]) {
    const wpos = [], wind = [];
    for (let k = 0; k <= N; k++) {
      const i = idx[k % N];
      const p = track.getPointAt(track.cum[i]);
      const ox = p.nx * HALF * side, oz = p.nz * HALF * side;
      const wx = p.x + ox * 1.12, wz = p.z + oz * 1.12;
      wpos.push(wx, 0, wz, wx, 0.9, wz);
      wind.push(0, 0, 1, 0, 0, 1);
      if (k < N) { const a = k * 2; wind.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
    wg.setIndex(wind);
    wg.computeVertexNormals();
    const wall = new THREE.Mesh(wg, side < 0 ? wallMat : redMat);
    group.add(wall);
  }
  // --- Catch fencing above the walls (semi-transparent grid) ---
  {
    const fenceTex = makeFenceTexture(THREE);
    const fenceMat = new THREE.MeshBasicMaterial({
      map: fenceTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
    });
    for (const side of [-1, 1]) {
      const fpos = [], find = [];
      for (let k = 0; k <= N; k++) {
        const i = idx[k % N];
        const p = track.getPointAt(track.cum[i]);
        const wx = p.x + p.nx * HALF * side * 1.12, wz = p.z + p.nz * HALF * side * 1.12;
        fpos.push(wx, 0.9, wz, wx, 3.4, wz);
        if (k < N) { const a = k * 2; find.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3));
      fg.setIndex(find);
      fg.computeVertexNormals();
      group.add(new THREE.Mesh(fg, fenceMat));
    }
  }
  // --- Trackside hoardings: "F1 RACING" boards along the start straight ---
  {
    const hoardTex = makeHoardingTexture(THREE, 'F1 RACING');
    const hoardMat = new THREE.MeshStandardMaterial({ map: hoardTex, roughness: 0.7 });
    const hoardGeo = new THREE.BoxGeometry(16, 1.1, 0.15);
    for (let s = 60; s < 560; s += 34) {
      for (const side of [-1, 1]) {
        const p = track.getPointAt(s);
        const b = new THREE.Mesh(hoardGeo, hoardMat);
        b.position.set(p.x + p.nx * 8.6 * side, 0.55, p.z + p.nz * 8.6 * side);
        b.rotation.y = p.angle + Math.PI / 2;
        group.add(b);
      }
    }
  }
  // --- Floodlight poles (as in the references) ---
  {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2c2f36, roughness: 0.7, metalness: 0.5 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xfff2c8, emissiveIntensity: 1.6 });
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.18, 14, 6);
    const headGeo = new THREE.BoxGeometry(2.4, 0.9, 0.3);
    for (let s = 100; s < track.length; s += 320) {
      const p = track.getPointAt(s);
      const side = (Math.floor(s / 320) % 2 === 0) ? 1 : -1;
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(p.x + p.nx * 16 * side, 7, p.z + p.nz * 16 * side);
      group.add(pole);
      const head = new THREE.Mesh(headGeo, lampMat);
      head.position.set(p.x + p.nx * 16 * side, 14, p.z + p.nz * 16 * side);
      head.rotation.y = p.angle;
      group.add(head);
    }
  }

  // --- Red/white curbs at corners (instanced boxes) ---
  const curbGeo = new THREE.BoxGeometry(1.4, 0.12, 3.2);
  const curbRed = new THREE.InstancedMesh(curbGeo, new THREE.MeshStandardMaterial({ color: 0xd21f2b, roughness: 0.9 }), 400);
  const curbWhite = new THREE.InstancedMesh(curbGeo, new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.9 }), 400);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let ri = 0, wi = 0;
  for (let k = 0; k < N; k++) {
    const i = idx[k];
    const curv = track.curvature[i];
    if (Math.abs(curv) < 0.0035) continue; // straights get no curbs
    const p = track.getPointAt(track.cum[i]);
    const side = curv > 0 ? 1 : -1; // outside of the corner
    const x = p.x + p.nx * HALF * side, z = p.z + p.nz * HALF * side;
    q.setFromAxisAngle(up, p.angle);
    m4.compose(new THREE.Vector3(x, 0.06, z), q, new THREE.Vector3(1, 1, 1));
    if ((k >> 1) % 2 === 0) { if (ri < 400) curbRed.setMatrixAt(ri++, m4); }
    else if (wi < 400) curbWhite.setMatrixAt(wi++, m4);
  }
  curbRed.count = ri; curbWhite.count = wi;
  group.add(curbRed, curbWhite);

  // --- Start/finish checkered line ---
  const p0 = track.getPointAt(0);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(HALF * 2, 3.5),
    new THREE.MeshStandardMaterial({ map: checkerTexture(THREE), roughness: 0.9 })
  );
  line.rotation.x = -Math.PI / 2; line.rotation.z = -p0.angle;
  line.position.set(p0.x, 0.02, p0.z);
  group.add(line);

  // --- Grandstands: tiered boxes + crowd dots (instanced) ---
  const standMat = new THREE.MeshStandardMaterial({ color: 0x8a8f98, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.7 });
  const crowdGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const crowd = new THREE.InstancedMesh(crowdGeo, crowdMat, 900);
  const crowdColors = [0xffd166, 0xef476f, 0x06d6a0, 0x118ab2, 0xffffff, 0xff8700];
  let ci = 0;
  const standSpots = [120, 620, 1150, 1650, 2050, 2400]; // distances along track
  for (const s of standSpots) {
    const p = track.getPointAt(s % track.length);
    const side = (Math.floor(s / 500) % 2 === 0) ? 1 : -1;
    const bx = p.x + p.nx * 20 * side, bz = p.z + p.nz * 20 * side;
    const stand = new THREE.Group();
    for (let tier = 0; tier < 3; tier++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(26, 1.6, 3.2), standMat);
      box.position.set(0, 0.8 + tier * 1.6, -tier * 2.6);
      stand.add(box);
      for (let d = 0; d < 26 && ci < 900; d++) {
        const col = new THREE.Color(crowdColors[(d + tier * 7 + ci) % crowdColors.length]);
        crowd.setColorAt(ci, col);
        m4.compose(new THREE.Vector3(0, 0, 0), q.identity(), new THREE.Vector3(1, 1, 1));
        // Position in stand-local space, converted below via stand matrix.
        crowd.setMatrixAt(ci, new THREE.Matrix4().makeTranslation(
          -12 + d + (Math.random() - 0.5) * 0.4, 1.9 + tier * 1.6, -tier * 2.6));
        ci++;
      }
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(27, 0.4, 10), roofMat);
    roof.position.set(0, 6.4, -3.4);
    stand.add(roof);
    stand.position.set(bx, 0, bz);
    stand.rotation.y = p.angle;
    stand.updateMatrixWorld(true);
    // Bake crowd dots into world space.
    for (let k = 0; k < ci; k++) { /* positions already local; re-bake below */ }
    group.add(stand);
  }
  // Re-bake crowd instance matrices into world space per stand.
  {
    let k = 0;
    const tmp = new THREE.Matrix4();
    for (const s of standSpots) {
      const p = track.getPointAt(s % track.length);
      const side = (Math.floor(s / 500) % 2 === 0) ? 1 : -1;
      const bx = p.x + p.nx * 20 * side, bz = p.z + p.nz * 20 * side;
      const rot = new THREE.Matrix4().makeRotationY(p.angle);
      const trans = new THREE.Matrix4().makeTranslation(bx, 0, bz);
      const standMat4 = trans.multiply(rot);
      for (let tier = 0; tier < 3; tier++) {
        for (let d = 0; d < 26 && k < ci; d++) {
          tmp.makeTranslation(-12 + d, 1.9 + tier * 1.6, -tier * 2.6);
          const world = standMat4.clone().multiply(tmp);
          crowd.setMatrixAt(k, world);
          k++;
        }
      }
    }
    crowd.count = k;
    crowd.instanceMatrix.needsUpdate = true;
    if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  }
  group.add(crowd);

  // --- Trees: instanced trunks + canopies ---
  const treeSpots = [];
  for (let k = 0; k < N; k += 3) {
    const i = idx[k];
    const p = track.getPointAt(track.cum[i]);
    const side = (k % 2 === 0) ? 1 : -1;
    const off = 13 + (k * 7 % 17);
    treeSpots.push({ x: p.x + p.nx * off * side, z: p.z + p.nz * off * side });
  }
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.28, 2.2, 6),
    new THREE.MeshStandardMaterial({ color: 0x6d4c41, roughness: 1 }), treeSpots.length);
  const canopy = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.6, 0),
    new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 1 }), treeSpots.length);
  treeSpots.forEach((t, i) => {
    m4.makeTranslation(t.x, 1.1, t.z); trunk.setMatrixAt(i, m4);
    m4.makeTranslation(t.x, 3.1, t.z); canopy.setMatrixAt(i, m4);
  });
  group.add(trunk, canopy);

  // --- Pit / main building near the start straight + control tower ---
  {
    const p = track.getPointAt(210);
    const side = 1;
    const bx = p.x + p.nx * 34 * side, bz = p.z + p.nz * 34 * side;
    const bMat = new THREE.MeshStandardMaterial({ color: 0xd8d5cc, roughness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x2a3a4a, roughness: 0.1, metalness: 0.8, envMapIntensity: 1.6,
      emissive: 0xff9a3d, emissiveIntensity: 0.25,
    });
    const main = new THREE.Mesh(new THREE.BoxGeometry(46, 11, 14), bMat);
    main.position.set(bx, 5.5, bz);
    main.rotation.y = p.angle;
    group.add(main);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(46.4, 2.2, 14.4), glassMat);
    glass.position.set(bx, 8.6, bz);
    glass.rotation.y = p.angle;
    group.add(glass);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(48, 0.8, 16),
      new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.6 }));
    roof.position.set(bx, 11.4, bz);
    roof.rotation.y = p.angle;
    group.add(roof);
    // Control tower with glass cabin.
    const tower = new THREE.Mesh(new THREE.BoxGeometry(6, 20, 6),
      new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.85 }));
    tower.position.set(bx + 30, 10, bz - 6);
    group.add(tower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(8, 3.4, 8), glassMat);
    cabin.position.set(bx + 30, 21, bz - 6);
    group.add(cabin);
    // Two smaller trackside buildings.
    const bMat2 = new THREE.MeshStandardMaterial({ color: 0x51402e, roughness: 0.85 });
    for (const [s, off, w, h, d] of [[420, -28, 18, 10, 12], [900, 26, 12, 6, 9]]) {
      const q = track.getPointAt(s);
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bMat2);
      b.position.set(q.x + q.nx * off, h / 2, q.z + q.nz * off);
      b.rotation.y = q.angle;
      group.add(b);
    }
  }

  // Starting grid: 8 slots, staggered 2-wide, behind the line.
  const startGrid = [];
  for (let row = 0; row < 4; row++) {
    startGrid.push({ s: -14 - row * 9, lat: -3 });
    startGrid.push({ s: -18 - row * 9, lat: 3 });
  }
  return { group, startGrid };
}

if (typeof window !== 'undefined') {
  window.F1_TRACK_BUILD = buildTrack;
}
