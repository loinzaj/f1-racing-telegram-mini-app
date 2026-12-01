// Track definition: a closed loop built from segments (OutRun-style).
// Each segment is 200 world units long. Curves bend the road; the renderer
// projects them with perspective. Total length is fixed so lap times are real.
(function () {
  'use strict';
  const SEGMENT_LENGTH = 200;
  const ROAD_WIDTH = 2200;
  const RUMBLE_LENGTH = 3;

  // [segmentCount, curve] — curve: -6..6, + = right hand bend
  const SECTIONS = [
    [60, 0], [70, 2], [50, 0], [80, -3], [40, 0], [90, 4],
    [50, 0], [70, -2], [60, 0], [80, 3], [40, -4], [60, 0],
    [70, 2], [50, 0],
  ];

  function buildTrack() {
    const segments = [];
    let total = 0;
    for (const [count, curve] of SECTIONS) {
      for (let i = 0; i < count; i++) {
        segments.push({
          index: total,
          curve: curve,
          // Smooth curve entry/exit over the section: ease in/out is handled
          // by the renderer accumulating dx; raw curve value is enough here.
          p1: { world: { x: 0, y: 0, z: total * SEGMENT_LENGTH }, camera: {}, screen: {} },
          p2: { world: { x: 0, y: 0, z: (total + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
          sprites: [],
          color: Math.floor(total / RUMBLE_LENGTH) % 2 === 0 ? 'light' : 'dark',
        });
        total++;
      }
    }
    return segments;
  }

  const segments = buildTrack();
  const trackLength = segments.length * SEGMENT_LENGTH;

  function getSegment(z) {
    const idx = Math.floor(z / SEGMENT_LENGTH) % segments.length;
    return segments[(idx + segments.length) % segments.length];
  }

  // Wrap a distance into [0, trackLength)
  function wrap(z) {
    let v = z % trackLength;
    if (v < 0) v += trackLength;
    return v;
  }

  window.F1_TRACK = {
    SEGMENT_LENGTH,
    ROAD_WIDTH,
    RUMBLE_LENGTH,
    segments,
    trackLength,
    segmentCount: segments.length,
    getSegment,
    wrap,
  };
})();
