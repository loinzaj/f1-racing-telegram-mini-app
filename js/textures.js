// Procedural canvas textures for the F1 Racing visuals.
// All textures are original artwork generated at runtime — no external
// downloads, no licence risk, and they tile cleanly on mobile GPUs.
// Palette target: the user's sunset references — warm orange/pink sky,
// dark worn asphalt with tyre marks, vivid green grass, carbon weave.
'use strict';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(THREE, c, repeatX, repeatY) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  if (repeatX) t.repeat.set(repeatX, repeatY || repeatX);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let seed = 7;
function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

// --- Carbon-fibre weave (cockpit sides, steering wheel) ---
export function makeCarbonTexture(THREE) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#101216'; g.fillRect(0, 0, 256, 256);
  const s = 16;
  for (let y = 0; y < 256; y += s) {
    for (let x = 0; x < 256; x += s) {
      const horiz = ((x + y) / s) % 2 === 0;
      const grad = horiz ? g.createLinearGradient(x, y, x + s, y) : g.createLinearGradient(x, y, x, y + s);
      grad.addColorStop(0, '#1c2027'); grad.addColorStop(0.5, '#2c313c'); grad.addColorStop(1, '#14171c');
      g.fillStyle = grad;
      g.fillRect(x + 1, y + 1, s - 2, s - 2);
      g.fillStyle = 'rgba(255,255,255,0.05)';
      if (horiz) g.fillRect(x + 1, y + 1, s - 2, 2); else g.fillRect(x + 1, y + 1, 2, s - 2);
    }
  }
  return tex(THREE, c, 2, 2);
}

// --- Asphalt: dark worn tarmac, aggregate speckle, cracks, two dark
// tyre-mark bands (the racing line) and white edge lines.
// NO centre line — F1 circuits have none; the old dashed centre line
// was a cartoon giveaway. Canvas x = along the road, y = across it.
export function makeAsphaltTexture(THREE) {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#38383e'; g.fillRect(0, 0, 512, 512);
  // Aggregate speckle.
  for (let i = 0; i < 9000; i++) {
    const v = 44 + Math.floor(rnd() * 42);
    g.fillStyle = `rgba(${v},${v},${v + 7},0.55)`;
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // Faint cracks.
  g.strokeStyle = 'rgba(18,18,22,0.7)'; g.lineWidth = 1;
  for (let i = 0; i < 14; i++) {
    g.beginPath();
    let x = rnd() * 512, y = rnd() * 512;
    g.moveTo(x, y);
    for (let j = 0; j < 6; j++) { x += (rnd() - 0.5) * 60; y += rnd() * 40; g.lineTo(x, y); }
    g.stroke();
  }
  // Canvas x = along the road (u), canvas y = across the road (v).
  // Tyre-mark bands (dark) run ALONG the road at the racing lines.
  for (const by of [150, 362]) {
    const grad = g.createLinearGradient(0, by - 42, 0, by + 42);
    grad.addColorStop(0, 'rgba(12,12,14,0)');
    grad.addColorStop(0.5, 'rgba(12,12,14,0.55)');
    grad.addColorStop(1, 'rgba(12,12,14,0)');
    g.fillStyle = grad; g.fillRect(0, by - 42, 512, 84);
    // Rubber streaks inside the bands (long, along the road).
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(8,8,10,${0.15 + rnd() * 0.25})`;
      g.fillRect(rnd() * 512, by - 30 + rnd() * 60, 20 + rnd() * 60, 2);
    }
  }
  // White edge lines (solid, slightly worn) run ALONG the road edges.
  g.fillStyle = '#e8e8e8';
  g.fillRect(0, 8, 512, 7); g.fillRect(0, 497, 512, 7);
  for (let i = 0; i < 300; i++) {
    g.fillStyle = `rgba(46,46,51,${0.3 + rnd() * 0.5})`;
    g.fillRect(rnd() * 512, rnd() < 0.5 ? 8 + rnd() * 7 : 497 + rnd() * 7, 2, 2);
  }
  const t = tex(THREE, c);
  t.repeat.set(1, 1);
  return t;
}

// Bump map for the asphalt (same speckle, greyscale).
export function makeAsphaltBumpTexture(THREE) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 90 + Math.floor(rnd() * 80);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  return tex(THREE, c);
}

// --- Grass: vivid green with blade strokes and patch variation ---
export function makeGrassTexture(THREE) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#4a8c2f'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = rnd();
    g.fillStyle = v < 0.5 ? `rgba(58,122,38,${0.4 + rnd() * 0.5})` : `rgba(110,170,60,${0.3 + rnd() * 0.4})`;
    const x = rnd() * 256, y = rnd() * 256;
    g.fillRect(x, y, 1.5, 4 + rnd() * 5);
  }
  // Mown patches.
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `rgba(70,140,50,${0.12 + rnd() * 0.15})`;
    g.fillRect(rnd() * 256, rnd() * 256, 40 + rnd() * 80, 20 + rnd() * 40);
  }
  const t = tex(THREE, c);
  t.repeat.set(48, 48);
  return t;
}

// --- Sunset sky gradient with cloud bands and a low glowing sun ---
// 1024x512, equirect-style: y=0 top (deep violet) -> horizon (bright orange).
export function makeSkyTexture(THREE) {
  const [c, g] = canvas(1024, 512);
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.00, '#1d1440');
  grad.addColorStop(0.28, '#5a2a58');
  grad.addColorStop(0.48, '#c04a5e');
  grad.addColorStop(0.64, '#e85d3d');
  grad.addColorStop(0.78, '#ff8c42');
  grad.addColorStop(0.88, '#ffb347');
  grad.addColorStop(1.00, '#ffcf7d');
  g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
  // Cloud bands: soft horizontal streaks, pink/orange lit from below.
  for (let i = 0; i < 90; i++) {
    const y = 120 + rnd() * 260;
    const w = 60 + rnd() * 260, h = 4 + rnd() * 10;
    const x = rnd() * 1024;
    const cg = g.createLinearGradient(x, y, x + w, y);
    const warm = rnd() < 0.6;
    cg.addColorStop(0, 'rgba(255,150,90,0)');
    cg.addColorStop(0.5, warm ? `rgba(255,170,120,${0.18 + rnd() * 0.25})` : `rgba(90,50,110,${0.2 + rnd() * 0.25})`);
    cg.addColorStop(1, 'rgba(255,150,90,0)');
    g.fillStyle = cg;
    g.beginPath(); g.ellipse(x + w / 2, y, w / 2, h, 0, 0, Math.PI * 2); g.fill();
  }
  // Sun glow near the horizon (placed at u ~ 0.62 so it sits ahead on the
  // main straight; the 3D sun-disc mesh marks the same spot).
  const sx = 640, sy = 430;
  const glow = g.createRadialGradient(sx, sy, 4, sx, sy, 150);
  glow.addColorStop(0, 'rgba(255,240,200,0.95)');
  glow.addColorStop(0.25, 'rgba(255,200,120,0.55)');
  glow.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(sx, sy, 150, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff3d0'; g.beginPath(); g.arc(sx, sy, 26, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// --- Trackside hoarding: dark board, red accent, "F1 RACING" text only.
// No real-world sponsor logos or trademarks are used anywhere.
export function makeHoardingTexture(THREE, text) {
  const [c, g] = canvas(512, 128);
  g.fillStyle = '#14161c'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = '#e10600'; g.fillRect(0, 0, 512, 10);
  g.fillStyle = '#e10600'; g.fillRect(0, 118, 512, 10);
  g.fillStyle = '#ffffff';
  g.font = 'italic 900 64px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text || 'F1 RACING', 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// --- Catch-fence grid (semi-transparent dark mesh) ---
export function makeFenceTexture(THREE) {
  const [c, g] = canvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(30,32,38,0.9)'; g.lineWidth = 3;
  for (let i = 0; i <= 128; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 1);
  return t;
}
