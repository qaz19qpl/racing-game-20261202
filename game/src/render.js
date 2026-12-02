// Everything the eye sees: the track painted once to an offscreen canvas,
// the cars drawn on top each frame, and the HUD (lap, position, speed,
// time, minimap) and the title / countdown / finish screens in canvas, so
// a screenshot always shows the whole game, interface included.
import { CONFIG, KMH } from './config.js';

const TAU = Math.PI * 2;

export function makeRenderer(canvas, track) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  // ---- the track, painted once -------------------------------------------
  const layer = document.createElement('canvas');
  layer.width = CONFIG.worldWidth;
  layer.height = CONFIG.worldHeight;
  const g = layer.getContext('2d');
  paintGround(g);
  paintTrack(g, track);
  paintDecor(g, track);

  function paintGround(g2) {
    // Sunset grass: a warm green with a soft vignette towards the edges.
    const grad = g2.createRadialGradient(1300, 850, 200, 1300, 850, 1900);
    grad.addColorStop(0, '#5d8a3c');
    grad.addColorStop(1, '#46692e');
    g2.fillStyle = grad;
    g2.fillRect(0, 0, CONFIG.worldWidth, CONFIG.worldHeight);
    // Mown stripes, like a real circuit's infield.
    g2.save();
    g2.globalAlpha = 0.08;
    g2.fillStyle = '#ffffff';
    for (let y = 0; y < CONFIG.worldHeight; y += 160) g2.fillRect(0, y, CONFIG.worldWidth, 80);
    g2.restore();
  }

  function paintTrack(g2, track) {
    const s = track.samples;
    const n = track.count;
    // Asphalt: a wide stroke of the centreline, then a darker inner stroke
    // so the road reads as a band with a lighter middle.
    const path = () => {
      g2.beginPath();
      g2.moveTo(s[0].x, s[0].y);
      for (let i = 1; i <= n; i += 1) g2.lineTo(s[i % n].x, s[i % n].y);
      g2.closePath();
    };
    g2.lineJoin = 'round';
    g2.lineCap = 'round';
    path();
    g2.strokeStyle = '#3a3f46';
    g2.lineWidth = CONFIG.halfWidth * 2 + 16;
    g2.stroke();
    path();
    g2.strokeStyle = '#4a4f58';
    g2.lineWidth = CONFIG.halfWidth * 2;
    g2.stroke();
    // Centre dashes.
    path();
    g2.strokeStyle = 'rgba(255,255,255,0.55)';
    g2.lineWidth = 4;
    g2.setLineDash([26, 34]);
    g2.stroke();
    g2.setLineDash([]);
    // Red-white curbs on the outside of the corners: short dashes along
    // both edges where the road bends hardest.
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i += 6) {
        const a = s[i];
        const b = s[(i + 3) % n];
        const curve = Math.abs(a.curve);
        if (curve < 0.00045) continue;
        const nx = -Math.sin(a.angle) * side;
        const ny = Math.cos(a.angle) * side;
        g2.strokeStyle = (Math.floor(i / 6) % 2 === 0) ? '#e8452c' : '#f5f0e6';
        g2.lineWidth = 10;
        g2.beginPath();
        g2.moveTo(a.x + nx * (CONFIG.halfWidth - 2), a.y + ny * (CONFIG.halfWidth - 2));
        g2.lineTo(b.x + nx * (CONFIG.halfWidth - 2), b.y + ny * (CONFIG.halfWidth - 2));
        g2.stroke();
      }
    }
    // Start / finish line: a checker band across the road at sample 0.
    const a = s[0];
    const nx = -Math.sin(a.angle);
    const ny = Math.cos(a.angle);
    const cell = 12;
    for (let r = -1; r < 2; r += 1) {
      for (let c = 0; c < 10; c += 1) {
        const lat = -CONFIG.halfWidth + c * (CONFIG.halfWidth * 2 / 10);
        const along = r * cell;
        const x = a.x + Math.cos(a.angle) * along + nx * lat;
        const y = a.y + Math.sin(a.angle) * along + ny * lat;
        g2.fillStyle = ((r + c) % 2 === 0) ? '#111111' : '#f5f0e6';
        g2.save();
        g2.translate(x, y);
        g2.rotate(a.angle);
        g2.fillRect(-cell / 2, -CONFIG.halfWidth / 10, cell, CONFIG.halfWidth / 5 + 1);
        g2.restore();
      }
    }
    // Corner numbers at the sharpest bends, painted on the asphalt.
    const corners = [];
    for (let i = 0; i < n; i += 1) {
      if (Math.abs(s[i].curve) > 0.0011 && (corners.length === 0 || i - corners[corners.length - 1] > 90)) corners.push(i);
    }
    g2.fillStyle = 'rgba(255,255,255,0.75)';
    g2.font = 'bold 44px system-ui, sans-serif';
    g2.textAlign = 'center';
    g2.textBaseline = 'middle';
    corners.slice(0, 6).forEach((idx, k) => {
      const p = s[idx];
      g2.fillText(String(k + 1), p.x, p.y);
    });
  }

  function paintDecor(g2, track) {
    // Trees dotted around the infield and outside, kept off the asphalt.
    let seed = 12345;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 90; i += 1) {
      const x = rand() * CONFIG.worldWidth;
      const y = rand() * CONFIG.worldHeight;
      const near = track.nearest(x, y, Math.floor(rand() * track.count));
      if (near.dist < CONFIG.halfWidth + 70) continue;
      g2.fillStyle = '#2f5d23';
      g2.beginPath(); g2.arc(x, y, 16 + rand() * 10, 0, TAU); g2.fill();
      g2.fillStyle = '#3f7a2e';
      g2.beginPath(); g2.arc(x - 4, y - 4, 11 + rand() * 7, 0, TAU); g2.fill();
    }
    // A grandstand block beside the start straight.
    g2.fillStyle = '#7a5a34';
    g2.fillRect(430, 1150, 260, 60);
    g2.fillStyle = '#9c7648';
    for (let i = 0; i < 6; i += 1) g2.fillRect(440 + i * 42, 1158, 30, 44);
    g2.fillStyle = '#e8e2d4';
    g2.font = 'bold 26px system-ui, sans-serif';
    g2.textAlign = 'center';
    g2.fillText('EMBER GP', 560, 1140);
  }

  // ---- per-frame drawing -------------------------------------------------
  const particles = []; // tyre smoke and sparks, world coordinates

  function drawCar(c, car, isPlayer) {
    c.save();
    c.translate(car.x, car.y);
    c.rotate(car.angle);
    // Shadow.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(c, -24, -13, 48, 28, 9);
    c.fill();
    // Body: a long nose, a cabin, a rear wing — one silhouette per car,
    // told apart by colour.
    c.fillStyle = car.def.dark;
    roundRect(c, -26, -14, 52, 28, 8);
    c.fill();
    c.fillStyle = car.def.color;
    roundRect(c, -25, -12, 50, 24, 7);
    c.fill();
    // Nose stripe and cabin.
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fillRect(-2, -8, 20, 16);
    c.fillStyle = '#1c2430';
    roundRect(c, -6, -9, 16, 18, 4);
    c.fill();
    // Rear wing.
    c.fillStyle = car.def.dark;
    c.fillRect(-27, -15, 6, 30);
    // Wheels: four dark blocks, spinning hinted by a lighter hub line.
    c.fillStyle = '#14181d';
    for (const [wx, wy] of [[16, -14], [16, 12], [-16, -14], [-16, 12]]) {
      c.fillRect(wx - 5, wy - 3, 10, 6);
    }
    // Number on the roof, so the field reads at a glance.
    c.fillStyle = '#ffffff';
    c.font = 'bold 13px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(car.def.number), 2, 0);
    c.restore();
    // Player marker: a small chevron above the car.
    if (isPlayer) {
      c.save();
      c.translate(car.x, car.y - 34);
      c.fillStyle = '#ffd23c';
      c.beginPath();
      c.moveTo(0, 8); c.lineTo(-8, -4); c.lineTo(8, -4); c.closePath();
      c.fill();
      c.restore();
    }
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawParticles(c, dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      c.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.5;
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (1 + (p.maxLife - p.life) * 0.6), 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  function spawnSmoke(car) {
    if (car.smoke > 0 && Math.random() < 0.6) {
      const bx = car.x - Math.cos(car.angle) * 22;
      const by = car.y - Math.sin(car.angle) * 22;
      particles.push({
        x: bx + (Math.random() - 0.5) * 14, y: by + (Math.random() - 0.5) * 14,
        vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
        size: 7 + Math.random() * 6, life: 0.7, maxLife: 0.7,
        color: car.offTrack ? '#b09a7a' : '#d8d8d8',
      });
    }
  }

  // ---- HUD ----------------------------------------------------------------
  function fmtTime(ms) {
    if (ms === null || ms === undefined) return '--:--.---';
    const m = Math.floor(ms / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const t = Math.floor(ms % 1000);
    return `${m}:${String(s).padStart(2, '0')}.${String(t).padStart(3, '0')}`;
  }

  function ordinal(n) {
    return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
  }

  function drawHud(c, state) {
    const { player, position, raceTimeMs, countdown, paused } = state;
    // Top-left: lap and position.
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.fillStyle = 'rgba(10,14,20,0.62)';
    roundRect(c, 16, 14, 218, 92, 12);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 30px system-ui, sans-serif';
    c.fillText(`LAP ${Math.min(player.lap, CONFIG.laps)}/${CONFIG.laps}`, 30, 48);
    c.font = 'bold 24px system-ui, sans-serif';
    c.fillStyle = position === 1 ? '#ffd23c' : '#ffffff';
    c.fillText(ordinal(position), 30, 82);
    c.fillStyle = '#c8d2dc';
    c.font = '16px system-ui, sans-serif';
    c.fillText('POSITION', 92, 80);
    // Top-right: race time and best lap.
    c.textAlign = 'right';
    c.fillStyle = 'rgba(10,14,20,0.62)';
    roundRect(c, W - 234, 14, 218, 92, 12);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 26px system-ui, sans-serif';
    c.fillText(fmtTime(raceTimeMs), W - 30, 48);
    c.fillStyle = '#c8d2dc';
    c.font = '16px system-ui, sans-serif';
    c.fillText(`BEST ${fmtTime(player.bestLapMs)}`, W - 30, 80);
    // Bottom-right: big speed readout.
    c.fillStyle = 'rgba(10,14,20,0.62)';
    roundRect(c, W - 190, H - 96, 174, 80, 12);
    c.fill();
    c.textAlign = 'right';
    c.fillStyle = '#ffffff';
    c.font = 'bold 44px system-ui, sans-serif';
    c.fillText(String(Math.round(Math.max(0, player.speed) * KMH)), W - 66, H - 34);
    c.fillStyle = '#c8d2dc';
    c.font = '16px system-ui, sans-serif';
    c.fillText('km/h', W - 28, H - 34);
    // Off-track warning.
    if (player.offTrack && !paused) {
      c.textAlign = 'center';
      c.fillStyle = '#ffb03c';
      c.font = 'bold 22px system-ui, sans-serif';
      c.fillText('OFF TRACK — back on the asphalt!', W / 2, H - 118);
    }
    // Minimap, bottom-left: the whole circuit with the cars as dots.
    const mw = 190;
    const mh = 124;
    const mx = 16;
    const my = H - mh - 16;
    c.fillStyle = 'rgba(10,14,20,0.62)';
    roundRect(c, mx, my, mw, mh, 12);
    c.fill();
    const sx = mw / CONFIG.worldWidth;
    const sy = mh / CONFIG.worldHeight;
    c.save();
    c.translate(mx, my);
    c.strokeStyle = '#8a929c';
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(track.samples[0].x * sx, track.samples[0].y * sy);
    for (let i = 1; i <= track.count; i += 1) {
      c.lineTo(track.samples[i % track.count].x * sx, track.samples[i % track.count].y * sy);
    }
    c.closePath();
    c.stroke();
    for (const car of state.cars) {
      c.fillStyle = car.def.color;
      c.beginPath();
      c.arc(car.x * sx, car.y * sy, car === player ? 6 : 4, 0, TAU);
      c.fill();
      if (car === player) {
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2;
        c.stroke();
      }
    }
    c.restore();
    // Countdown lights.
    if (countdown !== null && countdown > 0) {
      const lit = 3 - Math.floor(countdown / CONFIG.countdownStep);
      c.textAlign = 'center';
      for (let i = 0; i < 3; i += 1) {
        c.fillStyle = i < lit ? '#ff3b30' : 'rgba(255,255,255,0.25)';
        c.beginPath();
        c.arc(W / 2 - 56 + i * 56, 120, 22, 0, TAU);
        c.fill();
        c.strokeStyle = 'rgba(0,0,0,0.5)';
        c.lineWidth = 3;
        c.stroke();
      }
      c.fillStyle = '#ffffff';
      c.font = 'bold 64px system-ui, sans-serif';
      c.fillText(String(3 - lit), W / 2, 230);
    }
  }

  function drawTitle(c, bestMs) {
    c.fillStyle = 'rgba(8,10,16,0.55)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#ffd23c';
    c.font = 'bold 84px system-ui, sans-serif';
    c.fillText('EMBER GP', W / 2, 190);
    c.fillStyle = '#ffffff';
    c.font = 'bold 30px system-ui, sans-serif';
    c.fillText('SUNSET CIRCUIT  ·  3 LAPS  ·  4 CARS', W / 2, 240);
    c.font = '20px system-ui, sans-serif';
    c.fillStyle = '#dfe6ec';
    c.fillText('Out-brake the field into the hairpin. Mind the curbs. Win the race.', W / 2, 282);
    c.font = 'bold 22px system-ui, sans-serif';
    c.fillStyle = '#ffffff';
    c.fillText('↑ / W  accelerate      ↓ / S  brake & reverse', W / 2, 360);
    c.fillText('← → / A D  steer      SPACE  handbrake drift', W / 2, 394);
    c.fillText('P  pause      M  mute      R  restart', W / 2, 428);
    if (bestMs !== null && bestMs !== undefined) {
      c.fillStyle = '#ffd23c';
      c.font = 'bold 20px system-ui, sans-serif';
      c.fillText(`BEST LAP ${fmtTime(bestMs)}`, W / 2, 478);
    }
    // Start button, clickable with the mouse too.
    c.fillStyle = '#ff5a3c';
    roundRect(c, W / 2 - 150, 520, 300, 64, 12);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 30px system-ui, sans-serif';
    c.fillText('START RACE', W / 2, 563);
    c.fillStyle = '#c8d2dc';
    c.font = '18px system-ui, sans-serif';
    c.fillText('or press ENTER', W / 2, 620);
    return { x: W / 2 - 150, y: 520, w: 300, h: 64 };
  }

  function drawPaused(c) {
    c.fillStyle = 'rgba(8,10,16,0.6)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#ffffff';
    c.font = 'bold 56px system-ui, sans-serif';
    c.fillText('PAUSED', W / 2, H / 2 - 10);
    c.font = '20px system-ui, sans-serif';
    c.fillStyle = '#dfe6ec';
    c.fillText('P to resume  ·  R to restart the race', W / 2, H / 2 + 34);
  }

  function drawFinish(c, state) {
    const { results, player } = state;
    c.fillStyle = 'rgba(8,10,16,0.68)';
    c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    const place = results.findIndex((r) => r.car === player) + 1;
    c.fillStyle = place === 1 ? '#ffd23c' : '#ffffff';
    c.font = 'bold 60px system-ui, sans-serif';
    c.fillText(place === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(place).toUpperCase()}`, W / 2, 150);
    c.fillStyle = '#dfe6ec';
    c.font = '22px system-ui, sans-serif';
    c.fillText(`Race time ${fmtTime(player.finishMs)}   ·   Best lap ${fmtTime(player.bestLapMs)}`, W / 2, 192);
    // Results table.
    const x0 = W / 2 - 260;
    const y0 = 240;
    c.textAlign = 'left';
    c.font = 'bold 24px system-ui, sans-serif';
    results.forEach((r, i) => {
      const y = y0 + i * 52;
      c.fillStyle = i === 0 ? 'rgba(255,210,60,0.22)' : 'rgba(255,255,255,0.07)';
      roundRect(c, x0, y - 30, 520, 44, 8);
      c.fill();
      c.fillStyle = r.car.def.color;
      c.beginPath();
      c.arc(x0 + 26, y - 8, 10, 0, TAU);
      c.fill();
      c.fillStyle = '#ffffff';
      c.fillText(`${i + 1}.  ${r.car.def.name}  #${r.car.def.number}`, x0 + 48, y);
      c.textAlign = 'right';
      c.fillStyle = '#c8d2dc';
      c.fillText(r.gap, x0 + 500, y);
      c.textAlign = 'left';
    });
    c.textAlign = 'center';
    c.fillStyle = '#ff5a3c';
    roundRect(c, W / 2 - 150, 500, 300, 64, 12);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = 'bold 28px system-ui, sans-serif';
    c.fillText('RACE AGAIN', W / 2, 542);
    c.fillStyle = '#c8d2dc';
    c.font = '18px system-ui, sans-serif';
    c.fillText('or press R', W / 2, 600);
    return { x: W / 2 - 150, y: 500, w: 300, h: 64 };
  }

  return {
    W,
    H,
    // One full frame. `camera` is {x, y, scale}; state carries the screen
    // being shown and everything the HUD needs.
    frame(camera, state, dt) {
      ctx.clearRect(0, 0, W, H);
      // Sky gradient behind the world (visible at the world edges).
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#2b1d3a');
      sky.addColorStop(1, '#7a3b2e');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(camera.scale, camera.scale);
      ctx.translate(-camera.x, -camera.y);
      ctx.drawImage(layer, 0, 0);
      for (const car of state.cars) spawnSmoke(car);
      drawParticles(ctx, dt);
      // Draw the cars furthest back first so overlaps look right.
      const sorted = [...state.cars].sort((a, b) => a.y - b.y);
      for (const car of sorted) drawCar(ctx, car, car === state.player);
      ctx.restore();
      if (state.screen === 'title') state.titleButton = drawTitle(ctx, state.bestMs);
      else if (state.screen === 'racing' || state.screen === 'countdown') {
        drawHud(ctx, state);
        if (state.screen === 'countdown') {
          // Dim the world a touch while the lights count down.
          ctx.fillStyle = 'rgba(8,10,16,0.18)';
          ctx.fillRect(0, 0, W, H);
          drawHud(ctx, state);
        }
      } else if (state.screen === 'paused') {
        drawHud(ctx, state);
        drawPaused(ctx);
      } else if (state.screen === 'finished') {
        drawHud(ctx, state);
        state.finishButton = drawFinish(ctx, state);
      }
    },
    fmtTime,
    ordinal,
  };
}
