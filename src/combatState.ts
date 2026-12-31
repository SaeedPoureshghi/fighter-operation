export type WeaponType = "gun" | "rocket";

export interface ArmyTarget {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export const combatState = {
  weapon: "gun" as WeaponType,
  firing: false,
  autoFire: false,
  locked: false,
  lockedId: "",
  lockedRange: 0,
  rocketReadyAt: 0,
  gunFill: 1,
  rocketFill: 1,
  destroyed: new Set<string>(),
  damage: new Map<string, number>(),
  shake: 0,
  // Seconds until the aerial missile lands, or 0 when none is in flight.
  missileEta: 0,
  // Box drawn around the point a fired rocket is heading for. Position is in
  // normalized device coordinates, size is a fraction of the screen height.
  rocketLock: { visible: false, x: 0, y: 0, size: 0, progress: 0, label: "", id: 0 },
  // Time of the last shot fired at the hostage convoy.
  hostageFireAt: -Infinity,
  // On-screen position of the hostage vehicle, in normalized device coordinates.
  hostageMarker: { x: 0, y: 0, visible: false, lost: false },
  armyTargets: [] as ArmyTarget[],
};

export const ROCKET_COOLDOWN_MS = 5000;
// The fighter's rotary cannon streams rounds; each does a fraction of a hit.
export const GUN_FIRE_INTERVAL_MS = 30;
export const CANNON_DAMAGE = 0.4;

// Bullets needed to destroy one enemy. A rocket destroys everything in its blast at once.
export const GUN_HITS_TO_KILL = 4;
export const GUN_SPEED = 2400;
export const GUN_RANGE = 1500;
export const GUN_LOCK_RADIUS = 0.08;

// In the aerial view the gun lobs slow bursts of several rounds with a pause between shots.
export const AERIAL_GUN_INTERVAL_MS = 650;
export const AERIAL_GUN_SPEED = 550;
export const AERIAL_GUN_MIN_ROUNDS = 5;
export const AERIAL_GUN_MAX_ROUNDS = 8;
export const AERIAL_GUN_SPREAD = 28;
export const AERIAL_GUN_STAGGER = 160;

// Seconds an aerial missile takes to reach its target.
export const AERIAL_ROCKET_FLIGHT = 3.5;

export const ROCKET_SPEED = 1600;
// Seconds a missile falls clear of the bay before its motor lights.
export const MISSILE_DROP_TIME = 0.18;
export const ROCKET_RANGE = 2200;
export const ROCKET_LOCK_RADIUS = 0.14;

// Farthest a target can be locked in the fighter view. Infantry are small,
// so they drop out sooner than vehicles and launchers.
export const FIGHTER_LOCK_RANGE = {
  gun: { infantry: 750, large: 1000 },
  rocket: { infantry: 1000, large: 1500 },
};
export const ROCKET_BLAST_RADIUS = 120;
