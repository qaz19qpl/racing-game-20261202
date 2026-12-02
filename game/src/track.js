// The circuit: a closed Catmull-Rom spline through CONFIG.TRACK_POINTS,
// sampled into a centreline the cars, the camera and the renderer share.
// Every sample knows its position, tangent and curvature, so a car can ask
// "where am I on the track?" and "how sharp is the corner ahead?" cheaply.
import { CONFIG, TRACK_POINTS } from './config.js';

// Samples around the loop. Dense enough that the nearest-sample search
// stays smooth at racing speed.
const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const u = (i / SAMPLES) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p = catmullRom(pts[(seg - 1 + n) % n], pts[seg], pts[(seg + 1) % n], pts[(seg + 2) % n], t);
    samples.push({ x: p[0], y: p[1], angle: 0, curve: 0, dist: 0 });
  }
  // Tangents, curvature and cumulative distance along the loop.
  let total = 0;
  for (let i = 0; i < SAMPLES; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % SAMPLES];
    const c = samples[(i + 2) % SAMPLES];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    a.angle = Math.atan2(dy, dx);
    const d1 = Math.hypot(b.x - a.x, b.y - a.y);
    const d2 = Math.hypot(c.x - b.x, c.y - b.y);
    const turn = Math.atan2(
      (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x),
      (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y),
    );
    a.curve = turn / Math.max(d1, 1e-6);
    a.dist = total;
    total += d1;
    void d2;
  }
  // Normalise curvature so it reads as "how much the road bends here".
  const track = {
    samples,
    count: SAMPLES,
    length: total,
    // Start line: sample 0, at the bottom straight, heading east.
    startAngle: samples[0].angle,
    // Checkpoints at 25/50/75% of a lap, in sample indices.
    checkpoints: [0.25, 0.5, 0.75].map((f) => Math.floor(f * SAMPLES)),
    // Find the sample nearest (x, y), searching a window around `hint`
    // (the caller's last known index) so it stays O(window), not O(N).
    nearest(x, y, hint) {
      const W = 40;
      let best = hint;
      let bestD = Infinity;
      for (let k = -W; k <= W; k += 1) {
        const i = (((hint + k) % SAMPLES) + SAMPLES) % SAMPLES;
        const s = samples[i];
        const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d < bestD) { bestD = d; best = i; }
      }
      // If the window lost the car (teleport / big jump), fall back to a
      // full scan so the answer is never wildly wrong.
      if (bestD > 400 * 400) {
        for (let i = 0; i < SAMPLES; i += 1) {
          const s = samples[i];
          const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
          if (d < bestD) { bestD = d; best = i; }
        }
      }
      return { index: best, dist: Math.sqrt(bestD) };
    },
    // Lateral offset of (x, y) from the centreline at sample `index`:
    // positive is to the left of the direction of travel.
    lateral(x, y, index) {
      const s = samples[index];
      const dx = x - s.x;
      const dy = y - s.y;
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      return dx * nx + dy * ny;
    },
    // Point on (or beside) the centreline at arc distance `d` from the
    // start, with a lateral offset in track units.
    pointAt(d, lateral = 0) {
      const wrapped = ((d % total) + total) % total;
      // Binary search the sample whose cumulative distance brackets d.
      let lo = 0;
      let hi = SAMPLES - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (samples[mid].dist <= wrapped) lo = mid; else hi = mid - 1;
      }
      const a = samples[lo];
      const b = samples[(lo + 1) % SAMPLES];
      const segLen = (b.dist - a.dist + total) % total || 1;
      const t = Math.min(1, Math.max(0, (wrapped - a.dist) / segLen));
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      const angle = a.angle + (b.angle - a.angle) * t;
      return {
        x: x - Math.sin(angle) * lateral,
        y: y + Math.cos(angle) * lateral,
        angle,
        index: lo,
      };
    },
    // Sharpest bend in the next `ahead` units from arc distance `d`:
    // the AI brakes for this, and the HUD's corner warning reads it.
    maxCurveAhead(d, ahead) {
      const start = Math.floor((((d % total) + total) % total) / total * SAMPLES);
      const steps = Math.max(1, Math.floor(ahead / total * SAMPLES));
      let worst = 0;
      for (let k = 0; k < steps; k += 1) {
        const c = Math.abs(samples[(start + k) % SAMPLES].curve);
        if (c > worst) worst = c;
      }
      return worst;
    },
  };
  return track;
}

// Is (x, y) on the asphalt? Used for grip, drag and the off-track rumble.
export function onTrack(track, x, y, hintIndex) {
  const near = track.nearest(x, y, hintIndex);
  return { on: near.dist < CONFIG.halfWidth - 6, dist: near.dist, index: near.index };
}
