// Rendering: a hand-rolled 3D projector over canvas 2D. One heightfield
// island, painter's-algorithm polygons, billboards for trees and clouds,
// and a detailed chase-view aeroplane (or a lit cockpit, HUD's job).
// No images, no libraries — every pixel is drawn from code.

import { WORLD, PALETTE, RINGS, clamp, lerp } from './config.js';
import { terrainHeight, TREES, HOUSES, SHEDS, TURBINES, BOATS, CLOUDS, LANTERNS } from './world.js';

const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
export function mix(a, b, t) {
  const A = hex(a), B = hex(b);
  return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], clamp(t, 0, 1)))).join(',')})`;
}
const shade = (c, f) => {
  const A = hex(c);
  return `rgb(${A.map((v) => Math.round(clamp(v * f, 0, 255))).join(',')})`;
};

export class Camera {
  constructor(plane, mode, w, h) {
    this.w = w; this.h = h;
    this.focal = h * 1.05;
    const dirX = Math.sin(plane.heading), dirZ = Math.cos(plane.heading);
    if (mode === 'cockpit') {
      this.x = plane.x + dirX * 3; this.y = plane.y + 2.2; this.z = plane.z + dirZ * 3;
      this.pitch = plane.pitch * 0.92;
    } else {
      this.x = plane.x - dirX * 52; this.y = plane.y + 15; this.z = plane.z - dirZ * 52;
      this.pitch = plane.pitch * 0.55 - 0.045;
    }
    this.heading = plane.heading;
    this.roll = plane.roll * (mode === 'cockpit' ? 0.92 : 0.72);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.fwd = [dirX * cp, sp, dirZ * cp];
    this.right = [Math.cos(plane.heading), 0, -Math.sin(plane.heading)];
    // up = fwd × right (north-facing: (0,0,1) × (1,0,0) = (0,1,0))
    this.up = [
      this.fwd[1] * this.right[2] - this.fwd[2] * this.right[1],
      this.fwd[2] * this.right[0] - this.fwd[0] * this.right[2],
      this.fwd[0] * this.right[1] - this.fwd[1] * this.right[0],
    ];
  }
  // World point -> camera space [right, up, depth]
  toCam(x, y, z) {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    return [
      dx * this.right[0] + dy * this.right[1] + dz * this.right[2],
      dx * this.up[0] + dy * this.up[1] + dz * this.up[2],
      dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2],
    ];
  }
  project(x, y, z) {
    const [cx, cy, cz] = this.toCam(x, y, z);
    if (cz < 1) return null;
    let sx = (cx / cz) * this.focal;
    let sy = -(cy / cz) * this.focal;
    const cos = Math.cos(-this.roll), sin = Math.sin(-this.roll);
    const rx = sx * cos - sy * sin, ry = sx * sin + sy * cos;
    return { x: this.w / 2 + rx, y: this.h / 2 + ry, depth: cz, scale: this.focal / cz };
  }
  // Filled polygon from world points, near-plane clipped in camera space.
  poly(ctx, points, fill, stroke) {
    let pts = points.map((p) => this.toCam(p[0], p[1], p[2]));
    const near = 3;
    const clipped = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if (a[2] >= near) clipped.push(a);
      if ((a[2] >= near) !== (b[2] >= near)) {
        const t = (near - a[2]) / (b[2] - a[2]);
        clipped.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), near]);
      }
    }
    pts = clipped;
    if (pts.length < 3) return false;
    const cos = Math.cos(-this.roll), sin = Math.sin(-this.roll);
    ctx.beginPath();
    pts.forEach(([cx, cy, cz], i) => {
      const sx = (cx / cz) * this.focal, sy = -(cy / cz) * this.focal;
      const px = this.w / 2 + sx * cos - sy * sin;
      const py = this.h / 2 + sx * sin + sy * cos;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
    return true;
  }
  line(ctx, a, b, stroke, width) {
    const pa = this.project(a[0], a[1], a[2]);
    const pb = this.project(b[0], b[1], b[2]);
    if (!pa || !pb) return;
    ctx.strokeStyle = stroke; ctx.lineWidth = width || 2;
    ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
  }
}

function drawSky(ctx, cam, state, t) {
  const { w, h } = cam;
  const dusk = state.dusk;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, mix(PALETTE.skyTop, '#274b7a', dusk * 0.55));
  g.addColorStop(0.52, mix(PALETTE.skyMid, '#c97e5d', dusk * 0.5));
  g.addColorStop(0.78, mix(PALETTE.skyHorizon, '#ff9e5e', dusk * 0.65));
  g.addColorStop(1, mix('#f2c98d', '#e07a4a', dusk * 0.6));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun, sinking west-northwest as the shift goes on.
  const sunAz = -1.15, sunEl = lerp(0.52, 0.13, dusk);
  const sp = cam.project(
    cam.x + Math.sin(sunAz) * Math.cos(sunEl) * 6000,
    cam.y + Math.sin(sunEl) * 6000,
    cam.z + Math.cos(sunAz) * Math.cos(sunEl) * 6000,
  );
  if (sp) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, h * 0.42);
    glow.addColorStop(0, 'rgba(255,244,196,0.95)');
    glow.addColorStop(0.12, 'rgba(255,214,140,0.55)');
    glow.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sp.x - h * 0.42, sp.y - h * 0.42, h * 0.84, h * 0.84);
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, h * 0.032, 0, 7); ctx.fill();
  }
  // Clouds: soft stacked ellipses, far ones first.
  const clouds = CLOUDS
    .map((c) => ({ c, p: cam.project(c.x, c.y, c.z) }))
    .filter((o) => o.p && o.p.depth < 7000)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of clouds) {
    const s = c.s * p.scale;
    if (s < 6 || p.x < -s * 2 || p.x > w + s * 2 || p.y < -s || p.y > h + s) continue;
    ctx.fillStyle = `rgba(255,250,240,${clamp(0.85 - p.depth / 9000, 0.25, 0.8)})`;
    for (const [ox, oy, r] of [[-0.55, 0.1, 0.52], [-0.18, -0.16, 0.66], [0.28, -0.1, 0.6], [0.62, 0.12, 0.48], [0.05, 0.14, 0.72]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * s, p.y + oy * s * c.puff, r * s, r * s * 0.6 * c.puff, 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(214,170,150,0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + s * 0.2, s * 0.95, s * 0.2, 0, 0, 7);
    ctx.fill();
  }
  void t;
}

function terrainColor(h, slope, checker, dusk) {
  let c;
  if (h < 3) c = PALETTE.sand;
  else if (h < 26) c = mix(PALETTE.sand, PALETTE.grassLow, (h - 3) / 23);
  else if (h < 150) c = mix(PALETTE.grassLow, PALETTE.grassHigh, (h - 26) / 124);
  else if (h < 300) c = mix(PALETTE.grassHigh, PALETTE.forest, (h - 150) / 150);
  else if (h < 430) c = mix(PALETTE.forest, PALETTE.rock, (h - 300) / 130);
  else c = mix(PALETTE.rock, PALETTE.snow, clamp((h - 430) / 120, 0, 1));
  if (slope > 55) c = mix(c.startsWith('#') ? c : '#6f7d5a', PALETTE.rock, clamp((slope - 55) / 90, 0, 0.8));
  const f = (checker ? 1.045 : 0.965) * lerp(1, 0.82, dusk);
  if (c.startsWith('#')) return shade(c, f);
  const m = c.match(/\d+/g).map(Number);
  return `rgb(${m.map((v) => Math.round(clamp(v * f, 0, 255))).join(',')})`;
}

function drawTerrain(ctx, cam, state) {
  const p = state.plane;
  // Sea first: one huge quad, then a sparkle grid near the camera.
  const R = 9000;
  cam.poly(ctx, [
    [cam.x - R, 0, cam.z - R], [cam.x + R, 0, cam.z - R],
    [cam.x + R, 0, cam.z + R], [cam.x - R, 0, cam.z + R],
  ], mix(PALETTE.seaShallow, '#1d5f86', state.dusk * 0.5));
  const step = 175;
  const range = 2900;
  const gx = Math.floor(p.x / step), gz = Math.floor(p.z / step);
  const cells = [];
  const n = Math.ceil(range / step);
  for (let i = -n; i < n; i++) {
    for (let j = -n; j < n; j++) {
      const x = (gx + i) * step, z = (gz + j) * step;
      const d = Math.hypot(x + step / 2 - cam.x, z + step / 2 - cam.z);
      if (d > range) continue;
      cells.push({ x, z, d, i: gx + i, j: gz + j });
    }
  }
  cells.sort((a, b) => b.d - a.d);
  for (const c of cells) {
    const x0 = c.x, z0 = c.z, x1 = x0 + step, z1 = z0 + step;
    const h00 = terrainHeight(x0, z0), h10 = terrainHeight(x1, z0);
    const h11 = terrainHeight(x1, z1), h01 = terrainHeight(x0, z1);
    const avg = (h00 + h10 + h11 + h01) / 4;
    if (avg < -14) continue; // open water, the sea quad covers it
    const slope = Math.max(h00, h10, h11, h01) - Math.min(h00, h10, h11, h01);
    cam.poly(ctx, [
      [x0, h00, z0], [x1, h10, z0], [x1, h11, z1], [x0, h01, z1],
    ], terrainColor(avg, slope, (c.i + c.j) % 2 === 0, state.dusk));
  }
}

function drawRunway(ctx, cam, state, t) {
  const rw = WORLD.runway, y = rw.elevation + 0.6;
  const x0 = rw.x - rw.width / 2, x1 = rw.x + rw.width / 2;
  const z0 = rw.z - rw.length / 2, z1 = rw.z + rw.length / 2;
  // Apron + strip
  cam.poly(ctx, [[x0 - 55, y - 0.3, z0 - 40], [x1 + 130, y - 0.3, z0 - 40], [x1 + 130, y - 0.3, z1 + 40], [x0 - 55, y - 0.3, z1 + 40]], '#9aa08e');
  cam.poly(ctx, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], PALETTE.runway);
  // Edge lines and centreline dashes
  for (const xe of [x0 + 4, x1 - 4]) {
    cam.poly(ctx, [[xe - 1.6, y + 0.15, z0], [xe + 1.6, y + 0.15, z0], [xe + 1.6, y + 0.15, z1], [xe - 1.6, y + 0.15, z1]], '#f5f2e4');
  }
  for (let z = z0 + 70; z < z1 - 60; z += 92) {
    cam.poly(ctx, [[rw.x - 2.4, y + 0.15, z], [rw.x + 2.4, y + 0.15, z], [rw.x + 2.4, y + 0.15, z + 46], [rw.x - 2.4, y + 0.15, z + 46]], '#f5f2e4');
  }
  // Threshold piano keys at both ends
  for (const ze of [z0 + 26, z1 - 26]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const kx = rw.x + i * 11;
      cam.poly(ctx, [[kx - 3, y + 0.15, ze - 20], [kx + 3, y + 0.15, ze - 20], [kx + 3, y + 0.15, ze + 20], [kx - 3, y + 0.15, ze + 20]], '#f5f2e4');
    }
  }
  // Touchdown zone marks
  for (const s of [-1, 1]) {
    for (const dz of [150, 240]) {
      const z = rw.z + s * (rw.length / 2 - dz);
      cam.poly(ctx, [[rw.x - 26, y + 0.15, z - 22], [rw.x - 14, y + 0.15, z - 22], [rw.x - 14, y + 0.15, z + 22], [rw.x - 26, y + 0.15, z + 22]], '#f5f2e4');
      cam.poly(ctx, [[rw.x + 14, y + 0.15, z - 22], [rw.x + 26, y + 0.15, z - 22], [rw.x + 26, y + 0.15, z + 22], [rw.x + 14, y + 0.15, z + 22]], '#f5f2e4');
    }
  }
  // Edge lights, glowing as dusk falls
  const glow = 0.35 + state.dusk * 0.65;
  for (let z = z0; z <= z1; z += 82) {
    for (const xe of [x0 - 7, x1 + 7]) {
      const p = cam.project(xe, y + 2, z);
      if (!p) continue;
      const r = clamp(2.6 * p.scale, 1.2, 6);
      ctx.fillStyle = `rgba(255,214,120,${glow})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    }
  }
  // Approach light row running out from the south threshold, with a
  // sequenced "rabbit" flash chasing toward the strip, plus PAPI boxes
  // beside the touchdown zone (two white, two red = on glidepath).
  for (let i = 1; i <= 7; i++) {
    const az = z0 - i * 62;
    const p = cam.project(rw.x, y + 3, az);
    if (!p) continue;
    const chase = Math.floor(t * 3.2) % 8 === i;
    ctx.fillStyle = chase ? '#ffffff' : 'rgba(255,240,200,0.85)';
    const r = clamp((chase ? 4.6 : 3) * p.scale, 1.2, 8);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
    cam.line(ctx, [rw.x - 14, y + 2, az], [rw.x + 14, y + 2, az], 'rgba(255,240,200,0.5)', 1.6);
  }
  for (let i = 0; i < 4; i++) {
    const p = cam.project(x0 - 26 - i * 13, y + 3, z0 + 300);
    if (!p) continue;
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4d4d';
    const r = clamp(3.4 * p.scale, 1.2, 7);
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
  }
  // Windsock by the apron, flapping with the same breeze that pushes you.
  const wx = x1 + 70, wz = rw.z - 180, wy = y;
  cam.line(ctx, [wx, wy, wz], [wx, wy + 34, wz], '#e8e2d2', 2.5);
  const flap = Math.sin(t * 3.1) * 4;
  cam.poly(ctx, [
    [wx, wy + 34, wz], [wx + 34, wy + 30 + flap, wz + 8], [wx + 34, wy + 24 + flap, wz + 8], [wx, wy + 27, wz],
  ], PALETTE.accent);
}

function drawBox(ctx, cam, b, dusk) {
  const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
  const corner = (lx, ly, lz) => [
    b.x + lx * cos - lz * sin, b.y + ly, b.z + lx * sin + lz * cos,
  ];
  const hw = b.w / 2, hd = b.d / 2;
  const faces = [
    { pts: [corner(-hw, 0, hd), corner(hw, 0, hd), corner(hw, b.h, hd), corner(-hw, b.h, hd)], c: b.wall, f: 1 },
    { pts: [corner(hw, 0, -hd), corner(-hw, 0, -hd), corner(-hw, b.h, -hd), corner(hw, b.h, -hd)], c: b.wall, f: 0.78 },
    { pts: [corner(hw, 0, hd), corner(hw, 0, -hd), corner(hw, b.h, -hd), corner(hw, b.h, hd)], c: b.wall, f: 0.88 },
    { pts: [corner(-hw, 0, -hd), corner(-hw, 0, hd), corner(-hw, b.h, hd), corner(-hw, b.h, -hd)], c: b.wall, f: 0.68 },
  ];
  const dist = (pts) => Math.hypot(
    pts.reduce((s, p) => s + p[0], 0) / 4 - cam.x,
    pts.reduce((s, p) => s + p[2], 0) / 4 - cam.z,
  );
  faces.sort((a, b2) => dist(b2.pts) - dist(a.pts));
  for (const face of faces) cam.poly(ctx, face.pts, shade(face.c, face.f * lerp(1, 0.8, dusk)));
  // Roof: two slopes meeting at a ridge.
  const ridge = b.h + Math.min(hw, hd) * 0.55;
  cam.poly(ctx, [corner(-hw - 2, b.h, hd + 2), corner(hw + 2, b.h, hd + 2), corner(hw + 2, ridge, 0), corner(-hw - 2, ridge, 0)], shade(b.roof, lerp(1, 0.82, dusk)));
  cam.poly(ctx, [corner(hw + 2, b.h, -hd - 2), corner(-hw - 2, b.h, -hd - 2), corner(-hw - 2, ridge, 0), corner(hw + 2, ridge, 0)], shade(b.roof, 0.8 * lerp(1, 0.82, dusk)));
  // Lit windows on the camera side.
  if (b.lit) {
    const p = cam.project(b.x, b.y + b.h * 0.55, b.z);
    if (p && p.depth < 1500) {
      ctx.fillStyle = `rgba(255,205,110,${0.35 + dusk * 0.6})`;
      const s = clamp(3.2 * p.scale, 1, 7);
      for (const [ox, oy] of [[-1.6, 0], [0, 0.4], [1.6, -0.2]]) {
        ctx.fillRect(p.x + ox * s * 1.7 - s / 2, p.y + oy * s - s / 2, s, s * 1.25);
      }
    }
  }
}

function drawObjects(ctx, cam, state, t) {
  const items = [];
  const push = (x, z, draw) => {
    const d = Math.hypot(x - cam.x, z - cam.z);
    if (d < 3400) items.push({ d, draw });
  };
  for (const tree of TREES) push(tree.x, tree.z, () => {
    const p = cam.project(tree.x, tree.y, tree.z);
    if (!p) return;
    const s = 26 * tree.s * p.scale;
    if (s < 2.5) return;
    ctx.strokeStyle = '#5d4630'; ctx.lineWidth = Math.max(1, s * 0.07);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - s * 0.34); ctx.stroke();
    const greens = ['#2f6b3a', '#3c7d43', '#57914a'];
    ctx.fillStyle = shade(greens[Math.floor(tree.hue * 3) % 3], lerp(1, 0.8, state.dusk));
    for (const [wF, yF] of [[0.62, 0.28], [0.46, 0.58], [0.3, 0.86]]) {
      ctx.beginPath();
      ctx.moveTo(p.x - s * wF / 2, p.y - s * yF);
      ctx.lineTo(p.x + s * wF / 2, p.y - s * yF);
      ctx.lineTo(p.x, p.y - s * (yF + 0.42));
      ctx.closePath(); ctx.fill();
    }
  });
  for (const house of [...HOUSES, ...SHEDS]) push(house.x, house.z, () => drawBox(ctx, cam, house, state.dusk));
  for (const tb of TURBINES) push(tb.x, tb.z, () => {
    const base = cam.project(tb.x, tb.y, tb.z);
    const hub = cam.project(tb.x, tb.y + 95, tb.z);
    if (!base || !hub) return;
    ctx.strokeStyle = '#e9edf0'; ctx.lineWidth = clamp(3 * hub.scale, 1, 5);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(hub.x, hub.y); ctx.stroke();
    const r = 44 * hub.scale;
    ctx.strokeStyle = 'rgba(240,246,250,0.92)';
    for (let i = 0; i < 3; i++) {
      const a = tb.phase + t * 1.5 + (i * Math.PI * 2) / 3;
      ctx.beginPath(); ctx.moveTo(hub.x, hub.y);
      ctx.lineTo(hub.x + Math.cos(a) * r, hub.y + Math.sin(a) * r); ctx.stroke();
    }
  });
  for (const boat of BOATS) push(boat.x, boat.z, () => {
    const bob = Math.sin(t * 0.9 + boat.x) * 1.4;
    const p = cam.project(boat.x, bob, boat.z);
    if (!p) return;
    const s = clamp(30 * p.scale, 2, 60);
    ctx.fillStyle = '#7a4a34';
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y); ctx.lineTo(p.x + s, p.y);
    ctx.lineTo(p.x + s * 0.7, p.y + s * 0.32); ctx.lineTo(p.x - s * 0.7, p.y + s * 0.32);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,251,240,0.95)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s * 1.7); ctx.lineTo(p.x, p.y - s * 0.1); ctx.lineTo(p.x + s * 0.85, p.y - s * 0.1);
    ctx.closePath(); ctx.fill();
  });
  // Lighthouse on the point, beam sweeping.
  const lh = WORLD.lighthouse;
  push(lh.x, lh.z, () => {
    const baseY = terrainHeight(lh.x, lh.z);
    const p = cam.project(lh.x, baseY, lh.z);
    if (!p) return;
    const wdt = clamp(17 * p.scale, 2, 90), hgt = 118 * p.scale;
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#f2ede0' : '#c8553d';
      const y0 = p.y - (hgt * i) / 4, y1 = p.y - (hgt * (i + 1)) / 4;
      const w0 = wdt * (1 - i * 0.09), w1 = wdt * (1 - (i + 1) * 0.09);
      ctx.beginPath();
      ctx.moveTo(p.x - w0 / 2, y0); ctx.lineTo(p.x + w0 / 2, y0);
      ctx.lineTo(p.x + w1 / 2, y1); ctx.lineTo(p.x - w1 / 2, y1);
      ctx.closePath(); ctx.fill();
    }
    const lampY = p.y - hgt - 6 * p.scale;
    const beamA = t * 0.55;
    const beamEnd = cam.project(lh.x + Math.sin(beamA) * 900, baseY + 100, lh.z + Math.cos(beamA) * 900);
    if (beamEnd) {
      const grad = ctx.createLinearGradient(p.x, lampY, beamEnd.x, beamEnd.y);
      grad.addColorStop(0, `rgba(255,238,170,${0.28 + state.dusk * 0.3})`);
      grad.addColorStop(1, 'rgba(255,238,170,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(p.x, lampY);
      ctx.lineTo(beamEnd.x, beamEnd.y - 26 * p.scale);
      ctx.lineTo(beamEnd.x, beamEnd.y + 26 * p.scale);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#ffe9a3';
    ctx.beginPath(); ctx.arc(p.x, lampY, clamp(5 * p.scale, 1.5, 12), 0, 7); ctx.fill();
    ctx.fillStyle = '#33404d';
    ctx.beginPath();
    ctx.moveTo(p.x - wdt * 0.42, lampY - 8 * p.scale);
    ctx.lineTo(p.x + wdt * 0.42, lampY - 8 * p.scale);
    ctx.lineTo(p.x, lampY - 22 * p.scale);
    ctx.closePath(); ctx.fill();
  });
  for (const lamp of LANTERNS) push(lamp.x, lamp.z, () => {
    const p = cam.project(lamp.x, lamp.y + 13, lamp.z);
    if (!p || p.depth > 2200) return;
    const r = clamp(2.8 * p.scale, 1, 7);
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 5);
    glow.addColorStop(0, `rgba(255,196,96,${0.5 + state.dusk * 0.45})`);
    glow.addColorStop(1, 'rgba(255,196,96,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7); ctx.fill();
  });
  items.sort((a, b) => b.d - a.d);
  for (const item of items) item.draw();
}

function ringPoints(ring, inflate = 1) {
  const pts = [];
  const rx = Math.cos(ring.heading), rz = -Math.sin(ring.heading);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2;
    pts.push([
      ring.x + rx * Math.cos(a) * ring.r * inflate,
      ring.y + Math.sin(a) * ring.r * inflate,
      ring.z + rz * Math.cos(a) * ring.r * inflate,
    ]);
  }
  return pts;
}

function drawRings(ctx, cam, state, t) {
  RINGS.forEach((ring, i) => {
    const done = i < state.ringIndex;
    const next = i === state.ringIndex && state.missionIndex === 0;
    const color = done ? PALETTE.ringDone : next ? PALETTE.ringNext : PALETTE.ringLater;
    const pts = ringPoints(ring, next ? 1 + Math.sin(t * 3.4) * 0.02 : 1);
    const centre = cam.project(ring.x, ring.y, ring.z);
    if (!centre) return;
    // Light column so the next objective reads from across the island.
    if (next) {
      const top = cam.project(ring.x, ring.y + 620, ring.z);
      if (top) {
        const grad = ctx.createLinearGradient(centre.x, centre.y, top.x, top.y);
        grad.addColorStop(0, 'rgba(255,201,60,0.30)');
        grad.addColorStop(1, 'rgba(255,201,60,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(16 * centre.scale, 2, 26);
        ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      }
    }
    ctx.save();
    // Once the ring job is done the course fades to a faint memory, so
    // later jobs are not flown through leftover hoops.
    ctx.globalAlpha = state.missionIndex > 0 ? 0.13 : done ? 0.4 : 0.96;
    ctx.strokeStyle = color;
    ctx.lineWidth = clamp(5.5 * centre.scale, 2, 15);
    ctx.shadowColor = color;
    ctx.shadowBlur = next ? 18 : 7;
    ctx.beginPath();
    let started = false;
    for (const pt of [...pts, pts[0]]) {
      const p = cam.project(pt[0], pt[1], pt[2]);
      if (!p) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.restore();
    // Bunting flags on the next ring.
    if (next) {
      for (let k = 0; k < 8; k++) {
        const pt = pts[k * 5];
        const p = cam.project(pt[0], pt[1], pt[2]);
        if (!p) continue;
        const s = clamp(7 * p.scale, 2, 16);
        ctx.fillStyle = k % 2 ? PALETTE.accent : '#fff3d6';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + s, p.y + s * 0.35); ctx.lineTo(p.x, p.y + s * 0.7);
        ctx.closePath(); ctx.fill();
      }
    }
  });
}

function drawDropZone(ctx, cam, state, t) {
  if (state.missionIndex < 1) return;
  const dz = WORLD.dropZone;
  const gy = terrainHeight(dz.x, dz.z) + 1;
  const rings = [
    [dz.radius, 'rgba(255,122,69,0.85)'],
    [dz.radius * 0.66, 'rgba(255,248,231,0.9)'],
    [dz.radius * 0.36, 'rgba(255,122,69,0.9)'],
    [dz.radius * 0.14, 'rgba(255,201,60,0.95)'],
  ];
  for (const [r, color] of rings) {
    const pts = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      pts.push([dz.x + Math.cos(a) * r, gy, dz.z + Math.sin(a) * r]);
    }
    cam.poly(ctx, pts, color);
  }
  const centre = cam.project(dz.x, gy, dz.z);
  const top = cam.project(dz.x, gy + 560, dz.z);
  if (centre && top && state.missionIndex === 1) {
    const grad = ctx.createLinearGradient(centre.x, centre.y, top.x, top.y);
    grad.addColorStop(0, 'rgba(255,122,69,0.32)');
    grad.addColorStop(1, 'rgba(255,122,69,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = clamp(18 * centre.scale, 2, 30);
    ctx.beginPath(); ctx.moveTo(centre.x, centre.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  }
  // Marker flags around the meadow.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 0.02;
    const fx = dz.x + Math.cos(a) * dz.radius, fz = dz.z + Math.sin(a) * dz.radius;
    cam.line(ctx, [fx, gy, fz], [fx, gy + 22, fz], '#fff8e7', 2);
    const p = cam.project(fx, gy + 22, fz);
    if (p) {
      const s = clamp(8 * p.scale, 2, 18);
      ctx.fillStyle = PALETTE.accent;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + s, p.y + s * 0.32); ctx.lineTo(p.x, p.y + s * 0.64);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawCargo(ctx, cam, state) {
  const c = state.cargo;
  if (!c || c.state === 'aboard' || c.state === 'gone') return;
  const p = cam.project(c.x, c.y, c.z);
  if (!p) return;
  const s = clamp(9 * p.scale, 2, 42);
  if (c.state === 'falling') {
    ctx.fillStyle = '#ff7a45';
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 2.1, s * 1.55, Math.PI, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 2.1, s * 0.8, Math.PI, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,40,40,0.7)'; ctx.lineWidth = 1.2;
    for (const ox of [-1.4, 0, 1.4]) {
      ctx.beginPath();
      ctx.moveTo(p.x + ox * s, p.y - s * 2.1);
      ctx.lineTo(p.x, p.y - s * 0.4);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#b07a45';
  ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * 0.82);
  ctx.strokeStyle = '#7a4f28'; ctx.lineWidth = Math.max(1, s * 0.09);
  ctx.strokeRect(p.x - s / 2, p.y - s / 2, s, s * 0.82);
  ctx.beginPath();
  ctx.moveTo(p.x - s / 2, p.y - s * 0.09); ctx.lineTo(p.x + s / 2, p.y - s * 0.09);
  ctx.stroke();
}

// The courier plane in chase view, drawn big and readable: cream fuselage,
// coral cheatline, teal wings, spinning prop disc, blinking nav lights.
function drawPlane(ctx, cam, state, t) {
  const p = state.plane;
  // Ground shadow first.
  const gy = Math.max(terrainHeight(p.x, p.z), 0);
  const shadow = cam.project(p.x, gy + 1, p.z);
  if (shadow && p.y - gy < 520) {
    const s = clamp(30 * shadow.scale, 3, 90);
    ctx.fillStyle = `rgba(10,30,40,${clamp(0.34 - (p.y - gy) / 1600, 0.05, 0.34)})`;
    ctx.beginPath();
    ctx.ellipse(shadow.x, shadow.y, s, s * 0.3, -p.roll * 0.4, 0, 7);
    ctx.fill();
  }
  const { w, h } = cam;
  const s = Math.min(w, h) / 720;
  const cx = w / 2, cy = h * 0.56 - p.pitch * h * 0.1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.82);
  ctx.scale(s, s);
  const bob = Math.sin(t * 7) * 1.1;
  ctx.translate(0, bob);
  // Tailplane + fin
  ctx.fillStyle = '#1f7a78';
  ctx.beginPath();
  ctx.moveTo(-58, 26); ctx.lineTo(58, 26); ctx.lineTo(44, 40); ctx.lineTo(-44, 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff7a45';
  ctx.beginPath();
  ctx.moveTo(-7, 30); ctx.lineTo(0, -34); ctx.lineTo(9, 30);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath(); ctx.arc(1, -8, 6.5, 0, 7); ctx.fill();
  // Wings (slight dihedral), teal with cream tips
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#23817e';
    ctx.beginPath();
    ctx.moveTo(side * 18, 6);
    ctx.lineTo(side * 196, -16);
    ctx.lineTo(side * 204, -2);
    ctx.lineTo(side * 26, 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f6e7c8';
    ctx.beginPath();
    ctx.moveTo(side * 168, -12.5);
    ctx.lineTo(side * 196, -16);
    ctx.lineTo(side * 204, -2);
    ctx.lineTo(side * 176, 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(10,50,50,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 60, 18); ctx.lineTo(side * 150, 0);
    ctx.stroke();
    // Strut
    ctx.strokeStyle = '#8a6b48'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(side * 14, 34); ctx.lineTo(side * 92, 4);
    ctx.stroke();
  }
  // Fuselage
  const body = ctx.createLinearGradient(0, -30, 0, 48);
  body.addColorStop(0, '#fff6e0');
  body.addColorStop(0.55, '#f3dfba');
  body.addColorStop(1, '#d9b98a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -46);
  ctx.bezierCurveTo(24, -34, 30, -2, 24, 30);
  ctx.bezierCurveTo(18, 48, -18, 48, -24, 30);
  ctx.bezierCurveTo(-30, -2, -24, -34, 0, -46);
  ctx.closePath(); ctx.fill();
  // Coral cheatline
  ctx.fillStyle = '#ff7a45';
  ctx.beginPath();
  ctx.moveTo(-27, 12); ctx.quadraticCurveTo(0, 22, 27, 12);
  ctx.lineTo(25, 24); ctx.quadraticCurveTo(0, 33, -25, 24);
  ctx.closePath(); ctx.fill();
  // Canopy with a sky glint
  const canopy = ctx.createLinearGradient(-14, -30, 14, 4);
  canopy.addColorStop(0, '#bfe6f2');
  canopy.addColorStop(0.5, '#4d90b8');
  canopy.addColorStop(1, '#275d80');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.ellipse(0, -14, 15, 21, 0, 0, 7);
  ctx.fill();
  ctx.strokeStyle = '#8a6b48'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-5.5, -24, 4.4, 8, -0.4, 0, 7); ctx.fill();
  // Pilot's scarf fluttering behind the canopy
  ctx.strokeStyle = '#c8553d'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6, 2);
  ctx.quadraticCurveTo(20 + Math.sin(t * 11) * 5, 12, 30 + Math.sin(t * 9) * 7, 24);
  ctx.stroke();
  // Parcel strapped under the belly during job 2
  if (state.missionIndex === 1 && state.cargo.state === 'aboard') {
    ctx.fillStyle = '#b07a45';
    ctx.fillRect(-13, 40, 26, 19);
    ctx.strokeStyle = '#7a4f28'; ctx.lineWidth = 2;
    ctx.strokeRect(-13, 40, 26, 19);
    ctx.beginPath(); ctx.moveTo(-13, 49); ctx.lineTo(13, 49); ctx.stroke();
  }
  // Fixed gear
  ctx.strokeStyle = '#5d4630'; ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 12, 40); ctx.lineTo(side * 30, 62); ctx.stroke();
    ctx.fillStyle = '#2b2f36';
    ctx.beginPath(); ctx.ellipse(side * 32, 66, 7, 10, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#cfd6da';
    ctx.beginPath(); ctx.arc(side * 32, 66, 3, 0, 7); ctx.fill();
  }
  // Prop disc at the nose (seen edge-on from behind: a shimmering ellipse)
  const propR = 44;
  ctx.fillStyle = 'rgba(240,248,255,0.13)';
  ctx.beginPath(); ctx.ellipse(0, -44, propR, 9, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,35,0.55)'; ctx.lineWidth = 4;
  const pa = p.propAngle;
  ctx.beginPath();
  ctx.moveTo(Math.cos(pa) * -propR, -44 + Math.sin(pa) * 8);
  ctx.lineTo(Math.cos(pa) * propR, -44 - Math.sin(pa) * 8);
  ctx.stroke();
  ctx.fillStyle = '#c8553d';
  ctx.beginPath(); ctx.arc(0, -44, 6, 0, 7); ctx.fill();
  // Nav lights: red port, green starboard, white strobe
  const blink = Math.sin(t * 5.2) > 0.55;
  ctx.fillStyle = '#ff4d4d';
  ctx.beginPath(); ctx.arc(-202, -8, 4.6, 0, 7); ctx.fill();
  ctx.fillStyle = '#3dff7a';
  ctx.beginPath(); ctx.arc(202, -8, 4.6, 0, 7); ctx.fill();
  if (blink) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, 40, 4, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// Sun glints on the water and a gull flock working the harbour thermals.
function drawSeaLife(ctx, cam, state, t) {
  const p = state.plane;
  ctx.strokeStyle = `rgba(255,236,190,${0.16 + state.dusk * 0.2})`;
  ctx.lineWidth = 1.6;
  const step = 260;
  const gx = Math.floor(p.x / step), gz = Math.floor(p.z / step);
  for (let i = -7; i <= 7; i++) {
    for (let j = -7; j <= 7; j++) {
      const seed = Math.sin((gx + i) * 127.1 + (gz + j) * 311.7) * 43758.5;
      const frac = seed - Math.floor(seed);
      if (frac < 0.45) continue;
      const x = (gx + i) * step + frac * 150;
      const z = (gz + j) * step + frac * 110;
      if (terrainHeight(x, z) > 2) continue; // water only
      const a = cam.project(x, 0.8, z);
      const b = cam.project(x + 34 + frac * 40, 0.8, z + 6);
      if (!a || !b || a.depth > 2600) continue;
      ctx.globalAlpha = clamp(1 - a.depth / 2600, 0, 1) * (0.55 + 0.45 * Math.sin(t * 2 + frac * 20));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  // Gulls: a loose V circling over the harbour, wings flapping.
  const cx = 250 + Math.cos(t * 0.05) * 500;
  const cz = -350 + Math.sin(t * 0.05) * 500;
  ctx.strokeStyle = 'rgba(40,55,70,0.85)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const rank = Math.ceil(i / 2);
    const bx = cx + side * rank * 34 + Math.sin(t * 0.7 + i) * 6;
    const bz = cz - rank * 30;
    const by = 330 + Math.sin(t * 0.9 + i * 1.3) * 14;
    const sp = cam.project(bx, by, bz);
    if (!sp || sp.depth > 2400) continue;
    const s = clamp(11 * sp.scale, 1.6, 20);
    const flap = Math.sin(t * 9 + i * 1.7) * s * 0.55;
    ctx.beginPath();
    ctx.moveTo(sp.x - s, sp.y - flap);
    ctx.quadraticCurveTo(sp.x - s * 0.4, sp.y + s * 0.22, sp.x, sp.y);
    ctx.quadraticCurveTo(sp.x + s * 0.4, sp.y + s * 0.22, sp.x + s, sp.y - flap);
    ctx.stroke();
  }
}

export function drawScene(ctx, cam, state, t) {
  drawSky(ctx, cam, state, t);
  drawTerrain(ctx, cam, state);
  drawSeaLife(ctx, cam, state, t);
  drawRunway(ctx, cam, state, t);
  drawDropZone(ctx, cam, state, t);
  drawObjects(ctx, cam, state, t);
  drawRings(ctx, cam, state, t);
  drawCargo(ctx, cam, state);
  if (state.camera === 'chase') drawPlane(ctx, cam, state, t);
}
