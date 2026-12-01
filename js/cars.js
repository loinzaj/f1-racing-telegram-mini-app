// Cars: player + 7 AI opponents. AI follow the circuit at varied speeds,
// weave gently, and are overtake-able. No sprites are loaded — cars are
// drawn as scaled vector shapes by the renderer (lightweight, no assets).
(function () {
  'use strict';
  const AI_DEFS = [
    { name: 'VER', color: 0x1e3fae, dark: 0x122a75, speedFactor: 0.97, offset: -0.55, startZ: 4200 },
    { name: 'LEC', color: 0xe10600, dark: 0x8f0400, speedFactor: 0.95, offset: 0.45, startZ: 3600 },
    { name: 'NOR', color: 0xff8000, dark: 0xb35c00, speedFactor: 0.94, offset: 0.0, startZ: 3000 },
    { name: 'HAM', color: 0x00f5d0, dark: 0x009e86, speedFactor: 0.92, offset: -0.35, startZ: 2400 },
    { name: 'RUS', color: 0x00d2be, dark: 0x008577, speedFactor: 0.90, offset: 0.55, startZ: 1800 },
    { name: 'PIA', color: 0xff8700, dark: 0xa85800, speedFactor: 0.89, offset: -0.15, startZ: 1200 },
    { name: 'ALO', color: 0x229971, dark: 0x14603f, speedFactor: 0.87, offset: 0.25, startZ: 600 },
  ];

  function makeAI(def, trackLength) {
    return {
      isPlayer: false,
      name: def.name,
      color: def.color,
      dark: def.dark,
      speedFactor: def.speedFactor,
      offset: def.offset,       // lateral position on road, -0.8..0.8
      baseOffset: def.offset,
      z: def.startZ,            // position along track (absolute, grows)
      lap: 1,
      speed: 0,
      finished: false,
      finishTimeMs: null,
      totalDistance: def.startZ,
      weavePhase: Math.random() * Math.PI * 2,
    };
  }

  function makePlayer() {
    return {
      isPlayer: true,
      name: 'YOU',
      color: 0xe10600,
      dark: 0x8f0400,
      z: 0,
      lap: 1,
      speed: 0,
      finished: false,
      finishTimeMs: null,
      totalDistance: 0,
      x: 0, // lateral position, -1..1 (0 = centre)
    };
  }

  // Update one AI car for dt seconds. maxSpeed is the player's top speed.
  function updateAI(car, dt, timeSec, maxSpeed, trackLength) {
    if (car.finished) return;
    const target = maxSpeed * car.speedFactor;
    // Gentle weave so AI don't look glued to a line; slower in corners is
    // approximated by the renderer curve, AI keep a steady target speed.
    car.offset = car.baseOffset + Math.sin(timeSec * 0.35 + car.weavePhase) * 0.18;
    if (car.offset > 0.85) car.offset = 0.85;
    if (car.offset < -0.85) car.offset = -0.85;
    const accel = target > car.speed ? 4800 : 9000;
    if (car.speed < target) car.speed = Math.min(target, car.speed + accel * dt);
    else car.speed = Math.max(target, car.speed - accel * dt);
    car.z += car.speed * dt;
    car.totalDistance = car.z;
    car.lap = Math.floor(car.z / trackLength) + 1;
    if (car.lap > 3) {
      car.finished = true;
      car.z = trackLength * 3;
      car.totalDistance = car.z;
    }
  }

  function pointsForPosition(pos) {
    const table = (window.F1_CONFIG && window.F1_CONFIG.POINTS) || { 1: 100, 2: 80, 3: 60, 4: 40 };
    return table[pos] || 20;
  }

  window.F1_CARS = { AI_DEFS, makeAI, makePlayer, updateAI, pointsForPosition };
})();
