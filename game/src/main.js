// EMBER GP — Sunset Circuit. Boot, the frame loop, the screen state
// machine (title → countdown → racing → finished, with pause), the camera,
// the race clock and the standings. Screenshots are staged from the URL:
//   ?shot=title   the title screen
//   ?shot=race    a real race in progress, autopilot driving your car
//   ?shot=finish  the results screen after a full autopilot race
import { CONFIG, CARS } from './config.js';
import { buildTrack } from './track.js';
import { makeCar, stepCar, raceProgress } from './car.js';
import { makeAiDriver, driveAi, driveAutopilot } from './ai.js';
import { makeRenderer } from './render.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // title | race | finish | null
const SEED = Number(params.get('seed') || '1');

// A tiny seeded RNG so a staged screenshot is the same race every time
// the driver runs it (the live game uses Math.random as usual).
let seedState = (SEED * 2654435761) >>> 0;
function seededRandom() {
  seedState = (seedState * 1664525 + 1013904223) >>> 0;
  return seedState / 4294967296;
}
if (SHOT) Math.random = seededRandom;

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const track = buildTrack();
const renderer = makeRenderer(canvas, track);
const audio = makeAudio();
const input = makeInput();
input.attachCanvas(canvas);

const BEST_KEY = 'ember-gp-best-lap-ms';
let bestMs = null;
try {
  const saved = Number(localStorage.getItem(BEST_KEY));
  if (Number.isFinite(saved) && saved > 0) bestMs = saved;
} catch { /* private mode: no best lap kept */ }

let cars = [];
let drivers = []; // AI brains, one per car (the player gets one only in autopilot)
let player = null;
let screen = 'title'; // title | countdown | racing | paused | finished
let countdown = null; // seconds left on the start lights
let raceTimeMs = 0;
let lastBeep = -1;
let camera = { x: 1300, y: 850, scale: 0.5 };
let results = [];
let shotReady = false;
let autopilot = false;

function setupRace() {
  cars = CARS.map((def, i) => makeCar(def, track, i));
  drivers = cars.map((car) => makeAiDriver(car));
  player = cars[0];
  raceTimeMs = 0;
  countdown = null;
  results = [];
  for (const car of cars) {
    car.lapStartTime = 0;
    car._prevIndex = 0;
    car._prevRel = undefined;
    car._s = undefined;
    car._sRaw = undefined;
  }
}

function currentPosition() {
  const ordered = [...cars].sort((a, b) => raceProgress(b, track) - raceProgress(a, track));
  return ordered.indexOf(player) + 1;
}

function buildResults() {
  const ordered = [...cars].sort((a, b) => (a.finishMs ?? Infinity) - (b.finishMs ?? Infinity));
  const winnerMs = ordered[0].finishMs ?? raceTimeMs;
  return ordered.map((car) => ({
    car,
    gap: car === ordered[0]
      ? fmtGap(0)
      : (car.finishMs ? `+${fmtGap(car.finishMs - winnerMs)}` : 'DNF'),
  }));
}

function fmtGap(ms) {
  const s = Math.floor(ms / 1000);
  const t = Math.floor(ms % 1000);
  return `${s}.${String(t).padStart(3, '0')}`;
}

function startCountdown() {
  screen = 'countdown';
  countdown = CONFIG.countdownStep * 3;
  lastBeep = -1;
  statusEl.textContent = 'Lights out in 3… 2… 1…';
}

function startRace() {
  setupRace();
  startCountdown();
}

function finishRace() {
  screen = 'finished';
  results = buildResults();
  results.forEach((r, i) => { r.car.finishedPlace = i + 1; });
  if (player.bestLapMs !== null && (bestMs === null || player.bestLapMs < bestMs)) {
    bestMs = player.bestLapMs;
    try { localStorage.setItem(BEST_KEY, String(bestMs)); } catch { /* ignore */ }
  }
  audio.finish();
  statusEl.textContent = `Finished ${renderer.ordinal(results.findIndex((r) => r.car === player) + 1)} — press R to race again`;
}

// ---- screenshot staging ---------------------------------------------------
// A staged shot fast-forwards a real autopilot race in fixed steps, then
// freezes on the frame the screenshot wants. No hand-drawn mock: the
// pixels are the game running.
function stageShot() {
  if (!SHOT) return;
  autopilot = true;
  setupRace();
  if (SHOT === 'title') {
    screen = 'title';
    shotReady = true;
    return;
  }
  // Race the whole field with the autopilot until the wanted moment.
  screen = 'racing';
  const dt = 1 / 60;
  const wantMs = SHOT === 'finish' ? Infinity : 34000;
  let t = 0;
  let guard = 0;
  while (t < wantMs && guard < 60 * 300) {
    stepRace(dt);
    t += dt * 1000;
    guard += 1;
    if (SHOT === 'finish' && cars.every((c) => c.finished)) break;
  }
  if (SHOT === 'finish') {
    // Let every car cross the line so the table is complete.
    let extra = 0;
    while (cars.some((c) => !c.finished) && extra < 60 * 60) {
      stepRace(dt);
      extra += 1;
    }
    finishRace();
  }
  shotReady = true;
}

function stepRace(dt) {
  raceTimeMs += dt * 1000;
  const playerProgress = raceProgress(player, track);
  for (let i = 0; i < cars.length; i += 1) {
    const car = cars[i];
    if (car.finished) continue;
    const driver = drivers[i];
    const inputState = i === 0 && !autopilot
      ? input.drive()
      : driveAi(driver, dt, track, playerProgress, raceProgress(car, track), raceTimeMs);
    const prevLap = car.lap;
    const prevCp = car.nextCheckpoint;
    stepCar(car, inputState, dt, track, raceTimeMs);
    if (i === 0) {
      if (car.nextCheckpoint > prevCp) audio.checkpoint();
      if (car.lap > prevLap && car.lap <= CONFIG.laps) audio.checkpoint();
    }
  }
  // The race ends when every car has finished, or when the player finished
  // and the rest have had 20 seconds to catch up.
  if (player.finished && screen === 'racing') {
    const allDone = cars.every((c) => c.finished);
    const graceOver = raceTimeMs - player.finishMs > 20000;
    if (allDone || graceOver) finishRace();
  }
  // Engine sound follows the player's speed.
  audio.update(
    Math.max(0, player.speed) / CONFIG.maxSpeed,
    player.drifting || player.offTrack,
    screen === 'racing',
  );
}

// ---- frame loop -----------------------------------------------------------
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;

  // One-shot keys and clicks, read once per frame.
  const enter = input.wasPressed('enter');
  const pauseKey = input.wasPressed('pause');
  const muteKey = input.wasPressed('mute');
  const restartKey = input.wasPressed('restart');
  const clicks = input.takeClicks();

  if (muteKey) {
    const muted = audio.toggleMute();
    statusEl.textContent = muted ? 'Sound muted (M to unmute)' : 'Sound on';
  }
  if (enter || clicks.length > 0) audio.unlock();

  const inButton = (b) => b && clicks.some((c) => c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h);

  if (screen === 'title') {
    if (enter || inButton(uiButtons.titleButton)) startRace();
  } else if (screen === 'countdown') {
    countdown -= dt;
    const beep = 3 - Math.ceil(countdown / CONFIG.countdownStep);
    if (beep !== lastBeep && beep >= 0 && beep < 3) { audio.countBeep(false); lastBeep = beep; }
    if (countdown <= 0) {
      screen = 'racing';
      audio.countBeep(true);
      statusEl.textContent = 'GO! 3 laps — first to the line wins';
    }
  } else if (screen === 'racing') {
    if (pauseKey) { screen = 'paused'; statusEl.textContent = 'Paused — P to resume'; }
    else if (restartKey) startRace();
    else stepRace(dt);
  } else if (screen === 'paused') {
    if (pauseKey) { screen = 'racing'; statusEl.textContent = 'Racing'; }
    else if (restartKey) startRace();
  } else if (screen === 'finished') {
    if (restartKey || inButton(uiButtons.finishButton)) startRace();
  }

  // Camera: follow the player, eased, zoomed out a little at speed so the
  // road ahead stays visible. On the title screen it rests over the grid.
  const focus = screen === 'title' ? { x: 560, y: 1240 } : { x: player.x, y: player.y };
  const targetScale = screen === 'title'
    ? 0.45
    : 0.98 - Math.min(0.14, Math.max(0, player.speed) / CONFIG.maxSpeed * 0.14);
  camera.x += (focus.x - camera.x) * Math.min(1, dt * 4);
  camera.y += (focus.y - camera.y) * Math.min(1, dt * 4);
  camera.scale += (targetScale - camera.scale) * Math.min(1, dt * 2);

  const frameState = {
    screen,
    cars,
    player,
    position: currentPosition(),
    raceTimeMs,
    countdown,
    paused: screen === 'paused',
    results,
    bestMs,
    titleButton: uiButtons.titleButton,
    finishButton: uiButtons.finishButton,
  };
  renderer.frame(camera, frameState, dt);
  uiButtons.titleButton = frameState.titleButton ?? null;
  uiButtons.finishButton = frameState.finishButton ?? null;
  input.endFrame();
  if (shotReady) window.__shotReady = true;
}

// The renderer reports the clickable buttons on the frame state it was
// handed; keep them alive across frames so a click can find them.
const uiButtons = { titleButton: null, finishButton: null };

setupRace();
screen = 'title';
if (SHOT) stageShot();
requestAnimationFrame(frame);
