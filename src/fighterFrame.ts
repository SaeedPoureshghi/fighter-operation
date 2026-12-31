import * as THREE from "three";

// Nose-to-tail length of the fighter in world units.
export const FIGHTER_LENGTH = 24;
// An F-22 is 62 ft long, so one world unit is about this many feet.
export const FEET_PER_UNIT = 2.6;
// Scale for effects authored around an 8-unit fighter.
export const FIGHTER_SCALE = FIGHTER_LENGTH / 8;

// Near clipping plane in fighter view. A much smaller value wastes depth precision
// and makes the sea and the shoreline flicker where they meet.
export const FIGHTER_NEAR = 2;

export const CRUISE_SPEED = 300;
export const AFTERBURNER_SPEED = 650;

// Live state of the fighter, shared with weapons and the HUD.
export const fighterFrame = {
  matrix: new THREE.Matrix4(),
  velocity: new THREE.Vector3(),
  speed: CRUISE_SPEED,
  altitude: 0,
  heading: 0,
  // Afterburner strength from 0 to 1.
  burner: 0,
  gForce: 1,
  // Name of the maneuver in progress, or "".
  maneuver: "",
  // Where the pilot is steering, in normalized device coordinates.
  aim: { x: 0, y: 0 },
  // Landing gear extension from 0 (up) to 1 (down).
  gear: 0,
  // Current step of the automatic takeoff, shown on screen.
  takeoffStep: "",
  // Progress toward rotation speed, 0 to 1.
  takeoffProgress: 0,
  throttling: false,
};

// Mount points in fighter space as fractions of its length: +Z forward, +X left.
const mount = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).multiplyScalar(FIGHTER_LENGTH);
const CANNON = mount(-0.094, 0.006, 0.15); // above the right intake
const BAY = mount(0.056, -0.094, 0.05); // internal weapons bay

export const cannonPoint = (out = new THREE.Vector3()) => out.copy(CANNON).applyMatrix4(fighterFrame.matrix);

export const bayPoint = (side: number, out = new THREE.Vector3()) =>
  out.set(BAY.x * side, BAY.y, BAY.z).applyMatrix4(fighterFrame.matrix);
