// Track: original fictional closed-loop Grand Prix circuit.
// Pure maths (no Three.js import) so the spline / progress / lap logic can
// be unit-tested in Node. The 3D meshes are built by buildCircuit(THREE,
// track) at the bottom of this file; the caller passes THREE in.
'use strict';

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
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#33333a'; g.fillRect(0, 0, 256, 256);
  // Asphalt noise.
  for (let i = 0; i < 2600; i++) {
    const v = 45 + Math.floor(Math.random() * 30);
    g.fillStyle = `rgb(${v},${v},${v + 6})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // Edge lines (white, at v edges) and dashed centre line.
  g.fillStyle = '#f2f2f2';
  g.fillRect(6, 0, 5, 256); g.fillRect(245, 0, 5, 256);
  g.fillRect(125, 20, 6, 90); g.fillRect(125, 148, 6, 90);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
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
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#2b1a4e'); grad.addColorStop(0.45, '#c94b7c');
  grad.addColorStop(0.72, '#ff8c42'); grad.addColorStop(1, '#ffb347');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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

  // --- Ground (green) ---
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(950, 48),
    new THREE.MeshStandardMaterial({ color: 0x3d7a35, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true;
  group.add(ground);

  // --- Sky dome (sunset gradient) + fog handled by the scene ---
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(880, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(THREE), side: THREE.BackSide, fog: false })
  );
  group.add(sky);
  // Low sun disc.
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(55, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false })
  );
  sun.position.set(-420, 95, -620); sun.lookAt(0, 40, 0);
  group.add(sun);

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
  const road = new THREE.Mesh(roadGeo, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.95 }));
  road.receiveShadow = true;
  group.add(road);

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

  // --- Trackside buildings near the start straight ---
  const bMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.85 });
  const bMat2 = new THREE.MeshStandardMaterial({ color: 0x51402e, roughness: 0.85 });
  const bSpots = [[150, 26, 14, 8, 10], [230, -28, 18, 10, 12], [310, 24, 12, 6, 9]];
  for (const [s, off, w, h, d] of bSpots) {
    const p = track.getPointAt(s);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), (s % 2 === 0) ? bMat : bMat2);
    b.position.set(p.x + p.nx * off, h / 2, p.z + p.nz * off);
    b.rotation.y = p.angle;
    group.add(b);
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
