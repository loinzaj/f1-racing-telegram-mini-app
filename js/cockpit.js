// Cockpit: true first-person interior, rebuilt to match the user's
// references — red F1 car, carbon-fibre tub sides, halo arch overhead
// with a central strut, front slick tyres at the frame edges, mirrors on
// stalks, and a detailed steering wheel: rectangular yoke, live central
// display (gear + speed), 15-LED shift-light strip, coloured buttons,
// three rotary dials, and dark gloved hands gripping the wheel.
// Attached to the player car (moves with it); the camera sits at driver
// eye level inside it. Forward is local -Z.
'use strict';
import { makeCarbonTexture } from './textures.js';

function roundedRectShape(THREE, w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function createCockpit(THREE, accentColor) {
  const group = new THREE.Group();
  const carbonTex = makeCarbonTexture(THREE);
  const carbon = new THREE.MeshStandardMaterial({ map: carbonTex, roughness: 0.45, metalness: 0.6, envMapIntensity: 1.0 });
  const carbonPlain = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.5, metalness: 0.55, envMapIntensity: 1.0 });
  // Lighter tub material: the old near-black floor (0x14161c, metalness
  // 0.55) read as a pitch-black slab filling the bottom of the frame.
  const tubMat = new THREE.MeshStandardMaterial({ color: 0x2b2f38, roughness: 0.6, metalness: 0.25, envMapIntensity: 0.8 });
  // Wheel yoke: a touch lighter than the tub so the yoke, buttons and
  // dials read against the dark cockpit instead of vanishing into it.
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x2a2d34, roughness: 0.5, metalness: 0.4, envMapIntensity: 1.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0b0e, roughness: 0.85, metalness: 0.1 });
  const accent = new THREE.MeshStandardMaterial({
    color: accentColor || 0xe10600, roughness: 0.22, metalness: 0.55,
    clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.4,
  });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x17181d, roughness: 0.95, metalness: 0 });
  const gloveRed = new THREE.MeshStandardMaterial({ color: 0x8f0f0f, roughness: 0.9, metalness: 0 });
  const mirrorGlass = new THREE.MeshStandardMaterial({ color: 0xd7e2e8, metalness: 1, roughness: 0.05, envMapIntensity: 2 });

  function add(mesh, x, y, z) { mesh.position.set(x, y, z); group.add(mesh); return mesh; }

  // Cockpit tub floor + headrest. The floor is kept SHORT (z -0.48..0.68)
  // and narrow so it stays inside the tub — the old 1.7 m slab poked
  // forward over the GLB nose and hid the red bodywork ahead.
  add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 1.15), tubMat), 0, 0.62, 0.1);
  add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.14), dark), 0, 1.0, 0.98);
  // Side walls: carbon panels leaning slightly outward, tops at the
  // cockpit rim (x ±0.5). The old quarter-cylinder shells wrapped right
  // around the camera and filled the frame with black.
  for (const s of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 1.55), carbon);
    wall.position.set(s * 0.5, 0.82, 0.35);
    wall.rotation.z = -s * 0.14;
    group.add(wall);
    // Curved top rail along the cockpit rim.
    const rail = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 8, 16, Math.PI * 0.5), carbonPlain);
    rail.position.set(s * 0.5, 1.0, 0.35);
    rail.rotation.set(0, Math.PI / 2, s > 0 ? -0.4 : Math.PI - 0.4);
    group.add(rail);
  }
  // No separate cowling: the GLB car's own nose / engine cover is the
  // bodywork ahead of the driver. (A half-cylinder cowl here used to
  // fill the centre of the view as a big red disc.)

  // ---- Halo: wide shallow arch across the TOP of the view + central
  // strut (the distinctive T-shape in the references). The old r=0.30
  // semicircle was tall and narrow, and its thick strut split the crown,
  // so the whole thing read as a black "M" filling the frame. This arch
  // (r=0.36, 166 deg, centred on top) is wider and flatter: its crown
  // sits at the top edge of the frame and short legs run down from the
  // arc ends to the cockpit rim, out at the frame edges.
  const haloArc = 2.9;
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 10, 28, haloArc), carbonPlain);
  halo.position.set(0, 1.20, -0.18);
  halo.rotation.z = (Math.PI - haloArc) / 2;
  group.add(halo);
  // Legs from the arc ends down-out to the cockpit rim.
  const up = new THREE.Vector3(0, 1, 0);
  for (const s of [-1, 1]) {
    const a = Math.PI / 2 - (s * haloArc) / 2;
    const top = new THREE.Vector3(Math.cos(a) * 0.36, 1.20 + Math.sin(a) * 0.36, -0.18);
    const bottom = new THREE.Vector3(s * 0.44, 0.92, -0.28);
    const dir = bottom.clone().sub(top);
    const len = dir.length();
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, len, 8), carbonPlain);
    leg.position.copy(top).add(bottom).multiplyScalar(0.5);
    leg.quaternion.setFromUnitVectors(up, dir.normalize());
    group.add(leg);
  }
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.45, 8), carbonPlain);
  strut.position.set(0, 1.28, -0.30);
  strut.rotation.x = 0.7;
  group.add(strut);
  // Warm fill lights inside the cockpit — without them the wheel, display
  // and tub read as pitch black against the bright sunset outside.
  // Main fill moved forward and brightened (0.9 -> 2.5) so it lights the
  // wheel face; a low forward light warms the nose and front tyres.
  const fill = new THREE.PointLight(0xffc080, 2.5, 3.0, 1.0);
  fill.position.set(0, 1.25, -0.15);
  group.add(fill);
  const noseFill = new THREE.PointLight(0xffc890, 1.8, 3.5, 1.0);
  noseFill.position.set(0, 1.35, -0.5);
  group.add(noseFill);

  // ---- Mirrors on stalks (red housings, reflective glass) ----
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 6), carbonPlain);
    stalk.position.set(s * 0.56, 1.0, -0.5);
    stalk.rotation.z = s * 1.1;
    group.add(stalk);
    const housing = add(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.05), accent), s * 0.66, 1.06, -0.55);
    housing.rotation.y = s * 0.15;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.08), mirrorGlass);
    glass.position.set(s * 0.66, 1.06, -0.52);
    glass.rotation.y = s * 0.15;
    group.add(glass);
  }

  // ---- Steering wheel (rectangular yoke, carbon, live display) ----
  const wheel = new THREE.Group();
  const yokeShape = roundedRectShape(THREE, 0.46, 0.28, 0.07);
  const yokeGeo = new THREE.ExtrudeGeometry(yokeShape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
  const yoke = new THREE.Mesh(yokeGeo, wheelMat);
  yoke.position.z = -0.017;
  wheel.add(yoke);
  // Grips at 9 and 3 o'clock.
  for (const s of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.15, 10), gloveMat);
    grip.position.set(s * 0.2, 0, 0.01);
    wheel.add(grip);
  }
  // Central display: live canvas (gear + speed), redrawn on change.
  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = 256; dispCanvas.height = 128;
  const dispTex = new THREE.CanvasTexture(dispCanvas);
  dispTex.colorSpace = THREE.SRGBColorSpace;
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(0.2, 0.1),
    new THREE.MeshBasicMaterial({ map: dispTex })
  );
  display.position.set(0, 0.045, 0.022);
  wheel.add(display);
  // Shift lights: 15 LEDs above the display (green / amber / red).
  const lights = [];
  const lightCols = [0x22ff66, 0x22ff66, 0x22ff66, 0x22ff66, 0x22ff66, 0xffc400, 0xffc400, 0xffc400, 0xffc400, 0xffc400, 0xff2222, 0xff2222, 0xff2222, 0xff2222, 0xff2222];
  lightCols.forEach((c, i) => {
    const l = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.016, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 0.15 })
    );
    l.position.set(-0.112 + i * 0.016, 0.115, 0.022);
    wheel.add(l);
    lights.push(l);
  });
  // Coloured buttons + three rotary dials (as in the references).
  const btnCols = [0xff2222, 0xffc400, 0x2288ff, 0x2288ff, 0xffc400, 0xff2222];
  btnCols.forEach((c, i) => {
    const b = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.012, 12),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, emissive: c, emissiveIntensity: 0.7 })
    );
    const side = i < 3 ? -1 : 1;
    const row = i % 3;
    b.rotation.x = Math.PI / 2;
    b.position.set(side * 0.155, 0.085 - row * 0.055, 0.022);
    wheel.add(b);
  });
  for (let i = -1; i <= 1; i++) {
    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.015, 16),
      new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.4, metalness: 0.6 })
    );
    dial.rotation.x = Math.PI / 2;
    dial.position.set(i * 0.09, -0.105, 0.022);
    wheel.add(dial);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.02, 0.004),
      new THREE.MeshStandardMaterial({ color: i === 0 ? 0xff2222 : 0xffc400, emissive: i === 0 ? 0xff2222 : 0xffc400, emissiveIntensity: 0.8 }));
    mark.position.set(i * 0.09, -0.085, 0.032);
    wheel.add(mark);
  }
  // Gloved hands gripping the wheel (simple dark shapes, as in the refs).
  // A red knuckle stripe on each hand keeps them reading as gloves
  // rather than black blobs against the dark wheel.
  for (const s of [-1, 1]) {
    const hand = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), gloveMat);
    palm.scale.set(0.85, 1.15, 0.65);
    hand.add(palm);
    for (let f = 0; f < 3; f++) {
      const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.07, 8), gloveMat);
      finger.position.set(-0.02 + f * 0.02, 0.02, 0.045);
      finger.rotation.x = 0.9;
      hand.add(finger);
    }
    const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.016, 0.02), gloveRed);
    knuckle.position.set(0, 0.05, 0.045);
    hand.add(knuckle);
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.07), gloveRed);
    cuff.position.set(0, -0.11, -0.01);
    hand.add(cuff);
    hand.position.set(s * 0.2, -0.005, 0.035);
    wheel.add(hand);
  }
  wheel.position.set(0, 0.88, -0.42);
  wheel.rotation.x = -0.25; // tilted towards the driver
  group.add(wheel);

  group.userData.wheel = wheel;
  group.userData.display = display;
  group.userData.dispCanvas = dispCanvas;
  group.userData.dispTex = dispTex;
  group.userData.lights = lights;
  group.userData.lastGear = -1;
  group.userData.lastKmh = -1;
  return group;
}

function drawWheelDisplay(cockpit, gear, kmh) {
  const c = cockpit.userData.dispCanvas;
  const g = c.getContext('2d');
  g.fillStyle = '#05080c'; g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#1c2a38'; g.lineWidth = 3; g.strokeRect(3, 3, 250, 122);
  // Gear — big, centre (as in the references).
  g.fillStyle = '#ffffff';
  g.font = '900 64px Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(gear), 128, 52);
  // Speed below.
  g.fillStyle = '#ffd166';
  g.font = '700 26px Arial, sans-serif';
  g.fillText(Math.round(kmh) + ' km/h', 128, 104);
  // Small side bars.
  g.fillStyle = '#22c55e'; g.fillRect(10, 14, 10, 46);
  g.fillStyle = '#ff2222'; g.fillRect(236, 14, 10, 46);
  cockpit.userData.dispTex.needsUpdate = true;
}

// Rotate the wheel with steering input (-1..1 -> about +/-100 deg).
export function setWheelSteer(cockpit, steer) {
  const wheel = cockpit.userData.wheel;
  if (wheel) wheel.rotation.z = -steer * 1.75;
}

// Live wheel display + shift lights. rpm01: 0..1.
export function setWheelDisplay(cockpit, gear, kmh, rpm01) {
  if (!cockpit || !cockpit.userData.dispCanvas) return;
  if (gear !== cockpit.userData.lastGear || Math.abs(kmh - cockpit.userData.lastKmh) >= 1) {
    drawWheelDisplay(cockpit, gear, kmh);
    cockpit.userData.lastGear = gear;
    cockpit.userData.lastKmh = kmh;
  }
  const lights = cockpit.userData.lights || [];
  const lit = Math.round((rpm01 || 0) * lights.length);
  lights.forEach((l, i) => {
    l.material.emissiveIntensity = i < lit ? 2.6 : 0.15;
  });
}
