// F1 Racing v2 — configuration (Three.js build).
// Edit API_BASE to point at the deployed backend.
// Default '' means same origin (frontend + backend served together).
// For GitHub Pages frontend + Render/Railway backend, set e.g.
//   'https://f1-racing-backend.onrender.com'
export const CONFIG = {
  API_BASE: '',
  TOTAL_LAPS: 3,
  NUM_CARS: 8, // player + 7 AI
  POINTS: { 1: 100, 2: 80, 3: 60, 4: 40, 5: 20, 6: 20, 7: 20, 8: 20 },
  // Physics (SI units: metres, seconds, km/h for display)
  MAX_SPEED_KMH: 320,
  MAX_SPEED_MS: 320 / 3.6, // ~88.9 m/s
  ACCEL_MS2: 16,
  BRAKE_BASE_MS2: 34,
  GRIP_LAT_MS2: 30, // max lateral acceleration before understeer/scrub
  ROAD_HALF_WIDTH: 6, // road is 12 m wide
  OFFROAD_MAX_MS: 28,
  CRUISE_MS: 30, // speed of a finished car while the race continues
  AI_CRUISE_MS: 30,
  SHADOW_MAP_SIZE: 1024,
  MAX_PIXEL_RATIO: 1.5,
};

if (typeof window !== 'undefined') window.F1_CONFIG = CONFIG;
export default CONFIG;
