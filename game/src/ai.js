// The AI rivals: each one steers at a point on the racing line ahead of
// it, brakes for the corner after that point, and keeps its own lane offset
// so the field spreads out instead of queueing nose to tail. A little
// rubber-banding keeps the race close for the whole three laps.
import { CONFIG } from './config.js';

export function makeAiDriver(car) {
  return {
    car,
    // The rival's own line offset wanders slowly, like a driver picking
    // different lines through a corner.
    wander: 0,
    wanderTarget: car.def.offset,
    wanderTimer: 0,
  };
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function driveAi(driver, dt, track, playerProgress, myProgress, raceTimeMs) {
  const car = driver.car;
  const cfg = CONFIG;
  void raceTimeMs;

  // Pick a new line offset every few seconds.
  driver.wanderTimer -= dt;
  if (driver.wanderTimer <= 0) {
    driver.wanderTimer = 2 + Math.random() * 3;
    driver.wanderTarget = car.def.offset + (Math.random() - 0.5) * 44;
  }
  driver.wander += (driver.wanderTarget - driver.wander) * Math.min(1, dt * 0.8);

  // Look ahead further the faster we go, and aim at that point on our line.
  const speed = Math.max(0, car.speed);
  const lookahead = 90 + speed * 0.55;
  const rel = ((car.s % track.length) + track.length) % track.length;
  const target = track.pointAt(rel + lookahead, driver.wander);
  const wantAngle = Math.atan2(target.y - car.y, target.x - car.x);
  const steer = Math.max(-1, Math.min(1, angleDiff(wantAngle, car.angle) * 1.6));

  // Corner speed: the sharper the bend ahead, the slower the target.
  // Centripetal limit v = sqrt(a / curvature); a skilled driver brakes
  // later and carries more speed through it.
  const curve = track.maxCurveAhead(rel + lookahead * 0.5, 320);
  const cornerSpeed = Math.sqrt(950 / Math.max(curve, 0.0004));
  let targetSpeed = Math.min(cfg.maxSpeed, cornerSpeed * (0.82 + car.def.skill * 0.28));

  // Rubber-band: a rival the player dropped pulls a little harder, one
  // that pulled away eases off, so the field stays in sight.
  const gap = playerProgress - myProgress;
  if (gap > 250) targetSpeed *= 1 + Math.min(cfg.rubberBand, gap / 9000);
  else if (gap < -250) targetSpeed *= 1 - Math.min(cfg.rubberBand, -gap / 9000);

  // The start: hold still until the lights go out, then launch.
  const throttle = speed < targetSpeed ? 1 : 0;
  const brake = speed > targetSpeed + 25 ? 1 : 0;
  return { throttle, brake, steer, handbrake: false };
}

// The same brain drives the player's car for the staged screenshots, so a
// screenshot can show a real race in progress with no human at the keys.
// The caller keeps one driver per car so its line choice stays steady.
export function driveAutopilot(driver, dt, track) {
  return driveAi(driver, dt, track, 0, 0, 0);
}
