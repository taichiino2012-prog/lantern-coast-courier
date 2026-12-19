// Instruments and overlays. The HUD always answers the three questions a
// screenshot (and a pilot) asks: how high, how fast, which way — plus the
// current job, fuel, hull and a little map of the coast. Cockpit view swaps
// the chase plane for a dashboard of lit gauges.

import { WORLD, PALETTE, MISSIONS, RINGS, clamp, headingDeg, compassName } from './config.js';
import { terrainHeight } from './world.js';

const FONT = '"Segoe UI", system-ui, sans-serif';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(9,28,44,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,243,214,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = color;
  const fw = Math.max(h, w * clamp(frac, 0, 1));
  ctx.beginPath(); ctx.roundRect(x, y, fw, h, h / 2); ctx.fill();
  ctx.fillStyle = '#fff8e7';
  ctx.font = `700 ${Math.round(h * 1.05)}px ${FONT}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w + 9, y + h / 2 + 0.5);
}

function compassTape(ctx, w, heading) {
  const deg = headingDeg(heading);
  const tw = Math.min(460, w * 0.42), x0 = w / 2 - tw / 2, y = 16;
  panel(ctx, x0, y, tw, 40, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y, tw, 40, 10); ctx.clip();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let d = -60; d <= 60; d += 15) {
    const value = ((Math.round(deg / 15) * 15 + d) % 360 + 360) % 360;
    const offset = ((value - deg + 540) % 360) - 180;
    const x = w / 2 + (offset / 60) * (tw / 2);
    const major = value % 45 === 0;
    ctx.strokeStyle = 'rgba(255,248,231,0.8)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, y + 26); ctx.lineTo(x, y + (major ? 34 : 31)); ctx.stroke();
    ctx.fillStyle = major ? '#ffc93c' : 'rgba(255,248,231,0.85)';
    ctx.font = `${major ? 800 : 600} ${major ? 16 : 12}px ${FONT}`;
    // Names on the 45s, two-digit numbers on the 30s, bare ticks between.
    const label = major ? compassName(value) : value % 30 === 0 ? String(value / 10).padStart(2, '0') : '';
    if (label) ctx.fillText(label, x, y + 15);
  }
  ctx.restore();
  ctx.fillStyle = '#ff7a45';
  ctx.beginPath();
  ctx.moveTo(w / 2 - 7, y + 40); ctx.lineTo(w / 2 + 7, y + 40); ctx.lineTo(w / 2, y + 49);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff8e7';
  ctx.font = `800 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`${String(Math.round(deg)).padStart(3, '0')}°`, w / 2, y + 62);
}

function tape(ctx, x, y, h, value, label, unit, step, dangerBelow) {
  const wdt = 86;
  panel(ctx, x, y, wdt, h, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, wdt, h, 10); ctx.clip();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const pxPer = h / (step * 6);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * pxPer;
    if (yy < y + 8 || yy > y + h - 8) continue;
    ctx.strokeStyle = 'rgba(255,248,231,0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 8, yy); ctx.lineTo(x + 22, yy); ctx.stroke();
    ctx.fillStyle = dangerBelow !== null && v < dangerBelow ? '#ff8a7a' : 'rgba(255,248,231,0.9)';
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(String(v), x + 52, yy);
  }
  ctx.restore();
  // Current value lozenge
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath(); ctx.roundRect(x + 14, y + h / 2 - 17, wdt - 28, 34, 8); ctx.fill();
  ctx.fillStyle = '#0d2233';
  ctx.font = `800 19px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(value)), x + wdt / 2, y + h / 2 + 1);
  ctx.font = `700 12px ${FONT}`;
  const labelText = `${label} ${unit}`;
  const labelW = ctx.measureText(labelText).width + 16;
  ctx.fillStyle = 'rgba(9,28,44,0.62)';
  ctx.beginPath(); ctx.roundRect(x + wdt / 2 - labelW / 2, y - 24, labelW, 19, 7); ctx.fill();
  ctx.fillStyle = '#fff8e7';
  ctx.fillText(labelText, x + wdt / 2, y - 14);
}

function minimap(ctx, state, x, y, size) {
  panel(ctx, x, y, size, size, 14);
  const scale = size / 5200;
  const toMap = (wx, wz) => [x + size / 2 + wx * scale, y + size / 2 - wz * scale];
  // Island blob
  ctx.fillStyle = 'rgba(105,168,84,0.85)';
  ctx.beginPath();
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const r = 2050 + Math.sin(a * 3 + 1) * 260;
    const [mx, my] = toMap(Math.cos(a) * r, Math.sin(a) * r);
    if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
  }
  ctx.closePath(); ctx.fill();
  // Runway
  const rw = WORLD.runway;
  const [rx, ry] = toMap(rw.x, rw.z);
  ctx.fillStyle = '#f5f2e4';
  ctx.fillRect(rx - 2.5, ry - rw.length * scale / 2, 5, rw.length * scale);
  // Town, drop zone, rings
  const [tx, ty] = toMap(WORLD.town.x, WORLD.town.z);
  ctx.fillStyle = '#e8b07a';
  ctx.beginPath(); ctx.arc(tx, ty, 9, 0, 7); ctx.fill();
  if (state.missionIndex >= 1) {
    const [dx, dy] = toMap(WORLD.dropZone.x, WORLD.dropZone.z);
    ctx.strokeStyle = '#ff7a45'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(dx, dy, WORLD.dropZone.radius * scale, 0, 7); ctx.stroke();
  }
  RINGS.forEach((ring, i) => {
    const [mx, my] = toMap(ring.x, ring.z);
    ctx.fillStyle = i < state.ringIndex ? '#7ee787' : i === state.ringIndex && state.missionIndex === 0 ? '#ffc93c' : '#37d6c8';
    ctx.beginPath(); ctx.arc(mx, my, i === state.ringIndex ? 5 : 3.6, 0, 7); ctx.fill();
  });
  // Objective pulse
  const target = state.target;
  if (target) {
    const [mx, my] = toMap(target.x, target.z);
    ctx.strokeStyle = 'rgba(255,201,60,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mx, my, 8 + Math.sin(state.time * 4) * 2.4, 0, 7); ctx.stroke();
  }
  // Plane arrow
  const p = state.plane;
  const [px, py] = toMap(p.x, p.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(p.heading);
  ctx.fillStyle = '#fff8e7';
  ctx.strokeStyle = '#0d2233'; ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,248,231,0.9)';
  ctx.font = `800 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('N', x + size / 2, y + 14);
}

function missionCard(ctx, state, w) {
  const mission = MISSIONS[state.missionIndex];
  const cw = Math.min(392, w * 0.36);
  panel(ctx, 16, 16, cw, 104, 14);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffc93c';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText(mission ? mission.title : 'Shift complete', 32, 45);
  ctx.fillStyle = 'rgba(255,248,231,0.94)';
  ctx.font = `500 14.5px ${FONT}`;
  const text = mission ? mission.brief : 'Every parcel delivered. Tea is on the harbour master.';
  // Simple two-line wrap
  const words = text.split(' ');
  let line = '', ly = 68;
  for (const word of words) {
    if (ctx.measureText(`${line} ${word}`).width > cw - 34 && line) {
      ctx.fillText(line, 32, ly); ly += 19; line = word;
      if (ly > 108) break;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line && ly <= 112) ctx.fillText(line, 32, ly);
  // Progress pips for the ring job
  if (state.missionIndex === 0) {
    for (let i = 0; i < RINGS.length; i++) {
      ctx.fillStyle = i < state.ringIndex ? '#7ee787' : i === state.ringIndex ? '#ffc93c' : 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.arc(40 + i * 24, 104, 7, 0, 7); ctx.fill();
    }
  }
}

function warnings(ctx, state, w, h) {
  const p = state.plane;
  const msgs = [];
  if (p.stalled && !p.grounded) msgs.push(['STALL — nose down, add power', '#ff5d4d']);
  else if (!p.engineOn) msgs.push(['ENGINE OUT — glide to the strip', '#ff5d4d']);
  else if (p.fuel < 0.16) msgs.push(['LOW FUEL', '#ffb04d']);
  const agl = p.y - Math.max(terrainHeight(p.x, p.z), 0);
  if (!p.grounded && agl < 55 && p.verticalSpeed < -7) msgs.push(['SINK RATE', '#ff5d4d']);
  else if (!p.grounded && agl < 34 && state.missionIndex < 2) msgs.push(['TERRAIN', '#ffb04d']);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  msgs.forEach(([text, color], i) => {
    const y = h * 0.24 + i * 40;
    ctx.font = `800 21px ${FONT}`;
    const tw = ctx.measureText(text).width + 36;
    ctx.fillStyle = 'rgba(60,10,8,0.55)';
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2, y - 17, tw, 34, 9); ctx.fill();
    ctx.fillStyle = Math.sin(state.time * 7) > -0.35 ? color : '#fff8e7';
    ctx.fillText(text, w / 2, y + 1);
  });
}

// Edge arrow toward the current objective when it is off-screen.
function targetArrow(ctx, cam, state, w, h) {
  const target = state.target;
  if (!target) return;
  const p = cam.project(target.x, target.y, target.z);
  const dist = Math.hypot(target.x - state.plane.x, target.z - state.plane.z);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (p && p.x > 70 && p.x < w - 70 && p.y > 90 && p.y < h - 90) {
    // Diamond marker on the objective itself
    ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 2.6;
    const r = 15 + Math.sin(state.time * 4) * 2.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - r); ctx.lineTo(p.x + r, p.y); ctx.lineTo(p.x, p.y + r); ctx.lineTo(p.x - r, p.y);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#fff8e7';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText(`${Math.round(dist)} m`, p.x, p.y + r + 15);
    return;
  }
  const bearing = Math.atan2(target.x - state.plane.x, target.z - state.plane.z);
  let rel = bearing - state.plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const ax = w / 2 + Math.sin(rel) * w * 0.4;
  const ay = h * 0.42 - Math.cos(rel) * h * 0.2;
  ctx.save();
  ctx.translate(clamp(ax, 56, w - 56), clamp(ay, 110, h - 130));
  ctx.rotate(rel);
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath();
  ctx.moveTo(0, -19); ctx.lineTo(12, 9); ctx.lineTo(0, 2); ctx.lineTo(-12, 9);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff8e7';
  ctx.font = `800 14px ${FONT}`;
  ctx.fillText(`${Math.round(dist)} m`, clamp(ax, 56, w - 56), clamp(ay, 110, h - 130) + 30);
}

export function drawHud(ctx, cam, state) {
  const { w, h } = cam;
  const p = state.plane;
  compassTape(ctx, w, p.heading);
  missionCard(ctx, state, w);
  // Score + clock, top right
  panel(ctx, w - 216, 16, 200, 62, 12);
  ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffc93c';
  ctx.font = `800 24px ${FONT}`;
  ctx.fillText(`${state.score.toLocaleString('en-US')} pts`, w - 32, 46);
  const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
  ctx.fillStyle = 'rgba(255,248,231,0.9)';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillText(`shift ${mins}:${String(secs).padStart(2, '0')} · best ${state.best.toLocaleString('en-US')}`, w - 32, 68);
  // Speed and altitude tapes
  const tapeY = h * 0.3, tapeH = h * 0.34;
  tape(ctx, 18, tapeY, tapeH, p.speed * 1.944, 'SPEED', 'kt', 20, 52);
  tape(ctx, w - 104, tapeY, tapeH, p.y * 3.281, 'ALT', 'ft', 200, null);
  // AGL readout under the altimeter
  const agl = Math.max(0, p.y - Math.max(terrainHeight(p.x, p.z), 0));
  ctx.fillStyle = agl < 60 ? '#ffb04d' : 'rgba(255,248,231,0.92)';
  ctx.font = `700 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`AGL ${Math.round(agl * 3.281)} ft`, w - 61, tapeY + tapeH + 24);
  ctx.fillStyle = 'rgba(255,248,231,0.92)';
  ctx.fillText(`VS ${p.verticalSpeed >= 0 ? '+' : ''}${Math.round(p.verticalSpeed * 196.85)}`, w - 61, tapeY + tapeH + 45);
  // Fuel / hull / throttle, bottom left — the cockpit dashboard already
  // carries these, so there the corners stay clear for the gauges.
  if (state.camera !== 'cockpit') {
    const bw = 190;
    panel(ctx, 16, h - 118, bw + 86, 102, 12);
    bar(ctx, 32, h - 96, bw, 13, p.fuel, p.fuel < 0.16 ? '#ff5d4d' : '#ffc93c', 'FUEL');
    bar(ctx, 32, h - 68, bw, 13, p.hull, p.hull < 0.4 ? '#ff5d4d' : '#7ee787', 'HULL');
    bar(ctx, 32, h - 40, bw, 13, p.throttle, '#37d6c8', 'THR');
    // Minimap, bottom right
    const mapSize = Math.min(196, h * 0.27);
    minimap(ctx, state, w - mapSize - 16, h - mapSize - 16, mapSize);
  }
  // Flight-path marker
  ctx.strokeStyle = 'rgba(255,248,231,0.9)';
  ctx.lineWidth = 2.2;
  const fx = w / 2, fy = h / 2 + clamp(-p.pitch, -0.4, 0.4) * h * 0.16;
  ctx.beginPath();
  ctx.arc(fx, fy, 9, 0, 7);
  ctx.moveTo(fx - 26, fy); ctx.lineTo(fx - 11, fy);
  ctx.moveTo(fx + 11, fy); ctx.lineTo(fx + 26, fy);
  ctx.moveTo(fx, fy - 9); ctx.lineTo(fx, fy - 17);
  ctx.stroke();
  targetArrow(ctx, cam, state, w, h);
  warnings(ctx, state, w, h);
  if (state.toast && state.time < state.toast.until) {
    ctx.font = `800 26px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(state.toast.text).width + 48;
    ctx.fillStyle = 'rgba(9,28,44,0.72)';
    ctx.beginPath(); ctx.roundRect(w / 2 - tw / 2, h * 0.68 - 26, tw, 52, 14); ctx.fill();
    ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#fff8e7';
    ctx.fillText(state.toast.text, w / 2, h * 0.68 + 1);
  }
}

// ---- cockpit ---------------------------------------------------------------

function gauge(ctx, x, y, r, frac, label, value, color) {
  ctx.fillStyle = '#18242e';
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = '#c8a86a'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(255,248,231,0.75)';
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(na) * r * 0.18, y - Math.sin(na) * r * 0.18);
  ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78);
  ctx.stroke();
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath(); ctx.arc(x, y, r * 0.11, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe9a3';
  ctx.font = `800 ${Math.round(r * 0.34)}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y + r * 0.52);
  ctx.fillStyle = 'rgba(255,248,231,0.85)';
  ctx.font = `700 ${Math.round(r * 0.26)}px ${FONT}`;
  ctx.fillText(label, x, y - r * 0.52);
}

function artificialHorizon(ctx, x, y, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.15;
  ctx.fillStyle = '#4d90b8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a6b48';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff8e7'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.lineWidth = 1.6;
  for (const d of [-0.34, -0.17, 0.17, 0.34]) {
    const yy = pitchPx - d * r * 1.15;
    ctx.beginPath(); ctx.moveTo(-r * 0.34, yy); ctx.lineTo(r * 0.34, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#c8a86a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  // Fixed aircraft symbol
  ctx.strokeStyle = '#ffc93c'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.16);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.16);
  ctx.stroke();
  ctx.fillStyle = '#ffc93c';
  ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
}

export function drawCockpit(ctx, cam, state) {
  const { w, h } = cam;
  const p = state.plane;
  // Windscreen pillars and glareshield
  ctx.fillStyle = '#22303c';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.075, 0); ctx.lineTo(w * 0.16, h); ctx.lineTo(0, h);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.925, 0); ctx.lineTo(w * 0.84, h); ctx.lineTo(w, h);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, w, h * 0.045);
  // Prop blur sweeping the windscreen
  ctx.save();
  ctx.translate(w / 2, h * 0.52);
  ctx.rotate(p.propAngle * 0.9);
  ctx.fillStyle = 'rgba(30,30,30,0.10)';
  ctx.beginPath(); ctx.ellipse(0, 0, h * 0.46, h * 0.055, 0, 0, 7); ctx.fill();
  ctx.rotate(Math.PI / 2);
  ctx.beginPath(); ctx.ellipse(0, 0, h * 0.46, h * 0.055, 0, 0, 7); ctx.fill();
  ctx.restore();
  // Dashboard
  const dashY = h * 0.735;
  const grad = ctx.createLinearGradient(0, dashY, 0, h);
  grad.addColorStop(0, '#33424f');
  grad.addColorStop(0.14, '#24313d');
  grad.addColorStop(1, '#141e27');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h);
  ctx.lineTo(w * 0.14, dashY + h * 0.03);
  ctx.quadraticCurveTo(w / 2, dashY - h * 0.045, w * 0.86, dashY + h * 0.03);
  ctx.lineTo(w * 0.9, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(200,168,106,0.55)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, dashY + h * 0.03);
  ctx.quadraticCurveTo(w / 2, dashY - h * 0.045, w * 0.86, dashY + h * 0.03);
  ctx.stroke();
  const gy = h * 0.875, gr = h * 0.088;
  const knots = p.speed * 1.944, feet = p.y * 3.281;
  gauge(ctx, w * 0.315, gy, gr, knots / 220, 'KNOTS', String(Math.round(knots)), '#ffc93c');
  artificialHorizon(ctx, w * 0.44, gy, gr * 1.08, p);
  gauge(ctx, w * 0.565, gy, gr, (feet % 1000) / 1000, 'ALT ×1000', (feet / 1000).toFixed(1), '#7ee787');
  gauge(ctx, w * 0.675, gy, gr, headingDeg(p.heading) / 360, 'HEADING', `${Math.round(headingDeg(p.heading))}°`, '#37d6c8');
  gauge(ctx, w * 0.775, gy, gr * 0.82, p.fuel, 'FUEL', `${Math.round(p.fuel * 100)}%`, p.fuel < 0.16 ? '#ff5d4d' : '#ffb04d');
  // Warning lamps row, lit amber/red as needed
  const lamps = [
    ['STALL', p.stalled, '#ff5d4d'],
    ['FUEL', p.fuel < 0.16, '#ffb04d'],
    ['GEAR', true, '#7ee787'],
    ['CARGO', state.missionIndex === 1 && state.cargo.state === 'aboard', '#37d6c8'],
  ];
  lamps.forEach(([label, on, color], i) => {
    const x = w * 0.375 + i * w * 0.082, y = h * 0.755;
    ctx.fillStyle = on ? color : 'rgba(255,255,255,0.13)';
    ctx.beginPath(); ctx.roundRect(x - 30, y - 11, 60, 22, 6); ctx.fill();
    ctx.fillStyle = on ? '#0d2233' : 'rgba(255,248,231,0.45)';
    ctx.font = `800 11.5px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
  });
  // Throttle quadrant on the right
  const tx = w * 0.855, ty = h * 0.8, th = h * 0.15;
  ctx.strokeStyle = '#c8a86a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx, ty + th); ctx.stroke();
  const knobY = ty + th * (1 - p.throttle);
  ctx.fillStyle = '#c8553d';
  ctx.beginPath(); ctx.arc(tx, knobY, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff8e7';
  ctx.font = `700 11px ${FONT}`;
  ctx.fillText('THR', tx, ty - 16);
  // Yoke hint at the bottom centre, tilting with roll
  ctx.save();
  ctx.translate(w / 2, h * 1.02);
  ctx.rotate(p.roll * 0.55);
  ctx.strokeStyle = '#10181f'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-h * 0.13, -h * 0.05);
  ctx.quadraticCurveTo(0, -h * 0.1, h * 0.13, -h * 0.05);
  ctx.stroke();
  ctx.restore();
  void PALETTE;
}
