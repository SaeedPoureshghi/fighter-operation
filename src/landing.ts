import * as THREE from "three";
import { AIRBASE, GEAR_HEIGHT, RUNWAY } from "./airbaseLayout";

const { clamp, smoothstep, lerp } = THREE.MathUtils;
const HALF = RUNWAY.length / 2;
const GROUND = RUNWAY.surface + GEAR_HEIGHT;
const CORRIDOR_NEAR = 500;
const CORRIDOR_FAR = 2000;
const MAX_ALIGN = THREE.MathUtils.degToRad(25);
const MAX_HEIGHT = 750;
const TOUCHDOWN = 180;
const APPROACH_SPEED = 190;
const BRAKE = 40;

// Landing direction: 1 flies toward +Z, -1 toward -Z.
export type Approach = 1 | -1;

// Point on the extended centerline, `before` units ahead of the threshold.
export const approachPoint = (dir: Approach, before: number) => ({
  x: AIRBASE.x,
  z: AIRBASE.z - dir * (HALF + before),
});

export const APPROACH_ENTRY = 1900;
export const nearestApproach = (z: number): Approach => (z > AIRBASE.z ? -1 : 1);

// Returns the approach the jet is lined up with, or 0.
export const alignedApproach = (x: number, y: number, z: number, yaw: number): Approach | 0 => {
  if (y - GROUND > MAX_HEIGHT) return 0;
  const dir: Approach = z < AIRBASE.z ? 1 : -1;
  const before = Math.abs(z - AIRBASE.z) - HALF;
  if (before < CORRIDOR_NEAR || before > CORRIDOR_FAR) return 0;
  if (Math.abs(x - AIRBASE.x) > 120 + before * 0.2) return 0;
  const heading = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  const off = dir === 1 ? Math.abs(heading) : Math.PI - Math.abs(heading);
  return off < MAX_ALIGN ? dir : 0;
};

export interface LandingState {
  dir: Approach;
  t: number;
  startX: number;
  startY: number;
  startYaw: number;
  startPitch: number;
  startRoll: number;
  startSpeed: number;
  // Distance before touchdown at capture, and distance flown since.
  total: number;
  flown: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  gear: number;
  ground: number;
  step: string;
  done: boolean;
}

export const createLanding = (
  dir: Approach,
  p: THREE.Vector3,
  yaw: number,
  pitch: number,
  roll: number,
  speed: number
): LandingState => {
  const touchZ = approachPoint(dir, -TOUCHDOWN).z;
  const target = dir === 1 ? 0 : Math.PI;
  const diff = Math.atan2(Math.sin(yaw - target), Math.cos(yaw - target));
  return {
    dir, t: 0, startX: p.x, startY: p.y, startYaw: diff, startPitch: pitch, startRoll: roll, startSpeed: speed,
    total: Math.abs(touchZ - p.z), flown: 0, speed, x: p.x, y: p.y, z: p.z, yaw, pitch, roll,
    gear: 0, ground: -1, step: "AUTOPILOT ENGAGED", done: false,
  };
};

export const stepLanding = (s: LandingState, dt: number) => {
  s.t += dt;
  const base = s.dir === 1 ? 0 : Math.PI;
  const touchZ = approachPoint(s.dir, -TOUCHDOWN).z;
  s.gear = Math.min(1, s.gear + dt / 1.8);

  if (s.ground < 0) {
    const u = clamp(s.flown / s.total, 0, 1);
    s.speed = lerp(s.startSpeed, APPROACH_SPEED, smoothstep(u, 0.1, 0.8));
    s.flown = Math.min(s.total, s.flown + s.speed * dt);
    const v = s.flown / s.total;
    const align = smoothstep(v, 0, 0.6);
    const prevX = s.x;
    const prevY = s.y;
    s.x = lerp(s.startX, AIRBASE.x, align);
    // Glide down and flatten out in the flare.
    const drop = Math.pow(1 - v, 1.3);
    const ease = smoothstep(v, 0, 0.15);
    s.y = GROUND + (s.startY - GROUND) * lerp(1 - v * 0.5, drop, ease);
    s.z = touchZ - s.dir * (s.total - s.flown);
    if (dt > 0) {
      const side = (s.x - prevX) / Math.max(s.speed * dt, 1e-3);
      const crab = Math.atan(side) * s.dir;
      const wantYaw = lerp(s.startYaw, crab, smoothstep(v, 0, 0.25));
      s.yaw = base + wantYaw;
      s.roll += (lerp(s.startRoll, -crab * 2.5, smoothstep(v, 0, 0.3)) - s.roll) * Math.min(1, dt * 4);
      const slope = Math.atan2(s.y - prevY, s.speed * dt);
      const wantPitch = lerp(s.startPitch, lerp(slope * 0.6 + 0.06, 0.14, smoothstep(v, 0.85, 1)), ease);
      s.pitch += (wantPitch - s.pitch) * Math.min(1, dt * 3);
    }
    s.step = v < 0.2 ? "AUTOPILOT ENGAGED" : s.gear < 1 ? "GEAR DOWN" : v < 0.88 ? "FINAL APPROACH" : "FLARE";
    if (v >= 1) {
      s.ground = 0;
      s.y = GROUND;
      s.x = AIRBASE.x;
    }
    return;
  }

  s.ground += dt;
  s.yaw = base;
  s.roll *= Math.exp(-5 * dt);
  s.pitch = Math.max(0, s.pitch - dt * 0.1);
  s.speed = Math.max(0, s.speed - BRAKE * (s.ground > 0.6 ? 1 : 0.3) * dt);
  s.z += s.dir * s.speed * dt;
  s.y = GROUND + Math.sin(s.pitch) * 2.2;
  s.step = s.ground < 1 ? "TOUCHDOWN" : s.speed > 0 ? "BRAKING" : "LANDED";
  if (s.speed === 0) {
    s.ground += dt;
    if (s.ground > APPROACH_SPEED / BRAKE + 1.2) s.done = true;
  }
};
