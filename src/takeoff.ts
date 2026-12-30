import * as THREE from "three";
import { RUNWAY, RUNWAY_START } from "./airbaseLayout";
import { CRUISE_SPEED } from "./fighterFrame";

const ACCEL = 42;
const BRAKE = 45;
const ROTATE_SPEED = 150;
const LIFTOFF_SPEED = 175;
const CLIMB_PITCH = 0.2;
const LEVEL_ALTITUDE = 170;
const { clamp, smoothstep } = THREE.MathUtils;

export interface TakeoffState {
  t: number;
  speed: number;
  along: number;
  height: number;
  pitch: number;
  climb: number;
  throttle: number;
  burner: number;
  gear: number;
  airTime: number;
  // True once the game has taken over for liftoff.
  auto: boolean;
  stopped: number;
  step: string;
  done: boolean;
}

export const createTakeoff = (): TakeoffState => ({
  t: 0, speed: 0, along: 0, height: 0, pitch: 0, climb: 0, throttle: 0,
  burner: 0, gear: 1, airTime: 0, auto: false, stopped: 0, step: "", done: false,
});

export const takeoffProgress = (s: TakeoffState) => clamp(s.speed / ROTATE_SPEED, 0, 1);

// The pilot drives the roll with the throttle; from rotation on the game flies.
export const stepTakeoff = (s: TakeoffState, dt: number, throttle: boolean) => {
  if (!s.auto) {
    s.throttle = clamp(s.throttle + (throttle ? dt * 1.5 : -dt * 2), 0, 1);
    s.burner = smoothstep(s.throttle, 0.4, 1);
    if (throttle) s.speed += ACCEL * s.throttle * dt;
    else s.speed = Math.max(0, s.speed - BRAKE * dt);
    s.along += s.speed * dt;
    s.step = throttle ? (s.speed < 5 ? "ENGINES SPOOLING UP" : "TAKEOFF ROLL") : s.speed > 0 ? "BRAKING" : "";
    if (s.speed >= ROTATE_SPEED) {
      s.auto = true;
      s.throttle = 1;
    }
    // Out of runway after a stop-start roll: line up again.
    s.stopped = s.speed === 0 && s.along > 250 ? s.stopped + dt : 0;
    if (s.stopped > 1.5 || s.along > RUNWAY.length - 300) Object.assign(s, createTakeoff());
    return;
  }

  s.t += dt;
  s.speed = Math.min(CRUISE_SPEED, s.speed + ACCEL * 1.1 * dt);
  const airborne = s.speed >= LIFTOFF_SPEED;
  if (airborne) s.airTime += dt;

  // Ease out of the climb as the jet nears its handover altitude.
  const level = smoothstep(s.height, LEVEL_ALTITUDE * 0.55, LEVEL_ALTITUDE);
  const rotate = smoothstep(s.speed, ROTATE_SPEED, LIFTOFF_SPEED + 15);
  const wantPitch = rotate * 0.24 * (1 - level);
  s.pitch += clamp(wantPitch - s.pitch, -0.2 * dt, 0.25 * dt);
  const wantClimb = airborne ? CLIMB_PITCH * (1 - level) + 0.02 : 0;
  s.climb += clamp(wantClimb - s.climb, -0.2 * dt, 0.12 * dt);

  s.along += Math.cos(s.climb) * s.speed * dt;
  s.height += Math.sin(s.climb) * s.speed * dt;
  if (s.airTime > 1) s.gear = Math.max(0, s.gear - dt / 1.6);
  s.burner = s.speed < CRUISE_SPEED - 20 ? Math.min(1, s.burner + dt * 2) : Math.max(0, s.burner - dt * 1.2);

  if (!airborne) s.step = "ROTATE";
  else if (s.airTime < 1) s.step = "AIRBORNE";
  else if (s.gear > 0) s.step = "GEAR UP";
  else s.step = level > 0.3 ? "LEVELING OFF" : "CLIMBING";

  if ((level > 0.9 && s.pitch < 0.03 && s.speed >= CRUISE_SPEED - 1) || s.airTime > 12) s.done = true;
};

export const takeoffPosition = (s: TakeoffState, out: THREE.Vector3) =>
  // Lifting the nose pivots around the main wheels.
  out.set(RUNWAY_START.x, RUNWAY_START.y + s.height + Math.sin(s.pitch) * 2.2, RUNWAY_START.z + s.along);
