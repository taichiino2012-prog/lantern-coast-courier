// The island itself: one height function drives the rendered terrain, the
// ground-collision test and the altimeter's "height above ground", so what
// you see is always what you hit. Everything is placed by a seeded random
// generator, so the coast is identical on every visit (and in screenshots).

import { WORLD, clamp, lerp } from './config.js';

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise from layered sines — cheap, deterministic, no tables.
function hills(x, z) {
  return (
    Math.sin(x * 0.0011 + 1.7) * Math.cos(z * 0.0013 - 0.6) * 120 +
    Math.sin(x * 0.0027 - 0.4) * Math.sin(z * 0.0023 + 2.1) * 55 +
    Math.sin((x + z) * 0.0052) * 16 +
    Math.cos((x - z) * 0.0085) * 7
  );
}

const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function terrainHeight(x, z) {
  const d = Math.hypot(x, z);
  const falloff = 1 - smoothstep(WORLD.islandRadius * 0.55, WORLD.islandRadius, d);
  let h = (150 + hills(x, z)) * falloff - 26 * (1 - falloff);
  // A volcanic shoulder in the north-west gives the skyline its peak.
  const peak = Math.hypot(x + 1050, z - 1250);
  h += 330 * Math.exp(-(peak * peak) / (2 * 520 * 520)) * falloff;
  // Flatten the airfield plateau and the town shelf so buildings sit level.
  const rw = WORLD.runway;
  const rd = Math.hypot((x - rw.x) / 1.9, z - rw.z);
  h = lerp(rw.elevation, h, smoothstep(330, 760, rd));
  const td = Math.hypot(x - WORLD.town.x, z - WORLD.town.z);
  h = lerp(46, h, smoothstep(240, WORLD.town.radius + 260, td));
  const dz = WORLD.dropZone;
  const dd = Math.hypot(x - dz.x, z - dz.z);
  h = lerp(58, h, smoothstep(dz.radius + 40, dz.radius + 420, dd));
  return h;
}

export function onRunway(x, z, margin = 0) {
  const rw = WORLD.runway;
  return (
    Math.abs(x - rw.x) <= rw.width / 2 + margin &&
    Math.abs(z - rw.z) <= rw.length / 2 + margin
  );
}

export function groundHeight(x, z) {
  return onRunway(x, z, 6) ? WORLD.runway.elevation : Math.max(terrainHeight(x, z), WORLD.seaLevel);
}

// ---- scenery, scattered once ------------------------------------------------

const rng = mulberry(20261219);

export const TREES = [];
for (let i = 0; i < 900 && TREES.length < 340; i++) {
  const x = (rng() * 2 - 1) * 2150;
  const z = (rng() * 2 - 1) * 2150;
  const h = terrainHeight(x, z);
  if (h < 16 || h > 300) continue;
  if (onRunway(x, z, 90)) continue;
  if (Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 300) continue;
  if (Math.hypot(x - WORLD.dropZone.x, z - WORLD.dropZone.z) < 170) continue;
  TREES.push({ x, z, y: h, s: 0.75 + rng() * 0.9, hue: rng() });
}

export const HOUSES = [];
const roofColors = ['#c8553d', '#a8432f', '#d97742', '#8c5a3c', '#b94a48'];
const wallColors = ['#f3e5cf', '#eed9b7', '#f7efe0', '#e8d3ae'];
for (let i = 0; i < 46; i++) {
  const a = rng() * Math.PI * 2;
  const r = 40 + Math.sqrt(rng()) * 300;
  const x = WORLD.town.x + Math.cos(a) * r;
  const z = WORLD.town.z + Math.sin(a) * r * 0.82;
  HOUSES.push({
    x, z, y: terrainHeight(x, z),
    w: 26 + rng() * 26, d: 24 + rng() * 24, h: 16 + rng() * 20,
    rot: Math.round(rng() * 3) * (Math.PI / 2) + (rng() - 0.5) * 0.3,
    roof: roofColors[Math.floor(rng() * roofColors.length)],
    wall: wallColors[Math.floor(rng() * wallColors.length)],
    lit: rng() > 0.35,
  });
}

// Harbour sheds and a little hangar beside the strip.
export const SHEDS = [
  { x: -590, z: -420, w: 90, d: 60, h: 30, rot: 0, roof: '#5b7d99', wall: '#d9e2e8', lit: true },
  { x: -575, z: 60, w: 70, d: 52, h: 26, rot: 0, roof: '#7a5c48', wall: '#e6d7bd', lit: true },
  { x: -860, z: 330, w: 64, d: 48, h: 24, rot: 0.2, roof: '#a8432f', wall: '#f0e2c8', lit: false },
];

export const TURBINES = [
  { x: -1450, z: 350 }, { x: -1320, z: 620 }, { x: -1580, z: 80 },
].map((t) => ({ ...t, y: terrainHeight(t.x, t.z), phase: rng() * 6 }));

export const BOATS = [
  { x: 1900, z: 500, heading: 2.6 }, { x: -1850, z: -1250, heading: 0.7 },
  { x: 600, z: -2050, heading: 1.9 }, { x: 2150, z: -700, heading: -1.2 },
];

export const CLOUDS = [];
for (let i = 0; i < 42; i++) {
  CLOUDS.push({
    x: (rng() * 2 - 1) * 3200,
    y: 560 + rng() * 420,
    z: (rng() * 2 - 1) * 3200,
    s: 130 + rng() * 260,
    puff: 0.6 + rng() * 0.7,
  });
}

// Lanterns along the harbour road — the coast the game is named for. They
// glow harder as the shift wears on (the renderer fades them in with time).
export const LANTERNS = [];
for (let i = 0; i < 26; i++) {
  const t = i / 25;
  const x = lerp(-560, 430, t) + Math.sin(t * 9) * 60;
  const z = lerp(-160, 380, t) + Math.cos(t * 7) * 45;
  LANTERNS.push({ x, z, y: terrainHeight(x, z) });
}
