// One racing car: position, heading, velocity and the arcade physics that
// move it. The model is deliberately simple — forward speed plus a lateral
// velocity that grip scrubs away — so a corner rewards braking early and a
// handbrake turn leaves the car sliding, without ever feeling unfair.
import { CONFIG } from './config.js';
import { onTrack } from './track.js';

export function makeCar(def, track, gridSlot) {
  // Grid slots sit behind the start line, staggered left/right.
  const behind = 46 + Math.floor(gridSlot / 2) * 52;
  const side = (gridSlot % 2 === 0 ? -1 : 1) * 30;
  const start = track.pointAt(-behind, side);
  return {
    def,
    x: start.x,
    y: start.y,
    angle: track.startAngle,
    speed: 0, // forward speed along the heading, units/s
    lat: 0, // lateral velocity, units/s
    steer: 0, // smoothed steering input, -1..1
    // Race progress: arc distance travelled this lap, and the lap count.
    s: -behind,
    lap: 1,
    lapStartTime: 0,
    lastLapMs: null,
    bestLapMs: null,
    finished: false,
    finishMs: null,
    // Checkpoints passed this lap, in order, so a shortcut cannot count.
    nextCheckpoint: 0,
    // Nearest-sample hint for the track lookup, kept across frames.
    sampleIndex: 0,
    offTrack: false,
    drifting: false,
    // Visuals: wheel spin, exhaust puffs and tyre smoke the renderer reads.
    wheelSpin: 0,
    smoke: 0,
    finishedPlace: 0,
  };
}

// Drive the car one step. `input` is { throttle 0..1, brake 0..1,
// steer -1..1, handbrake bool }. Returns nothing; the car is mutated.
export function stepCar(car, input, dt, track, raceTimeMs) {
  const cfg = CONFIG;
  const trackInfo = onTrack(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = trackInfo.index;
  car.offTrack = !trackInfo.on;

  // Steering: less bite at speed, and it only turns a moving car.
  const speedFactor = 1 - (1 - cfg.steerAtSpeed) * Math.min(1, Math.abs(car.speed) / cfg.maxSpeed);
  const steerTarget = input.steer * cfg.steerRate * speedFactor * Math.sign(car.speed || 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  car.angle += car.steer * dt * Math.min(1, Math.abs(car.speed) / 40 + 0.15);

  // Longitudinal forces.
  let accel = 0;
  if (input.throttle > 0) accel += cfg.engineAccel * input.throttle * (1 - Math.max(0, car.speed) / (cfg.maxSpeed * 1.15));
  if (input.brake > 0) {
    accel -= car.speed > 5 ? cfg.brakeAccel * input.brake : cfg.reverseAccel * input.brake;
  }
  // Drag: quadratic with speed, plus rolling drag, plus the extra drag of
  // grass and gravel when the car leaves the asphalt.
  const drag = cfg.drag * car.speed * Math.abs(car.speed)
    + cfg.rollingDrag * Math.sign(car.speed)
    + (car.offTrack ? cfg.offTrackDrag * car.speed * Math.abs(car.speed) / 120 : 0);
  car.speed += (accel - drag) * dt;
  if (Math.abs(car.speed) < 2 && input.throttle === 0 && input.brake === 0) car.speed = 0;
  if (car.speed < -90) car.speed = -90; // reversing is slow on purpose

  // Lateral velocity: grip pulls it back to the heading. Less grip off
  // track, much less with the handbrake — that is the drift.
  const grip = input.handbrake ? cfg.driftGrip : (car.offTrack ? cfg.offTrackGrip : cfg.grip);
  car.lat *= Math.exp(-grip * dt);
  car.drifting = input.handbrake && Math.abs(car.speed) > 120 && Math.abs(car.lat) > 25;

  // Integrate: forward along the heading, sideways across it.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  car.x += (fx * car.speed - fy * car.lat) * dt;
  car.y += (fy * car.speed + fx * car.lat) * dt;
  car.wheelSpin += (car.speed / 30) * dt;

  // The track edge is a soft wall: push the car back inside and scrub
  // speed, so a wall scrape costs time but never ends the race.
  const edge = onTrack(track, car.x, car.y, car.sampleIndex);
  if (edge.dist > CONFIG.halfWidth + 14) {
    const s = track.samples[edge.index];
    const dx = car.x - s.x;
    const dy = car.y - s.y;
    const len = Math.hypot(dx, dy) || 1;
    const over = edge.dist - (CONFIG.halfWidth + 14);
    car.x -= (dx / len) * over;
    car.y -= (dy / len) * over;
    car.speed *= 0.94;
    car.lat *= 0.6;
    car.smoke = Math.max(car.smoke, 0.35);
  }

  // Progress along the track, from the nearest sample's arc distance.
  const sample = track.samples[car.sampleIndex];
  let s = sample.dist;
  // Unwrap across the start line: the sample index jumping from the end
  // of the loop back to 0 means the car crossed the line.
  if (car.sampleIndex < 60 && car._prevIndex > track.count - 60) s += track.length;
  else if (car.sampleIndex > track.count - 60 && car._prevIndex < 60) s -= track.length;
  car._prevIndex = car.sampleIndex;
  // Keep s continuous: track it as a running total, not a raw sample read.
  if (car._s === undefined) car._s = s;
  let ds = s - (car._sRaw ?? s);
  if (ds > track.length / 2) ds -= track.length;
  if (ds < -track.length / 2) ds += track.length;
  car._sRaw = s;
  car._s += ds;
  car.s = car._s;

  // Checkpoints, then the lap: crossing the line counts only after the
  // three checkpoints of this lap were passed in order.
  const rel = ((car.s % track.length) + track.length) % track.length;
  if (car.nextCheckpoint < 3) {
    const cpDist = track.samples[track.checkpoints[car.nextCheckpoint]].dist;
    if (rel >= cpDist - 40 && car._prevRel < cpDist - 40) {
      car.nextCheckpoint += 1;
    }
  }
  // Lap line: rel wrapping from near the end back to near the start.
  if (car._prevRel !== undefined && car._prevRel > track.length - 120 && rel < 120 && car.nextCheckpoint === 3) {
    const now = raceTimeMs;
    const lapMs = now - car.lapStartTime;
    car.lastLapMs = lapMs;
    if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lap += 1;
    car.lapStartTime = now;
    car.nextCheckpoint = 0;
    if (car.lap > CONFIG.laps) {
      car.finished = true;
      car.finishMs = now;
      car.lap = CONFIG.laps;
    }
  }
  car._prevRel = rel;
}

// Where the car stands in the race: total progress = completed laps plus
// distance along the current lap. Higher is further ahead.
export function raceProgress(car, track) {
  const lapDone = Math.min(car.lap, CONFIG.laps) - 1;
  const rel = ((car.s % track.length) + track.length) % track.length;
  return lapDone * track.length + rel + (car.finished ? 1e9 : 0);
}
