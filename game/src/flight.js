// The little courier plane: forgiving arcade physics with honest trade-offs.
// Throttle buys speed, pitch spends it, bank turns you, and slow flight
// near the ground is a negotiation you can lose. Fuel and hull are the
// shift's two budgets.

import { PLANE, WORLD, START, clamp, lerp, wrapAngle } from './config.js';
import { groundHeight, onRunway } from './world.js';

export function freshPlane() {
  return {
    x: START.x, y: START.y, z: START.z,
    heading: START.heading, pitch: START.pitch, roll: 0,
    speed: 54, throttle: PLANE.cruiseThrottle,
    fuel: 1, hull: 1, engineOn: true,
    verticalSpeed: 0, stalled: false, grounded: false,
    propAngle: 0,
  };
}

// controls: { pitch: -1..1 (pull up positive), roll: -1..1, throttleDelta }
export function stepPlane(p, controls, dt) {
  if (p.grounded) {
    p.speed = Math.max(0, p.speed - 14 * dt);
    p.propAngle += p.speed * dt * 0.4;
    return;
  }
  const authority = clamp(p.speed / 46, 0.25, 1); // sluggish when slow
  p.roll = lerp(p.roll, controls.roll * PLANE.maxRoll, 1 - Math.exp(-dt * 3.2));
  if (Math.abs(controls.roll) < 0.05) p.roll = lerp(p.roll, 0, 1 - Math.exp(-dt * 1.4));
  p.pitch = clamp(
    p.pitch + controls.pitch * dt * 0.85 * authority,
    -PLANE.maxPitch, PLANE.maxPitch,
  );
  if (Math.abs(controls.pitch) < 0.05) {
    p.pitch = lerp(p.pitch, 0, 1 - Math.exp(-dt * 0.55)); // trim toward level
  }

  p.throttle = clamp(p.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  if (p.fuel <= 0) { p.fuel = 0; p.engineOn = false; }
  const thrust = p.engineOn ? p.throttle : 0;
  if (p.engineOn) p.fuel -= (dt / PLANE.fuelSeconds) * (0.35 + thrust * 0.95);

  // Speed chases the throttle, gravity taxes climbs and pays for dives,
  // and a hard bank bleeds energy — the classic throttle/turn bargain.
  const target = 14 + thrust * (PLANE.maxSpeed - 14);
  p.speed += (target - p.speed) * dt * 0.42;
  p.speed -= Math.sin(p.pitch) * 26 * dt;
  p.speed -= Math.abs(Math.sin(p.roll)) * 5.5 * dt;
  p.speed = clamp(p.speed, 6, 128);

  p.stalled = p.speed < PLANE.stallSpeed;
  if (p.stalled) p.pitch = lerp(p.pitch, -0.34, dt * 1.6); // nose drops

  // Coordinated turn: bank angle and speed set the turn rate.
  p.heading = wrapAngle(p.heading + (Math.tan(p.roll) * 9.8 / Math.max(p.speed, 20)) * dt * 2.6);

  const sink = p.stalled ? (PLANE.stallSpeed - p.speed) * 0.55 : 0;
  p.verticalSpeed = Math.sin(p.pitch) * p.speed - sink;
  if (p.y > WORLD.ceiling) p.verticalSpeed -= (p.y - WORLD.ceiling) * 0.6;

  p.x += Math.sin(p.heading) * Math.cos(p.pitch) * p.speed * dt;
  p.z += Math.cos(p.heading) * Math.cos(p.pitch) * p.speed * dt;
  p.y += p.verticalSpeed * dt;
  p.propAngle += dt * (6 + thrust * 46);
}

export function heightAboveGround(p) {
  return p.y - groundHeight(p.x, p.z);
}

// Returns null while airborne, else a verdict describing the touchdown.
export function touchdown(p) {
  const ground = groundHeight(p.x, p.z);
  if (p.y > ground + 2.2) return null;
  const overSea = ground <= WORLD.seaLevel + 0.5;
  const gentle = p.verticalSpeed > -6.5 && Math.abs(p.roll) < 0.42;
  const slow = p.speed < 58;
  const aligned = Math.abs(wrapAngle(p.heading - WORLD.runway.heading)) < 0.32 ||
    Math.abs(wrapAngle(p.heading - WORLD.runway.heading - Math.PI)) < 0.32;
  if (onRunway(p.x, p.z) && gentle && slow && aligned) {
    return { kind: 'landed', quality: p.verticalSpeed > -2.2 && p.speed < 42 ? 'greased' : 'firm' };
  }
  if (!overSea && gentle && p.speed < 40) return { kind: 'rough', quality: 'field' };
  return { kind: 'crashed', quality: overSea ? 'ditched' : 'terrain' };
}
