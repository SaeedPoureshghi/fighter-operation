// The attack boats waiting off the friendly island on the flight home.
import * as THREE from "three";
import type { Launcher } from "./airDefense";
import { AIRBASE } from "./airbaseLayout";
import { SEA_LEVEL, islandInland } from "./coast";
import { combatState } from "./combatState";
import { MISSION } from "./missionConfig";
import { announce, mission, radioCall } from "./mission";

export const BOAT_LENGTH = 34;
const TOP_SPEED = 55;
// Each boat races around its own patch of water between the island and the mainland.
const PATROLS = [
  { x: -7550, z: -8580 },
  { x: -7450, z: -7450 },
  { x: -7450, z: -9700 },
];
const PATROL_RADIUS = 420;

export interface Boat extends Launcher {
  boat: true;
  velocity: THREE.Vector3;
  home: { x: number; z: number };
  turn: number;
  turnTarget: number;
  turnTimer: number;
  lean: number;
  // Seconds left in the current burst, and until the next one.
  burst: number;
  pause: number;
  nextShot: number;
}

const createBoat = (home: { x: number; z: number }, i: number): Boat => ({
  id: `boat:${i}`,
  launcher: true,
  boat: true,
  height: 14,
  radius: 20,
  heading: Math.random() * Math.PI * 2,
  speed: TOP_SPEED,
  run: 0,
  rest: 0,
  destroyed: false,
  wreckTime: 0,
  smokeTimer: 0,
  x: home.x,
  y: SEA_LEVEL,
  z: home.z,
  scale: 1,
  yaw: 0,
  pitch: 0,
  cooldown: 0,
  velocity: new THREE.Vector3(),
  home,
  turn: 0,
  turnTarget: 0,
  turnTimer: 0,
  lean: 0,
  burst: 0,
  pause: 1 + i * 0.6,
  nextShot: 0,
});

// `?boats=off` skips the boats, to test the landing on its own.
const DISABLED = new URLSearchParams(window.location.search).get("boats") === "off";

export const boats: Boat[] = DISABLED ? [] : PATROLS.map(createBoat);
const living: Boat[] = [...boats];
const NONE: Boat[] = [];
let waited = 0;
let called = false;

export const isBoat = (item: object): item is Boat => "boat" in item;
// Boats are only in play on the flight home.
export const getBoatTargets = (): Boat[] => (mission.stage === "returning" ? living : NONE);
export const boatsSunk = () => living.length === 0;
export const boatsAlerted = () => called && living.length > 0;

export const destroyBoat = (b: Boat) => {
  if (b.destroyed) return;
  b.destroyed = true;
  combatState.destroyed.add(b.id);
  living.splice(living.indexOf(b), 1);
  if (living.length) announce(`BOAT SUNK · ${living.length} LEFT`);
  else {
    announce("BOATS DESTROYED · CLEAR TO LAND");
    radioCall("boats-clear");
  }
};

export const updateBoats = (dt: number, player: THREE.Vector3) => {
  if (mission.stage !== "returning") return;
  // Overlord calls the boats out before the jet reaches the island.
  waited += dt;
  if (!called && living.length && waited > 4 && Math.hypot(player.x - AIRBASE.x, player.z - AIRBASE.z) < MISSION.boatCallRange) {
    called = true;
    announce("ATTACK BOATS · SINK THEM BEFORE LANDING");
    radioCall("boats");
  }

  for (const b of boats) {
    if (b.destroyed) {
      b.wreckTime += dt;
      b.speed *= Math.exp(-dt * 1.5);
    } else {
      // Hard, sudden turns, steering back when the boat strays or nears a shore.
      b.turnTimer -= dt;
      if (b.turnTimer <= 0) {
        b.turnTimer = 0.8 + Math.random() * 2.2;
        b.turnTarget = (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 1.2);
      }
      const strayed = Math.hypot(b.x - b.home.x, b.z - b.home.z) > PATROL_RADIUS;
      const nearShore = islandInland(b.x + Math.sin(b.heading) * 120, b.z + Math.cos(b.heading) * 120) > -60;
      let wanted = b.turnTarget;
      if (strayed || nearShore) {
        const home = Math.atan2(b.home.x - b.x, b.home.z - b.z) - b.heading;
        wanted = Math.sign(Math.atan2(Math.sin(home), Math.cos(home))) * 1.5;
      }
      b.turn += (wanted - b.turn) * Math.min(1, dt * 5);
      b.heading += b.turn * dt;
      b.speed = TOP_SPEED * (1 - Math.min(0.3, Math.abs(b.turn) * 0.18));
    }
    b.velocity.set(Math.sin(b.heading) * b.speed, 0, Math.cos(b.heading) * b.speed);
    b.x += b.velocity.x * dt;
    b.z += b.velocity.z * dt;
    b.lean += ((b.destroyed ? 0 : b.turn * 0.22) - b.lean) * Math.min(1, dt * 4);
  }
};
