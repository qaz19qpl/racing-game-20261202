// EMBER GP — Sunset Circuit. All tuning lives here: the track shape, the
// cars, the race format and the physics numbers the other modules share.
export const CONFIG = {
  // World size in track units (1 unit ~ 1 metre at the drawn scale).
  worldWidth: 2600,
  worldHeight: 1700,
  // Track half-width: the asphalt is this wide on each side of the centreline.
  halfWidth: 62,
  // Laps in a race, and how many AI rivals share the grid with you.
  laps: 3,
  rivals: 3,
  // Countdown lights, in seconds per light.
  countdownStep: 0.85,
  // Physics.
  engineAccel: 340, // units/s^2 at full throttle
  brakeAccel: 520,
  reverseAccel: 170,
  maxSpeed: 430, // ~ 310 km/h on the readout
  drag: 0.00045, // quadratic drag coefficient
  rollingDrag: 0.35,
  grip: 6.5, // how fast lateral velocity is scrubbed off (on asphalt)
  offTrackGrip: 2.2,
  offTrackDrag: 1.6,
  steerRate: 2.35, // radians/s at low speed
  steerAtSpeed: 0.42, // fraction of steerRate kept at max speed
  driftGrip: 2.6, // grip while the handbrake is held
  // AI rubber-banding, as a fraction of top speed.
  rubberBand: 0.06,
};

// The circuit: control points of a closed loop, in world coordinates.
// Shape: a fast opening sweeper, a tight hairpin at the far end, a
// technical infield S, then a long back straight into the final corner.
export const TRACK_POINTS = [
  [420, 1330], [760, 1420], [1150, 1400], [1520, 1330], [1850, 1180],
  [2100, 980], [2220, 720], [2160, 470], [1920, 330], [1620, 330],
  [1400, 470], [1330, 680], [1120, 700], [960, 540], [760, 480],
  [540, 560], [400, 760], [380, 1020],
];

// The grid: four cars, the player first. Each car is told apart by its
// silhouette colour, its number and its driving style.
export const CARS = [
  { name: 'YOU', number: 7, color: '#ff5a3c', dark: '#b32712', skill: 1.0, aggression: 0.5, offset: 0 },
  { name: 'NOVA', number: 23, color: '#3cb8ff', dark: '#0f6fb0', skill: 0.985, aggression: 0.75, offset: 26 },
  { name: 'KITE', number: 41, color: '#ffd23c', dark: '#b08a0f', skill: 0.965, aggression: 0.55, offset: -26 },
  { name: 'ORIN', number: 88, color: '#8dff5a', dark: '#4d9c1d', skill: 0.95, aggression: 0.9, offset: 12 },
];

// Readout conversion: world units/s to the km/h shown on the speedometer.
export const KMH = 0.72;
