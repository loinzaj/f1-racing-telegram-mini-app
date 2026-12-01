// F1 Racing — configuration. Edit API_BASE to point at the deployed backend.
// Default '' means same origin (frontend + backend served together).
// For GitHub Pages frontend + Render/Railway backend, set e.g.
//   'https://f1-racing-backend.onrender.com'
window.F1_CONFIG = {
  API_BASE: '',
  TOTAL_LAPS: 3,
  NUM_CARS: 8, // player + 7 AI
  POINTS: { 1: 100, 2: 80, 3: 60, 4: 40, 5: 20, 6: 20, 7: 20, 8: 20 },
  // Physics (world units per second; one segment = 200 units)
  MAX_SPEED: 11500,       // ~ 310 km/h displayed
  ACCEL: 5200,            // auto-acceleration
  BRAKE_DECEL: 11000,
  OFFROAD_DECEL: 9000,
  OFFROAD_MAX: 4200,
  STEER_SPEED: 2.1,       // lateral units per second at full steer
  CENTRIFUGAL: 0.32,
  DRAW_DISTANCE: 160,     // segments drawn ahead (capped by fog/perf)
  CAMERA_HEIGHT: 1050,
  CAMERA_DEPTH: 0.84,
  FIELD_OF_VIEW: 100,
};
