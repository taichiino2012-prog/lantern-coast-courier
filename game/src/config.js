// Lantern Coast Courier — shared constants, palette and the mission script.
//
// The island is a few kilometres across in world units (1 unit = 1 metre).
// North is +z, east is +x, up is +y. Heading 0 faces north, 90 degrees east.

export const WORLD = {
  islandRadius: 2350,     // terrain fades into the sea beyond this
  seaLevel: 0,
  ceiling: 950,           // soft ceiling: the little engine gives up above this
  runway: { x: -720, z: -120, length: 980, width: 92, heading: 0, elevation: 14 },
  town: { x: 520, z: 420, radius: 430 },
  lighthouse: { x: 1480, z: -980 },
  dropZone: { x: 980, z: 980, radius: 120 },
};

export const PLANE = {
  maxSpeed: 92,           // m/s at full throttle, level (≈ 179 kt on the HUD)
  stallSpeed: 26,
  cruiseThrottle: 0.62,
  maxPitch: 0.52,         // radians
  maxRoll: 1.05,
  fuelSeconds: 420,       // at full throttle; gentler hands sip less
};

export const PALETTE = {
  skyTop: '#2e6db4',
  skyMid: '#7db8dd',
  skyHorizon: '#f6d9a8',
  sun: '#fff3c4',
  seaDeep: '#14507e',
  seaShallow: '#2b84a8',
  sand: '#e8d29a',
  grassLow: '#69a854',
  grassHigh: '#4c8a44',
  forest: '#2f6b3a',
  rock: '#8d8578',
  snow: '#f4f7f5',
  runway: '#3c4148',
  ringNext: '#ffc93c',
  ringLater: '#37d6c8',
  ringDone: '#7ee787',
  ink: '#0d2233',
  paper: '#fff8e7',
  accent: '#ff7a45',
};

// The three courier jobs, flown in order. Each one teaches one verb:
// thread, drop, land. Fuel and hull carry across the whole shift.
export const MISSIONS = [
  {
    id: 'rings',
    title: 'Job 1 · Lantern Rings',
    brief: 'Thread all 5 glowing rings over the coast. The gold ring is next.',
    verb: 'Fly through the gold ring',
  },
  {
    id: 'cargo',
    title: 'Job 2 · Parcel Drop',
    brief: 'Carry the parcel to the beacon meadow and press SPACE to drop it into the target.',
    verb: 'Drop the parcel in the target',
  },
  {
    id: 'landing',
    title: 'Job 3 · Home Before Dark',
    brief: 'Line up with the runway, slow down, flare gently and touch down on the strip.',
    verb: 'Land on the runway',
  },
];

// Ring course: a lazy S over the harbour, the town and the lighthouse point,
// finishing high enough to set up the parcel run. heading = course through it.
export const RINGS = [
  { x: -260, y: 240, z: 760, r: 62, heading: 0.5 },
  { x: 420, y: 300, z: 1080, r: 58, heading: 1.15 },
  { x: 1050, y: 260, z: 620, r: 58, heading: 2.2 },
  { x: 1250, y: 340, z: -180, r: 64, heading: 3.0 },
  { x: 620, y: 420, z: -760, r: 70, heading: -2.4 },
];

export const START = { x: -760, y: 260, z: -1250, heading: 0.12, pitch: 0.02 };

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
export const headingDeg = (h) => ((h * 180) / Math.PI % 360 + 360) % 360;
export const compassName = (deg) =>
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
