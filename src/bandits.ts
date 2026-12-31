// The enemy fighters that guard the helicopter base: flight, damage and the encounter itself.
import * as THREE from "three";
import type { Launcher } from "./airDefense";
import { combatState } from "./combatState";
import { surfaceHeightAt } from "./desertWorld";
import { setDogfight } from "./gamePhase";
import { MISSION } from "./missionConfig";
import { announce, hunting, radioCall } from "./mission";
import { HELIBASE } from "./roads";
import { setViewMode } from "./viewMode";

export const BANDIT_LENGTH = 27;

const HEIGHT = 10;
const TURN_RATE = 0.75;
const MAX_BANK = 1.15;
const MIN_ALTITUDE = 110;
const MAX_ALTITUDE = 1500;
// One fighter leads in front of the player as a target while the other attacks from behind.
// They swap after this long. The last one left does both in turn.
const LEAD_SECONDS = 14;
const ATTACK_SECONDS = 9;
// Fighters are pushed apart from the player inside this range.
const MIN_RANGE = 380;
const GRAVITY = 90;

// Shaped like a launcher so weapons and missile warnings can treat it like one.
export interface Bandit extends Launcher {
  bandit: true;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  pitchAngle: number;
  roll: number;
  lead: boolean;
  side: number;
  // Seconds left in an evasive break, and until the next one may start.
  evade: number;
  recover: number;
  // How long the player has held it in the gun sight.
  watched: number;
  climb: number;
  // Flare salvos left, and seconds of flares still being dropped.
  flares: number;
  dropping: number;
  // Set once the wreck has reached the ground.
  gone: boolean;
}

export const bandits: Bandit[] = [];
let spawned = false;
const living: Bandit[] = [];
let clock = 0;
const NONE: Bandit[] = [];

export const isBandit = (item: object): item is Bandit => "bandit" in item;
export const getBanditTargets = (): Bandit[] => (living.length ? living : NONE);
export const banditsActive = () => living.length > 0;
// The helicopter can only be attacked once the fighters are down.
export const banditsCleared = () => spawned && living.length === 0;

const createBandit = (i: number, x: number, y: number, z: number, heading: number): Bandit => ({
  id: `bandit:${i}`,
  launcher: true,
  bandit: true,
  height: HEIGHT,
  radius: 24,
  heading,
  speed: 320,
  run: 0,
  // Weapons lead moving targets from the velocity, not the walking fields.
  rest: 1,
  destroyed: false,
  wreckTime: 0,
  smokeTimer: 0,
  x,
  y: y - HEIGHT / 2,
  z,
  scale: 1,
  yaw: heading,
  pitch: 0,
  cooldown: i * 8,
  position: new THREE.Vector3(x, y, z),
  velocity: new THREE.Vector3(),
  pitchAngle: 0,
  roll: 0,
  lead: i === 0,
  side: i % 2 ? -1 : 1,
  gone: false,
  evade: 0,
  recover: 0,
  watched: 0,
  climb: 0,
  flares: MISSION.banditFlares,
  dropping: 0,
});

// They arrive from the direction of the base.
const spawn = (player: THREE.Vector3) => {
  spawned = true;
  const to = Math.atan2(HELIBASE.x - player.x, HELIBASE.z - player.z);
  const y = THREE.MathUtils.clamp(player.y, 200, 900);
  for (let i = 0; i < MISSION.bandits; i++) {
    const across = (i - (MISSION.bandits - 1) / 2) * 500;
    const x = player.x + Math.sin(to) * 2600 + Math.cos(to) * across;
    const z = player.z + Math.cos(to) * 2600 - Math.sin(to) * across;
    const b = createBandit(i, x, y + i * 40, z, to + Math.PI);
    bandits.push(b);
    living.push(b);
  }
  combatState.autoFire = false;
  setViewMode("chase");
  setDogfight(true);
  announce("ENEMY FIGHTERS · SHOOT THEM DOWN");
  radioCall("bandits");
};

// A hard turn with a climb or dive, to shake the player off.
const breakAway = (b: Bandit) => {
  if (b.evade > 0 || b.recover > 0 || b.destroyed) return;
  b.evade = MISSION.banditBreakSeconds * (0.8 + Math.random() * 0.4);
  b.side = Math.random() < 0.5 ? -1 : 1;
  b.climb = (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.2);
};

// Cannon strikes make the pilot break at once.
export const hurtBandit = (b: Bandit) => {
  b.recover = 0;
  breakAway(b);
};

// Called as a missile leaves the rail. Flares decoy the first shot, and after that
// any shot not from close behind, while the fighter still has some.
export const decoyMissile = (b: Bandit, player: THREE.Vector3) => {
  const dx = b.position.x - player.x;
  const dz = b.position.z - player.z;
  const tail = (dx * b.velocity.x + dz * b.velocity.z) / (Math.hypot(dx, dz) * Math.hypot(b.velocity.x, b.velocity.z) || 1);
  b.recover = 0;
  breakAway(b);
  const onTail = tail > Math.cos(MISSION.banditTailAngle) && Math.hypot(dx, dz) < MISSION.banditTailRange;
  // The first missile is always seen coming.
  if (b.flares <= 0 || (onTail && b.flares < MISSION.banditFlares)) return false;
  b.flares--;
  b.dropping = 1.2;
  announce("FLARES · GET CLOSE BEHIND THE BANDIT");
  return true;
};

export const destroyBandit = (b: Bandit) => {
  if (b.destroyed) return;
  b.destroyed = true;
  combatState.destroyed.add(b.id);
  living.splice(living.indexOf(b), 1);
  if (living.length) radioCall("bandit-down");
  else {
    setDogfight(false);
    announce("SKIES CLEAR · DESTROY THE HELICOPTER");
    radioCall("bandits-clear");
  }
};

const aim = new THREE.Vector3();
const ahead = new THREE.Vector3();
const away = new THREE.Vector3();

const fly = (b: Bandit, dt: number, player: THREE.Vector3, playerVelocity: THREE.Vector3) => {
  // Take turns, so that there is always one in front while both are flying.
  const lead =
    living.length > 1
      ? living[Math.floor(clock / LEAD_SECONDS) % living.length] === b
      : clock % (LEAD_SECONDS + ATTACK_SECONDS) < LEAD_SECONDS;
  if (lead !== b.lead) {
    b.lead = lead;
    b.side = Math.random() < 0.5 ? -1 : 1;
  }

  // Each fighter holds a station along the player's flight path, weaving gently.
  ahead.set(playerVelocity.x, 0, playerVelocity.z);
  const playerSpeed = ahead.length();
  if (playerSpeed < 1) ahead.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
  else ahead.divideScalar(playerSpeed);
  const range = lead ? MISSION.banditStandoff : -MISSION.banditStandoff;
  const weave = (Math.sin(clock * 1.3) * 130 + Math.sin(clock * 2.9) * 50) * b.side;
  // Held in the sights for a moment, the pilot breaks away.
  const dx = b.position.x - player.x;
  const dy = b.position.y - player.y;
  const dz = b.position.z - player.z;
  const sighted =
    playerSpeed > 1 &&
    Math.hypot(dx, dy, dz) < 1500 &&
    (dx * ahead.x + dz * ahead.z) / (Math.hypot(dx, dz) || 1) > Math.cos(0.16);
  b.watched = sighted ? b.watched + dt : Math.max(0, b.watched - dt * 2);
  if (b.watched > MISSION.banditReaction) {
    b.watched = 0;
    breakAway(b);
  }
  aim.copy(player).addScaledVector(ahead, range);
  aim.x += ahead.z * weave;
  aim.z -= ahead.x * weave;
  // How far the fighter has to travel forward to reach its station.
  const gap = (aim.x - b.position.x) * ahead.x + (aim.z - b.position.z) * ahead.z;
  // Pass wide of the player on the way from one station to the other.
  const passing = Math.abs(gap) > 350;
  if (passing) {
    aim.x += ahead.z * b.side * 450;
    aim.z -= ahead.x * b.side * 450;
  }
  // In place, a leader flies the player's heading and an attacker points its nose at them.
  if (!passing && !lead) aim.copy(player);
  else aim.addScaledVector(ahead, 700);
  // A leader flies a little low, which puts it in the gun sight from the chase camera.
  const height = lead ? -MISSION.banditStandoff * 0.11 : 40;
  aim.y = THREE.MathUtils.clamp(player.y + height, MIN_ALTITUDE, MAX_ALTITUDE);
  aim.sub(b.position);

  const wantYaw = Math.atan2(aim.x, aim.z);
  const error = Math.atan2(Math.sin(wantYaw - b.yaw), Math.cos(wantYaw - b.yaw));
  let turn = THREE.MathUtils.clamp(error * 2, -TURN_RATE, TURN_RATE);
  let wantPitch = THREE.MathUtils.clamp(Math.atan2(aim.y, Math.hypot(aim.x, aim.z)), -0.4, 0.4);
  const evading = b.evade > 0;
  if (evading) {
    b.evade -= dt;
    // Reverses part-way through, so following the first turn isn't enough.
    const half = b.evade < MISSION.banditBreakSeconds * 0.4 ? -1 : 1;
    turn = MISSION.banditBreakTurn * b.side * half;
    wantPitch = b.climb * half;
    if (b.evade <= 0) b.recover = MISSION.banditRecover;
  } else b.recover = Math.max(0, b.recover - dt);
  b.yaw += turn * dt;
  b.pitchAngle += (wantPitch - b.pitchAngle) * Math.min(1, dt * 2);
  b.roll += (-THREE.MathUtils.clamp(turn / TURN_RATE, -1.3, 1.3) * MAX_BANK - b.roll) * Math.min(1, dt * 3);
  // Match the player's speed, then add or shed enough to reach the station.
  const wantSpeed = THREE.MathUtils.clamp(evading ? playerSpeed * 1.1 : playerSpeed + gap * 0.5, 180, 750);
  b.speed += (wantSpeed - b.speed) * Math.min(1, dt * 1.5);

  b.velocity
    .set(Math.sin(b.yaw) * Math.cos(b.pitchAngle), Math.sin(b.pitchAngle), Math.cos(b.yaw) * Math.cos(b.pitchAngle))
    .multiplyScalar(b.speed);
  b.position.addScaledVector(b.velocity, dt);
  away.subVectors(b.position, player);
  const distance = away.length();
  if (distance < MIN_RANGE && distance > 1) {
    b.position.addScaledVector(away, ((MIN_RANGE - distance) / distance) * Math.min(1, dt * 4));
  }
  b.position.y = THREE.MathUtils.clamp(b.position.y, MIN_ALTITUDE, MAX_ALTITUDE);
};

const fall = (b: Bandit, dt: number) => {
  b.wreckTime += dt;
  b.velocity.y -= GRAVITY * dt;
  b.position.addScaledVector(b.velocity, dt);
  b.roll += 3.5 * b.side * dt;
  b.pitchAngle = Math.max(-1.1, b.pitchAngle - 0.6 * dt);
  const ground = surfaceHeightAt(b.position.x, b.position.z);
  if (b.position.y <= ground + 4) {
    b.position.y = ground + 4;
    b.gone = true;
  }
};

export const updateBandits = (dt: number, player: THREE.Vector3, playerVelocity: THREE.Vector3) => {
  if (!spawned) {
    if (hunting() && Math.hypot(HELIBASE.x - player.x, HELIBASE.z - player.z) < MISSION.banditRange) spawn(player);
    return;
  }
  clock += dt;
  for (const b of bandits) {
    if (b.gone) continue;
    if (b.destroyed) fall(b, dt);
    else fly(b, dt, player, playerVelocity);
    b.x = b.position.x;
    b.y = b.position.y - HEIGHT / 2;
    b.z = b.position.z;
    b.cooldown = Math.max(0, b.cooldown - dt);
    b.dropping = Math.max(0, b.dropping - dt);
  }
};
