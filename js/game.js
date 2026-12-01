// Phaser 3 race scene — pseudo-3D (OutRun-style) first-person cockpit view.
// No image assets: road, cars and scenery are drawn with Phaser Graphics,
// which keeps the download tiny and 60fps achievable on low-end Android.
(function () {
  'use strict';
  const CFG = window.F1_CONFIG;
  const TRACK = window.F1_TRACK;
  const CARS = window.F1_CARS;
  const UI = window.F1_UI;
  const API = window.F1_API;
  const TG = window.F1_TELEGRAM;

  let game = null;
  let scene = null;
  let raceState = null; // set by startRace()

  function fmtKmh(speed) { return speed / CFG.MAX_SPEED * 310; }

  function createGame() {
    const config = {
      type: Phaser.AUTO, // WebGL where supported, Canvas fallback
      parent: 'game-container',
      backgroundColor: '#87ceeb',
      scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
      scene: [RaceScene],
      fps: { target: 60 },
      render: { antialias: false, powerPreference: 'low-power' },
    };
    game = new Phaser.Game(config);
    return game;
  }

  class RaceScene extends Phaser.Scene {
    constructor() { super('RaceScene'); }
    create() {
      scene = this;
      this.graphics = this.add.graphics();
      this.width = this.scale.width;
      this.height = this.scale.height;
      this.scale.on('resize', (size) => { this.width = size.width; this.height = size.height; });
      // Idle attract background behind the home screen.
      this.drawIdle();
    }
    drawIdle() {
      const g = this.graphics;
      g.clear();
      g.fillStyle(0x87ceeb, 1).fillRect(0, 0, this.width, this.height);
      g.fillStyle(0x3a9e4d, 1).fillRect(0, this.height * 0.55, this.width, this.height * 0.45);
    }
    update(time, delta) {
      if (!raceState || raceState.phase !== 'racing') return;
      const dt = Math.min(delta / 1000, 0.05); // clamp tab-switch jumps
      updateRace(this, dt, time);
      renderRace(this);
    }
  }

  // ---------- Race state ----------
  function startRace() {
    const player = CARS.makePlayer();
    const ai = CARS.AI_DEFS.map(d => CARS.makeAI(d, TRACK.trackLength));
    raceState = {
      phase: 'racing',
      player, ai,
      steer: 0, // smoothed -1..1
      raceStartMs: performance.now(),
      lapStartMs: performance.now(),
      lapTimes: [],
      bestLapMs: null,
      sessionId: null,
      sessionFailed: false,
      countdownShown: false,
    };
    UI.show('hud');
    UI.setHud(8, 1, CFG.TOTAL_LAPS, 0, 0);
    if (TG) TG.haptic('medium');
    // Server session (best effort; guest/local play works without it).
    const initData = TG ? TG.initData : '';
    if (initData) {
      API.startSession(initData).then(d => { if (raceState) raceState.sessionId = d.sessionId; })
        .catch(() => { if (raceState) raceState.sessionFailed = true; });
    }
  }

  function raceElapsedMs() { return performance.now() - raceState.raceStartMs; }

  function updateRace(phaserScene, dt, time) {
    const p = raceState.player;
    const input = UI.input;
    const steerTarget = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    // Smooth steering so the wheel and car do not snap.
    raceState.steer += (steerTarget - raceState.steer) * Math.min(1, dt * 10);
    const steer = raceState.steer;
    UI.setWheel(steer);

    const speedPercent = p.speed / CFG.MAX_SPEED;
    const segment = TRACK.getSegment(p.z);
    const curve = segment ? segment.curve : 0;

    // Longitudinal physics: automatic acceleration, brake, off-road.
    const offRoad = Math.abs(p.x) > 1;
    if (input.brake) {
      p.speed = Math.max(0, p.speed - CFG.BRAKE_DECEL * dt);
    } else if (offRoad && p.speed > CFG.OFFROAD_MAX) {
      p.speed = Math.max(CFG.OFFROAD_MAX, p.speed - CFG.OFFROAD_DECEL * dt);
    } else if (p.speed < CFG.MAX_SPEED) {
      p.speed = Math.min(CFG.MAX_SPEED, p.speed + CFG.ACCEL * dt);
    }
    if (offRoad && p.speed > CFG.OFFROAD_MAX) p.speed = Math.max(0, p.speed - CFG.OFFROAD_DECEL * dt);

    // Lateral physics: steering + centrifugal push on curves.
    p.x += steer * CFG.STEER_SPEED * dt * (0.25 + 0.75 * speedPercent);
    p.x -= dt * speedPercent * curve * CFG.CENTRIFUGAL * 0.9;
    // Track boundary: soft wall at |x| = 1.6 (barrier).
    if (p.x < -1.6) { p.x = -1.6; p.speed *= (1 - dt * 0.5); }
    if (p.x > 1.6) { p.x = 1.6; p.speed *= (1 - dt * 0.5); }

    p.z += p.speed * dt;
    p.totalDistance = p.z;

    // Collision with AI cars: no pass-through — slow down and bump aside.
    for (const car of raceState.ai) {
      const dz = car.z - p.z;
      if (dz > -220 && dz < 220) {
        const lateral = (car.offset - p.x) * (TRACK.ROAD_WIDTH / 2);
        if (Math.abs(lateral) < 900) {
          p.speed = Math.max(0, p.speed - 6500 * dt);
          if (p.speed < car.speed) p.speed = Math.min(p.speed, car.speed);
          // Push the player away from the AI car.
          p.x += (p.x < car.offset ? -1 : 1) * 0.9 * dt;
          if (Math.abs(p.x) > 1.6) p.x = Math.sign(p.x) * 1.6;
        }
      }
    }

    // AI update.
    const elapsedSec = raceElapsedMs() / 1000;
    for (const car of raceState.ai) {
      const wasFinished = car.finished;
      CARS.updateAI(car, dt, elapsedSec, CFG.MAX_SPEED, TRACK.trackLength);
      if (car.finished && !wasFinished && car.finishTimeMs == null) car.finishTimeMs = raceElapsedMs();
    }

    // Lap timing for the player.
    const lap = Math.floor(p.z / TRACK.trackLength) + 1;
    if (lap !== p.lap) {
      const now = performance.now();
      const lapMs = now - raceState.lapStartMs;
      raceState.lapTimes.push(lapMs);
      if (raceState.bestLapMs == null || lapMs < raceState.bestLapMs) raceState.bestLapMs = lapMs;
      raceState.lapStartMs = now;
      p.lap = lap;
      if (TG) TG.haptic('light');
    }

    // Finish: player completed 3 laps.
    if (p.lap > CFG.TOTAL_LAPS && !p.finished) {
      p.finished = true;
      p.finishTimeMs = raceElapsedMs();
      finishRace();
      return;
    }

    // HUD.
    const pos = currentPosition();
    UI.setHud(pos, Math.min(p.lap, CFG.TOTAL_LAPS), CFG.TOTAL_LAPS, fmtKmh(p.speed), raceElapsedMs());
  }

  function currentPosition() {
    const all = [raceState.player].concat(raceState.ai);
    const sorted = all.slice().sort((a, b) => b.totalDistance - a.totalDistance);
    return sorted.indexOf(raceState.player) + 1;
  }

  function projectedFinishMs(car) {
    if (car.finishTimeMs != null) return car.finishTimeMs;
    const remaining = Math.max(0, TRACK.trackLength * CFG.TOTAL_LAPS - car.totalDistance);
    const speed = Math.max(2000, car.speed || 4000);
    return raceElapsedMs() + (remaining / speed) * 1000;
  }

  function finishRace() {
    raceState.phase = 'finished';
    const p = raceState.player;
    const totalMs = p.finishTimeMs;
    const all = [p].concat(raceState.ai);
    // Order by actual finish time, then projected finish for cars still out.
    const ordered = all.slice().sort((a, b) => projectedFinishMs(a) - projectedFinishMs(b));
    const position = ordered.indexOf(p) + 1;
    const points = CARS.pointsForPosition(position);
    const results = ordered.map((c, i) => ({
      name: c.isPlayer ? 'YOU' : c.name,
      position: i + 1,
      totalTimeMs: c.finishTimeMs != null ? c.finishTimeMs : projectedFinishMs(c),
      isPlayer: !!c.isPlayer,
    }));
    const payload = { position, totalTimeMs: totalMs, bestLapMs: raceState.bestLapMs, points, results };
    UI.showResult(Object.assign({}, payload, { leaderboardRows: [] }));
    if (TG) TG.haptic('heavy');
    submitResult(position, totalMs, points);
  }

  async function submitResult(position, totalMs, points) {
    const user = TG ? TG.user : { id: 0, username: 'guest', first_name: 'Guest' };
    let leaderboardRows = [];
    try {
      if (raceState.sessionId && TG && TG.initData) {
        const res = await API.finishSession({
          sessionId: raceState.sessionId,
          initData: TG.initData,
          position,
          totalTimeMs: totalMs,
          bestLapMs: raceState.bestLapMs,
          lapTimes: raceState.lapTimes,
        });
        // Server is authoritative: use its points.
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

  // ---------- Pseudo-3D rendering ----------
  function project(p, cameraX, cameraY, cameraZ, width, height) {
    p.camera.x = (p.world.x || 0) - cameraX;
    p.camera.y = (p.world.y || 0) - cameraY;
    p.camera.z = (p.world.z || 0) - cameraZ;
    const cameraDepth = 1 / Math.tan((CFG.FIELD_OF_VIEW / 2) * Math.PI / 180);
    p.screen.scale = cameraDepth / Math.max(1, p.camera.z);
    p.screen.x = Math.round(width / 2 + p.screen.scale * p.camera.x * width / 2);
    p.screen.y = Math.round(height / 2 - p.screen.scale * p.camera.y * height / 2);
    p.screen.w = Math.round(p.screen.scale * TRACK.ROAD_WIDTH * width / 2);
  }

  function polygon(g, x1, y1, x2, y2, x3, y3, x4, y4, color) {
    g.fillStyle(color, 1);
    g.fillPoints([
      new Phaser.Geom.Point(x1, y1), new Phaser.Geom.Point(x2, y2),
      new Phaser.Geom.Point(x3, y3), new Phaser.Geom.Point(x4, y4),
    ], true);
  }

  function renderRace(phaserScene) {
    const g = phaserScene.graphics;
    const W = phaserScene.width, H = phaserScene.height;
    const p = raceState.player;
    const position = TRACK.wrap(p.z);
    const baseSegment = TRACK.getSegment(position);
    const basePercent = (position % TRACK.SEGMENT_LENGTH) / TRACK.SEGMENT_LENGTH;
    const playerSegment = TRACK.getSegment(p.z);
    const playerPercent = (p.z % TRACK.SEGMENT_LENGTH) / TRACK.SEGMENT_LENGTH;
    const playerY = 0;
    const maxy = H;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);
    const cameraDepth = 1 / Math.tan((CFG.FIELD_OF_VIEW / 2) * Math.PI / 180);
    const cameraHeight = CFG.CAMERA_HEIGHT;

    g.clear();
    // Sky + sun + distant hills.
    g.fillStyle(0x7ec8f7, 1).fillRect(0, 0, W, H * 0.55);
    g.fillStyle(0xfff3a0, 1).fillCircle(W * 0.78, H * 0.12, Math.max(18, W * 0.03));
    g.fillStyle(0x6aa84f, 1);
    g.fillTriangle(0, H * 0.55, W * 0.25, H * 0.38, W * 0.5, H * 0.55);
    g.fillTriangle(W * 0.4, H * 0.55, W * 0.68, H * 0.34, W * 0.95, H * 0.55);
    // Grass.
    g.fillStyle(0x3a9e4d, 1).fillRect(0, H * 0.55, W, H * 0.45);

    let maxY = H;
    const drawDistance = CFG.DRAW_DISTANCE;
    const segments = TRACK.segments;
    const N = segments.length;

    for (let n = 0; n < drawDistance; n++) {
      const seg = segments[(baseSegment.index + n) % N];
      seg.looped = seg.index < baseSegment.index;
      seg.fog = 1; // fog omitted for perf; distance culling is the limit
      seg.clip = maxY;
      const camZ = position - (seg.looped ? TRACK.trackLength : 0);
      project(seg.p1, (p.x * TRACK.ROAD_WIDTH) - x, playerY + cameraHeight, camZ, W, H);
      project(seg.p2, (p.x * TRACK.ROAD_WIDTH) - x - dx, playerY + cameraHeight, camZ, W, H);
      x += dx;
      dx += seg.curve;
      if (seg.p1.camera.z <= cameraDepth || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
      renderSegment(g, W, H, seg);
      maxY = seg.p1.screen.y;
    }

    // AI cars, far to near so near cars overlap far ones.
    const carsAhead = raceState.ai.map(car => {
      let rel = car.z - p.z;
      while (rel > TRACK.trackLength / 2) rel -= TRACK.trackLength;
      while (rel < -TRACK.trackLength / 2) rel += TRACK.trackLength;
      return { car, rel };
    }).filter(o => o.rel > 300 && o.rel < drawDistance * TRACK.SEGMENT_LENGTH)
      .sort((a, b) => b.rel - a.rel);
    for (const { car, rel } of carsAhead) drawCar(g, W, H, car, rel, p);

    drawCockpit(phaserScene, W, H);
  }

  function renderSegment(g, W, H, seg) {
    const p1 = seg.p1.screen, p2 = seg.p2.screen;
    const light = seg.color === 'light';
    // Rumble strips (red/white).
    const r1 = p1.w * 1.18, r2 = p2.w * 1.18;
    polygon(g, p1.x - r1, p1.y, p1.x + r1, p1.y, p2.x + r2, p2.y, p2.x - r2, p2.y, light ? 0xd43d2a : 0xf5f5f5);
    // Road.
    polygon(g, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y, light ? 0x3d3d46 : 0x35353e);
    // Centre dashed line.
    if (light) {
      const l1 = p1.w * 0.02, l2 = p2.w * 0.02;
      polygon(g, p1.x - l1, p1.y, p1.x + l1, p1.y, p2.x + l2, p2.y, p2.x - l2, p2.y, 0xf5f5f5);
    }
    // Side scenery: trees every 12 segments, grandstand every 40.
    if (seg.index % 12 === 0 && p2.w > 8) {
      const side = (seg.index % 24 === 0) ? -1 : 1;
      const tx = p1.x + side * p1.w * 1.9;
      g.fillStyle(0x2e7d32, 1).fillTriangle(tx - p1.w * 0.18, p1.y, tx, p1.y - p1.w * 0.55, tx + p1.w * 0.18, p1.y);
      g.fillStyle(0x6d4c41, 1).fillRect(tx - p1.w * 0.03, p1.y - p1.w * 0.02, p1.w * 0.06, p1.w * 0.08);
    }
    if (seg.index % 40 === 0 && p2.w > 20) {
      const gx = p1.x + p1.w * 2.6;
      g.fillStyle(0x9e9e9e, 1).fillRect(gx, p1.y - p1.w * 0.7, p1.w * 1.4, p1.w * 0.7);
      g.fillStyle(0xe10600, 1).fillRect(gx, p1.y - p1.w * 0.7, p1.w * 1.4, p1.w * 0.12);
    }
  }

  function drawCar(g, W, H, car, rel, player) {
    const cameraDepth = 1 / Math.tan((CFG.FIELD_OF_VIEW / 2) * Math.PI / 180);
    const scale = cameraDepth / Math.max(1, rel);
    // Lateral screen position: offset from road centre, corrected for player x.
    const roadScreenW = scale * TRACK.ROAD_WIDTH * W / 2;
    const screenX = W / 2 + (car.offset - player.x) * roadScreenW * 0.55;
    // Ground Y from the same projection as the road: horizon at H/2,
    // road surface at H/2 + scale * cameraHeight * H/2 (clamped on screen).
    const groundY = Math.round(H / 2 + scale * CFG.CAMERA_HEIGHT * H / 2);
    const y = Math.max(H * 0.18, Math.min(H * 0.92, groundY));
    const w = Math.max(6, roadScreenW * 0.16);
    const h = w * 0.55;
    const cx = screenX;
    // Rear wing, body, wheels, halo/driver.
    g.fillStyle(0x111111, 1).fillRect(cx - w * 0.62, y - h * 0.92, w * 0.14, h * 0.5);
    g.fillStyle(0x111111, 1).fillRect(cx + w * 0.48, y - h * 0.92, w * 0.14, h * 0.5);
    g.fillStyle(car.dark, 1).fillRect(cx - w * 0.58, y - h * 1.05, w * 1.16, h * 0.22);
    g.fillStyle(car.color, 1);
    g.fillTriangle(cx - w * 0.5, y - h * 0.25, cx + w * 0.5, y - h * 0.25, cx + w * 0.28, y - h * 0.85);
    g.fillTriangle(cx - w * 0.5, y - h * 0.25, cx - w * 0.28, y - h * 0.85, cx + w * 0.5, y - h * 0.25);
    g.fillStyle(0x111111, 1).fillRect(cx - w * 0.52, y - h * 0.28, w * 1.04, h * 0.28);
    g.fillStyle(0x222831, 1).fillCircle(cx, y - h * 0.62, w * 0.14);
  }

  function drawCockpit(phaserScene, W, H) {
    // The DOM cockpit (wheel + dashboard) sits below the canvas; here we
    // draw only the nose / halo shadow at the very bottom of the road view
    // so the first-person feel survives even before the DOM overlay loads.
    const g = phaserScene.graphics;
    g.fillStyle(0x11131a, 0.92);
    g.fillTriangle(W * 0.42, H, W * 0.5, H * 0.86, W * 0.58, H);
  }

  window.F1_GAME = {
    createGame,
    startRace,
    get state() { return raceState; },
  };
})();
