// Lantern Coast Courier — main loop and mission logic.
//
// One shift, three jobs: thread the lantern rings, drop the parcel into
// the beacon meadow, then land on the strip before dark. Fuel and hull
// carry across all three, so how you fly the first job decides whether
// the last one is comfortable or desperate.

import { WORLD, MISSIONS, RINGS, clamp, wrapAngle } from './config.js';
import { terrainHeight, groundHeight } from './world.js';
import { freshPlane, stepPlane, touchdown } from './flight.js';
import { Camera, drawScene } from './render.js';
import { drawHud, drawCockpit } from './hud.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  mode: 'title', // title | playing | paused | crashed | complete
  camera: 'chase',
  plane: freshPlane(),
  missionIndex: 0,
  ringIndex: 0,
  ringPrevSide: null,
  cargo: { state: 'aboard', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, reloadAt: 0 },
  score: 0,
  best: Number(localStorage.getItem('lantern-coast-best') || 0),
  elapsed: 0,
  time: 0,
  dusk: 0.18,
  toast: null,
  particles: [],
  help: false,
  muted: false,
  crashReason: '',
  grade: '',
  target: null,
};

function toast(text, seconds = 2.6) {
  state.toast = { text, until: state.time + seconds };
}

function currentTarget() {
  if (state.missionIndex === 0) {
    const ring = RINGS[state.ringIndex];
    return ring ? { x: ring.x, y: ring.y, z: ring.z } : null;
  }
  if (state.missionIndex === 1) {
    const dz = WORLD.dropZone;
    return { x: dz.x, y: terrainHeight(dz.x, dz.z) + 30, z: dz.z };
  }
  if (state.missionIndex === 2) {
    const rw = WORLD.runway;
    return { x: rw.x, y: rw.elevation + 24, z: rw.z - rw.length / 2 + 160 };
  }
  return null;
}

function burst(x, y, z, color, count = 26, spread = 26) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * spread;
    state.particles.push({
      x, y, z,
      vx: Math.cos(a) * v, vy: Math.random() * spread * 0.7, vz: Math.sin(a) * v,
      life: 0.9 + Math.random() * 0.7, age: 0, color,
      size: 2 + Math.random() * 3.4,
    });
  }
}

function startShift() {
  state.plane = freshPlane();
  state.missionIndex = 0;
  state.ringIndex = 0;
  state.ringPrevSide = null;
  state.cargo = { state: 'aboard', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, reloadAt: 0 };
  state.score = 0;
  state.elapsed = 0;
  state.dusk = 0.18;
  state.particles = [];
  state.mode = 'playing';
  state.camera = 'chase';
  toast('Job 1 — thread the gold ring!', 3.2);
  sound.ensure();
  sound.chime('click');
}

function finishShift(quality) {
  const p = state.plane;
  const fuelBonus = Math.round(p.fuel * 600);
  const hullBonus = Math.round(p.hull * 500);
  const timeBonus = Math.max(0, Math.round(900 - state.elapsed * 1.6));
  state.score += fuelBonus + hullBonus + timeBonus + (quality === 'greased' ? 400 : 150);
  state.grade =
    state.score >= 5200 ? 'S — Harbour legend' :
    state.score >= 4300 ? 'A — Lantern ace' :
    state.score >= 3400 ? 'B — Steady courier' :
    state.score >= 2400 ? 'C — Parcel delivered' : 'D — Home, somehow';
  state.bonusLines = [
    `Touchdown (${quality})  +${quality === 'greased' ? 400 : 150}`,
    `Fuel remaining  +${fuelBonus}`,
    `Hull intact  +${hullBonus}`,
    `Before dark  +${timeBonus}`,
  ];
  if (state.score > state.best) {
    state.best = state.score;
    try { localStorage.setItem('lantern-coast-best', String(state.best)); } catch { /* private mode */ }
  }
  state.mode = 'complete';
  sound.chime('landed');
}

function crash(reason) {
  state.crashReason = reason;
  state.mode = 'crashed';
  const p = state.plane;
  burst(p.x, p.y + 4, p.z, '#ff8a5c', 46, 34);
  burst(p.x, p.y + 4, p.z, '#5d6a72', 30, 20);
  sound.chime('crash');
}

function dropCargo() {
  if (state.mode !== 'playing' || state.missionIndex !== 1) return;
  const c = state.cargo, p = state.plane;
  if (c.state !== 'aboard') return;
  c.state = 'falling';
  c.x = p.x; c.y = p.y - 4; c.z = p.z;
  c.vx = Math.sin(p.heading) * p.speed * 0.92;
  c.vz = Math.cos(p.heading) * p.speed * 0.92;
  c.vy = p.verticalSpeed * 0.6;
  toast('Parcel away!', 1.8);
  sound.chime('drop');
}

function updateCargo(dt) {
  const c = state.cargo;
  if (c.state === 'falling') {
    c.vy = Math.max(c.vy - 16 * dt, -8.5); // parachute terminal velocity
    const drag = Math.exp(-dt * 0.55);
    c.vx *= drag; c.vz *= drag;
    c.vx += Math.sin(state.time * 0.7) * dt * 2.2; // harbour breeze
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    const ground = groundHeight(c.x, c.z);
    if (c.y <= ground + 2) {
      c.y = ground + 2;
      const dz = WORLD.dropZone;
      const dist = Math.hypot(c.x - dz.x, c.z - dz.z);
      if (dist <= dz.radius) {
        const points = Math.round(500 + (1 - dist / dz.radius) * 700);
        state.score += points;
        c.state = 'delivered';
        burst(c.x, c.y + 8, c.z, '#ffc93c', 38, 30);
        toast(dist < dz.radius * 0.25 ? `Bullseye! +${points}` : `Parcel delivered! +${points}`, 3);
        sound.chime('cargoHit');
        state.missionIndex = 2;
        setTimeout(() => { if (state.mode === 'playing') toast('Job 3 — land on the runway', 3.2); }, 1600);
      } else {
        c.state = 'gone';
        c.reloadAt = state.time + 6;
        burst(c.x, c.y + 4, c.z, '#cbb98a', 20, 16);
        toast(`Missed by ${Math.round(dist - dz.radius)} m — spare parcel in 6 s`, 3);
      }
    }
  } else if (c.state === 'gone' && state.time >= c.reloadAt && state.missionIndex === 1) {
    c.state = 'aboard';
    toast('Spare parcel loaded — line up again', 2.6);
    sound.chime('click');
  }
}

function updateRings() {
  if (state.missionIndex !== 0) return;
  const ring = RINGS[state.ringIndex];
  if (!ring) return;
  const p = state.plane;
  const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
  const side = (p.x - ring.x) * nx + (p.z - ring.z) * nz;
  if (state.ringPrevSide !== null && state.ringPrevSide < 0 && side >= 0) {
    const radial = Math.hypot(
      (p.x - ring.x) - nx * side,
      p.y - ring.y,
      (p.z - ring.z) - nz * side,
    );
    if (radial < ring.r) {
      const centreBonus = Math.round((1 - radial / ring.r) * 160);
      state.score += 300 + centreBonus;
      burst(ring.x, ring.y, ring.z, '#ffc93c', 34, 34);
      sound.chime('ring');
      state.ringIndex += 1;
      state.ringPrevSide = null;
      if (state.ringIndex >= RINGS.length) {
        state.missionIndex = 1;
        toast('Rings done! Job 2 — drop the parcel (SPACE)', 3.6);
      } else {
        toast(`Ring ${state.ringIndex} of ${RINGS.length}  +${300 + centreBonus}`, 2.2);
      }
      return;
    }
  }
  state.ringPrevSide = side;
}

function updateTouchdown() {
  const p = state.plane;
  const verdict = touchdown(p);
  if (!verdict) return;
  if (verdict.kind === 'landed' && state.missionIndex === 2) {
    p.y = WORLD.runway.elevation + 2.2;
    p.grounded = true;
    burst(p.x, p.y + 2, p.z, '#e8dcc0', 30, 18);
    finishShift(verdict.quality);
    return;
  }
  if (verdict.kind === 'crashed') {
    p.hull = 0;
    crash(verdict.quality === 'ditched'
      ? 'You ditched in the harbour. The parcels are soggy, the pilot is fine.'
      : 'You met the island faster than the island preferred.');
    return;
  }
  // A survivable arrival before the final job: bounce back into the air
  // with a dented hull and a clear message, rather than ending the shift.
  p.hull = Math.max(0.08, p.hull - (verdict.kind === 'landed' ? 0.05 : 0.24));
  p.y = groundHeight(p.x, p.z) + 42;
  p.pitch = 0.14;
  p.roll *= 0.3;
  p.speed = Math.max(p.speed, 44);
  p.throttle = Math.max(p.throttle, 0.72);
  burst(p.x, p.y - 30, p.z, '#cbb98a', 24, 20);
  toast(verdict.kind === 'landed'
    ? 'Lovely landing — but jobs remain. Back to work!'
    : 'Rough arrival! Hull dented, airborne again.', 3);
  sound.chime('crash');
}

const input = new Input(canvas, (action) => {
  sound.ensure();
  if (action === 'confirm' || action === 'pointer') {
    if (state.mode === 'title' || state.mode === 'crashed' || state.mode === 'complete') {
      if (action === 'confirm' || state.mode === 'title') startShift();
    } else if (state.mode === 'paused' && action === 'confirm') state.mode = 'playing';
  } else if (action === 'drop') dropCargo();
  else if (action === 'camera') {
    state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    toast(state.camera === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.4);
  } else if (action === 'pause') {
    if (state.mode === 'playing') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'playing';
  } else if (action === 'mute') {
    state.muted = !state.muted;
    sound.setMuted(state.muted);
    toast(state.muted ? 'Sound off' : 'Sound on', 1.4);
  } else if (action === 'help') state.help = !state.help;
});

// ---- deterministic screenshot scenes (?shot=cover|cockpit|cargo|landed) ----
function setupShot(name) {
  const p = state.plane;
  state.mode = 'playing';
  state.score = 1480;
  state.best = 4210;
  state.elapsed = 132;
  if (name === 'cover') {
    const ring = RINGS[1];
    state.missionIndex = 0; state.ringIndex = 1;
    p.heading = ring.heading; p.pitch = 0.03; p.roll = 0.22;
    p.x = ring.x - Math.sin(ring.heading) * 300;
    p.z = ring.z - Math.cos(ring.heading) * 300;
    p.y = ring.y + 14; p.speed = 63; p.throttle = 0.72; p.fuel = 0.84;
    state.dusk = 0.34;
    toast('Ring 1 of 5  +412', 99);
  } else if (name === 'cockpit') {
    state.missionIndex = 2; state.ringIndex = 5;
    state.camera = 'cockpit';
    state.score = 3310; state.elapsed = 318;
    const rw = WORLD.runway;
    p.x = rw.x + 26; p.z = rw.z - rw.length / 2 - 620; p.y = rw.elevation + 148;
    p.heading = 0.03; p.pitch = -0.07; p.roll = -0.06;
    p.speed = 39; p.throttle = 0.34; p.fuel = 0.38; p.hull = 0.82;
    state.dusk = 0.66;
    toast('Job 3 — land on the runway', 99);
  } else if (name === 'cargo') {
    state.missionIndex = 1; state.ringIndex = 5;
    state.score = 2380; state.elapsed = 226;
    const dz = WORLD.dropZone;
    p.heading = 0.85; p.pitch = -0.04; p.roll = -0.17;
    p.x = dz.x - Math.sin(0.85) * 660; p.z = dz.z - Math.cos(0.85) * 660;
    p.y = terrainHeight(dz.x, dz.z) + 205; p.speed = 52; p.throttle = 0.58; p.fuel = 0.61;
    state.cargo = {
      state: 'falling',
      x: dz.x - Math.sin(0.85) * 340 + Math.cos(0.85) * 95,
      z: dz.z - Math.cos(0.85) * 340 - Math.sin(0.85) * 95,
      y: terrainHeight(dz.x, dz.z) + 142, vx: 8, vy: -8, vz: 6, reloadAt: 0,
    };
    state.dusk = 0.5;
    toast('Parcel away!', 99);
  } else if (name === 'landed') {
    state.missionIndex = 2; state.ringIndex = 5;
    const rw = WORLD.runway;
    p.x = rw.x; p.z = rw.z + 130; p.y = rw.elevation + 2.2;
    p.heading = 0; p.pitch = 0.01; p.roll = 0; p.speed = 12; p.throttle = 0.08;
    p.fuel = 0.31; p.hull = 0.82; p.grounded = true;
    state.elapsed = 402; state.dusk = 0.66;
    state.score = 3310;
    finishShift('greased');
  }
  state.target = currentTarget();
}
if (shot) setupShot(shot);

// ---- overlays ---------------------------------------------------------------

function centrePanel(w, h, pw, ph) {
  ctx.fillStyle = 'rgba(7,22,36,0.66)';
  ctx.beginPath(); ctx.roundRect(w / 2 - pw / 2, h / 2 - ph / 2, pw, ph, 20); ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,60,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  return [w / 2, h / 2 - ph / 2];
}

function drawTitle(w, h) {
  const [cx, top] = centrePanel(w, h, Math.min(680, w * 0.86), Math.min(470, h * 0.78));
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffc93c';
  ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('✦  THE EVENING SHIFT  ✦', cx, top + 44);
  ctx.fillStyle = '#fff8e7';
  ctx.font = '800 54px Georgia, "Times New Roman", serif';
  ctx.fillText('Lantern Coast', cx, top + 102);
  ctx.fillText('Courier', cx, top + 158);
  ctx.font = '500 17px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,248,231,0.92)';
  ctx.fillText('Thread the rings · drop the parcel · land before dark', cx, top + 196);
  ctx.font = '600 15.5px "Segoe UI", system-ui, sans-serif';
  const lines = [
    '↑ ↓  or  W S — pitch      ← →  or  A D — bank',
    'Shift / Ctrl — throttle      SPACE — drop parcel',
    'C — cockpit / chase      P — pause      M — mute',
  ];
  lines.forEach((line, i) => ctx.fillText(line, cx, top + 240 + i * 27));
  const pulse = 0.75 + Math.sin(state.time * 3.4) * 0.25;
  ctx.fillStyle = `rgba(255,201,60,${pulse})`;
  ctx.font = '800 21px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('Press ENTER or click to take off', cx, top + 352);
  if (state.best > 0) {
    ctx.fillStyle = 'rgba(255,248,231,0.8)';
    ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`Best shift: ${state.best.toLocaleString('en-US')} pts`, cx, top + 386);
  }
}

function drawEndCard(w, h) {
  const complete = state.mode === 'complete';
  const [cx, top] = centrePanel(w, h, Math.min(600, w * 0.86), complete ? 430 : 320);
  ctx.textAlign = 'center';
  ctx.fillStyle = complete ? '#7ee787' : '#ff8a7a';
  ctx.font = '800 40px Georgia, "Times New Roman", serif';
  ctx.fillText(complete ? 'Shift complete!' : 'Down, but not out', cx, top + 66);
  ctx.fillStyle = 'rgba(255,248,231,0.94)';
  ctx.font = '500 16.5px "Segoe UI", system-ui, sans-serif';
  if (complete) {
    ctx.fillText('Every parcel delivered, and the lanterns are lit for you.', cx, top + 100);
    ctx.textAlign = 'left';
    ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
    (state.bonusLines || []).forEach((line, i) => {
      ctx.fillText(line, cx - 190, top + 146 + i * 30);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffc93c';
    ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${state.score.toLocaleString('en-US')} pts`, cx, top + 306);
    ctx.fillStyle = '#fff8e7';
    ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(state.grade, cx, top + 338);
    ctx.fillStyle = 'rgba(255,248,231,0.85)';
    ctx.font = '600 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Press ENTER to fly the shift again', cx, top + 382);
  } else {
    const words = state.crashReason.split(' ');
    let line = '', ly = top + 112;
    for (const word of words) {
      if (ctx.measureText(`${line} ${word}`).width > 470 && line) {
        ctx.fillText(line, cx, ly); ly += 25; line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) ctx.fillText(line, cx, ly);
    ctx.fillStyle = '#ffc93c';
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`Score ${state.score.toLocaleString('en-US')} pts`, cx, ly + 58);
    ctx.fillStyle = '#fff8e7';
    ctx.font = '600 15.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Press ENTER to try the shift again', cx, ly + 98);
  }
}

function drawHelp(w, h) {
  const [cx, top] = centrePanel(w, h, Math.min(560, w * 0.86), 360);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffc93c';
  ctx.font = '800 26px Georgia, serif';
  ctx.fillText('How to fly', cx, top + 52);
  ctx.fillStyle = 'rgba(255,248,231,0.95)';
  ctx.font = '500 16px "Segoe UI", system-ui, sans-serif';
  const lines = [
    'Pull (↓ / S) to climb, push (↑ / W) to descend.',
    'Bank (← → / A D) to turn — steep banks bleed speed.',
    'Shift and Ctrl work the throttle. Slow + steep = stall.',
    'Job 1: fly through the gold ring, five in all.',
    'Job 2: slow down over the meadow, SPACE drops the parcel.',
    'Job 3: line up with the strip, descend gently, flare, land.',
    'Watch fuel and hull: both carry across the whole shift.',
    'Press H to close.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, cx, top + 96 + i * 30));
}

// ---- loop -------------------------------------------------------------------

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  state.time += dt;
  const p = state.plane;

  if (state.mode === 'title') {
    // Gentle autopilot circle over the harbour behind the title card.
    p.heading = wrapAngle(p.heading + dt * 0.07);
    p.roll = 0.24;
    p.pitch = Math.sin(state.time * 0.24) * 0.04;
    p.x += Math.sin(p.heading) * 46 * dt;
    p.z += Math.cos(p.heading) * 46 * dt;
    p.y = 300 + Math.sin(state.time * 0.3) * 26;
    p.speed = 52;
    p.propAngle += dt * 34;
    state.dusk = 0.3 + Math.sin(state.time * 0.05) * 0.08;
    state.target = { x: RINGS[0].x, y: RINGS[0].y, z: RINGS[0].z };
  } else if (state.mode === 'playing' && !shot) {
    state.elapsed += dt;
    state.dusk = clamp(0.18 + state.elapsed / 620 + state.missionIndex * 0.1, 0, 0.92);
    stepPlane(p, input.controls(), dt);
    updateRings();
    updateCargo(dt);
    updateTouchdown();
    state.target = currentTarget();
  } else if (state.mode === 'complete') {
    stepPlane(p, { pitch: 0, roll: 0, throttleDelta: -1 }, dt);
    state.target = null;
  }
  // Particles always settle, even behind end cards.
  for (const pt of state.particles) {
    pt.age += dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.z += pt.vz * dt;
    pt.vy -= 12 * dt;
  }
  state.particles = state.particles.filter((pt) => pt.age < pt.life);
  sound.update(p, state.mode === 'playing');

  const w = canvas.width, h = canvas.height;
  const cam = new Camera(p, state.camera, w, h);
  drawScene(ctx, cam, state, state.time);
  for (const pt of state.particles) {
    const sp = cam.project(pt.x, pt.y, pt.z);
    if (!sp) continue;
    ctx.globalAlpha = clamp(1 - pt.age / pt.life, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, clamp(pt.size * sp.scale, 1, 9), 0, 7);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (state.camera === 'cockpit' && state.mode !== 'title') drawCockpit(ctx, cam, state);
  if (state.mode !== 'title') drawHud(ctx, cam, state);
  if (state.mode === 'title') drawTitle(w, h);
  if (state.mode === 'crashed' || state.mode === 'complete') drawEndCard(w, h);
  if (state.mode === 'paused') {
    const [cx, top] = centrePanel(w, h, 380, 190);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff8e7';
    ctx.font = '800 34px Georgia, serif';
    ctx.fillText('Paused', cx, top + 78);
    ctx.font = '600 15.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Press P or ENTER to keep flying', cx, top + 122);
  }
  if (state.help) drawHelp(w, h);
  window.__lanternBooted = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

export { MISSIONS };
