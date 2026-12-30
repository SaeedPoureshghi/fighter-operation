import * as THREE from "three";
import { BuildingPlot, desertHeightAt } from "./desertWorld";
import { combatState } from "./combatState";
import { inCombat } from "./gamePhase";
import { recordSoldier } from "./mission";
import { nearRoad } from "./roads";
import { LAND_LIMIT, coastX, onDryLand } from "./coast";
import { Convoy, VEHICLE_HALF_WIDTH, VEHICLE_SPECS, getConvoys, getVehicles, lanePoint } from "./convoys";

export interface Soldier {
  id: string;
  x: number;
  y: number;
  z: number;
  height: number;
  heading: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  speed: number;
  run: number;
  phase: number;
  rest: number;
  // Fall progress from 0 (standing) to 1 (lying on the ground).
  fall: number;
  fallDir: number;
  blast?: BlastFlight;
  squad?: Squad;
  escort?: Convoy;
  // Offset inside the formation: sideways and backward.
  slotX: number;
  slotZ: number;
}

interface Squad {
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  heading: number;
  speed: number;
  rest: number;
  members: Soldier[];
}

interface BlastFlight {
  vx: number;
  vy: number;
  vz: number;
  delay: number;
  time: number;
  airTime: number;
  // Total tumble angle, chosen so the body lands flat.
  spin: number;
  roll: number;
  twist: number;
  angle: number;
  rollAngle: number;
  air: number;
  landed: boolean;
  bounces: number;
  onLand?: () => void;
}

const FALL_SECONDS = 1.3;
const GRAVITY = 150;

const ROAM_RADIUS = 500;
const MIN_TRIP = 200;
const SQUAD_SPACING = 300;
const SQUAD_SPEED = 42;
const BUILDING_CLEARANCE = 110;
const TURN_RATE = 5;
const FILE_GAP = 28;
const RANK_GAP = 32;
const PERSONAL_SPACE = 16;
// Distances from the road center that keep escorts clear of traffic.
const ROADSIDE_NEAR = 60;
const ROADSIDE_FAR = 105;

// Kept across chunk reloads so soldiers don't snap back to their spawn points.
export const soldiers = new Map<string, Soldier>();
const squads = new Map<string, Squad>();
let activeSquads: Squad[] = [];
let escorts: Soldier[] = [];
let active: Soldier[] = [];
let buildings: BuildingPlot[] = [];
let escortMode = false;

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const alive = (s: Soldier) => !combatState.destroyed.has(s.id);

const isCrowded = (self: Squad, x: number, z: number) => {
  if (nearRoad(x, z, 150) || !onDryLand(x - 80, z)) return true;
  for (const b of buildings) {
    if (Math.abs(b.x - x) < BUILDING_CLEARANCE && Math.abs(b.z - z) < BUILDING_CLEARANCE) return true;
  }
  for (const other of activeSquads) {
    if (other === self || !other.members.some(alive)) continue;
    if (Math.hypot(other.targetX - x, other.targetZ - z) < SQUAD_SPACING) return true;
  }
  return false;
};

const pickDestination = (squad: Squad) => {
  for (let attempt = 0; attempt < 12; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = rand(MIN_TRIP, ROAM_RADIUS);
    const x = squad.x + Math.sin(angle) * distance;
    const z = squad.z + Math.cos(angle) * distance;
    if (Math.hypot(x - squad.homeX, z - squad.homeZ) > ROAM_RADIUS) continue;
    if (isCrowded(squad, x, z)) continue;
    squad.targetX = x;
    squad.targetZ = z;
    return;
  }
  squad.targetX = squad.homeX;
  squad.targetZ = squad.homeZ;
};

// Two-file column with a little looseness.
const slotFor = (i: number) => ({
  slotX: ((i % 2) - 0.5) * FILE_GAP + rand(-3, 3),
  slotZ: Math.floor(i / 2) * RANK_GAP + (i % 2) * 10 + rand(-3, 3),
});

const squadSlot = (squad: Squad, s: Soldier) => {
  const sin = Math.sin(squad.heading);
  const cos = Math.cos(squad.heading);
  return { x: squad.x + cos * s.slotX - sin * s.slotZ, z: squad.z - sin * s.slotX - cos * s.slotZ };
};

const escortSlot = (c: Convoy, s: Soldier) => lanePoint(c.road, c.tail - c.dir * s.slotZ, c.dir, s.slotX);

// Loose cluster of random spots on the ground beside the road.
const scatterBesideRoad = (count: number, side: number) => {
  const spots: { slotX: number; slotZ: number }[] = [];
  for (let i = 0; i < count; i++) {
    let best = { slotX: 0, slotZ: 0 };
    let bestGap = -1;
    for (let attempt = 0; attempt < 20; attempt++) {
      const spot = {
        slotX: side * rand(ROADSIDE_NEAR, ROADSIDE_FAR),
        slotZ: rand(-60, count * 14),
      };
      const gap = Math.min(Infinity, ...spots.map((o) => Math.hypot(o.slotX - spot.slotX, o.slotZ - spot.slotZ)));
      if (gap > bestGap) {
        best = spot;
        bestGap = gap;
      }
      if (gap > PERSONAL_SPACE * 1.6) break;
    }
    spots.push(best);
  }
  return spots;
};

const createSoldier = (id: string, x: number, z: number, height: number, heading: number, i: number) => {
  const s: Soldier = {
    id,
    x,
    y: desertHeightAt(x, z),
    z,
    height,
    heading,
    homeX: x,
    homeZ: z,
    targetX: x,
    targetZ: z,
    speed: SQUAD_SPEED,
    run: 1,
    phase: rand(0, Math.PI * 2),
    rest: 0,
    fall: 0,
    fallDir: 0,
    ...slotFor(i),
  };
  soldiers.set(id, s);
  return s;
};

const createEscorts = () => {
  escorts = [];
  for (const c of getConvoys()) {
    const size = 6 + Math.floor(Math.random() * 3);
    // Walk on the side opposite to where vehicles swerve around wrecks.
    const spots = scatterBesideRoad(size, -c.bypassSide);
    for (let i = 0; i < size; i++) {
      const s = createSoldier(`escort:${c.id}:${i}`, 0, 0, rand(19, 23), 0, i);
      s.escort = c;
      Object.assign(s, spots[i]);
      const p = escortSlot(c, s);
      s.x = p.x;
      s.z = p.z;
      s.y = desertHeightAt(p.x, p.z);
      s.heading = p.heading;
      escorts.push(s);
    }
    c.escortLength = size * 14 + 20;
  }
};

export const activateSoldiers = (plots: BuildingPlot[], obstacles: BuildingPlot[], escort = false) => {
  buildings = obstacles;
  escortMode = escort;
  if (!inCombat()) {
    active = [];
    activeSquads = [];
    return active;
  }
  if (!escorts.length) createEscorts();

  const fresh: Squad[] = [];
  const inUse = new Set<Squad>();
  const next = plots.map((plot) => {
    const key = plot.id.slice(0, plot.id.lastIndexOf(":"));
    let squad = squads.get(key);
    if (!squad) {
      squad = {
        x: plot.x,
        z: plot.z,
        homeX: plot.x,
        homeZ: plot.z,
        targetX: plot.x,
        targetZ: plot.z,
        heading: plot.rotation,
        speed: SQUAD_SPEED * rand(0.9, 1.1),
        rest: 0,
        members: [],
      };
      squads.set(key, squad);
      fresh.push(squad);
    }
    inUse.add(squad);
    let soldier = soldiers.get(plot.id);
    if (!soldier) {
      soldier = createSoldier(plot.id, plot.x, plot.z, plot.height, plot.rotation, squad.members.length);
      soldier.squad = squad;
      squad.members.push(soldier);
    }
    return soldier;
  });
  // Escorts first, so they survive if the instance limit is reached.
  active = escorts.concat(next);
  activeSquads = [...inUse];
  fresh.forEach((squad) => {
    pickDestination(squad);
    squad.heading = Math.atan2(squad.targetX - squad.x, squad.targetZ - squad.z);
    squad.members.forEach((s) => {
      const p = squadSlot(squad, s);
      s.x = p.x;
      s.z = p.z;
      s.y = desertHeightAt(p.x, p.z);
      s.heading = squad.heading;
    });
  });
  return active;
};

export const getActiveSoldiers = () => active;
export const isHostageEscort = (id: string) => !!soldiers.get(id)?.escort?.vehicles[0].hostageConvoy;
export const getEscorts = () => escorts;
// Members of a squad that has already been in play, keyed like "cx:cz:army".
export const getSquadMembers = (key: string) => squads.get(key)?.members;

// Knocks a soldier down in the direction of the shot and leaves the body there.
export const knockDownSoldier = (id: string, shotX: number, shotZ: number) => {
  const s = soldiers.get(id);
  if (!s) return;
  combatState.destroyed.add(id);
  recordSoldier(isHostageEscort(id));
  const along = Math.sin(s.heading) * shotX + Math.cos(s.heading) * shotZ;
  s.fallDir = along > 0 ? 1 : -1;
  s.fall = 0.001;
};

// Hurls a soldier through the air along (dirX, dirZ). power runs from 0 to 1.
export const blastSoldier = (
  id: string,
  dirX: number,
  dirZ: number,
  power: number,
  delay: number,
  onLand?: () => void
) => {
  const s = soldiers.get(id);
  if (!s) return;
  combatState.destroyed.add(id);
  recordSoldier(isHostageEscort(id));
  const along = Math.sin(s.heading) * dirX + Math.cos(s.heading) * dirZ;
  s.fallDir = along > 0 ? 1 : -1;
  s.fall = 0.001;
  s.run = 0;
  // Line the body up with the throw so it tumbles head over heels.
  s.heading = Math.atan2(dirX, dirZ) + (s.fallDir > 0 ? 0 : Math.PI);

  const vy = rand(140, 165) * (0.7 + 0.3 * power);
  const push = rand(95, 120) * (0.6 + 0.4 * power);
  const flips = power > 0.5 && Math.random() < 0.6 ? 1 : 0;
  s.blast = {
    vx: dirX * push,
    vy,
    vz: dirZ * push,
    delay,
    time: 0,
    airTime: (2 * vy) / GRAVITY,
    spin: s.fallDir * (Math.PI / 2 + flips * Math.PI * 2),
    roll: rand(-0.6, 0.6),
    twist: rand(-1.5, 1.5),
    angle: 0,
    rollAngle: 0,
    air: 0,
    landed: false,
    bounces: 0,
    onLand,
  };
};

const updateBlast = (s: Soldier, b: BlastFlight, dt: number) => {
  if (b.delay > 0) {
    b.delay -= dt;
    return;
  }
  if (s.fall >= 1) return;

  b.time += dt;
  b.vy -= GRAVITY * dt;
  s.x += b.vx * dt;
  s.z += b.vz * dt;
  if (!escortMode) s.x = Math.max(s.x, coastX(s.z) + LAND_LIMIT * 0.5);
  s.y += b.vy * dt;
  const ground = desertHeightAt(s.x, s.z);

  if (!b.landed) {
    const t = Math.min(1, b.time / b.airTime);
    b.angle = b.spin * (1 - (1 - t) * (1 - t) * 0.6 - 0.4 * (1 - t));
    b.rollAngle = b.roll * Math.sin(Math.PI * t);
    s.heading += b.twist * dt;
    b.air = Math.min(1, b.time * 6) * (1 - 0.5 * t);
    s.phase += dt * 9;
    s.fall = 0.001 + t * 0.7;
  } else {
    b.angle += (b.spin - b.angle) * Math.min(1, dt * 12);
    b.rollAngle *= Math.exp(-10 * dt);
    b.air = Math.max(0, b.air - dt * 4);
    s.fall = Math.min(0.99, s.fall + dt);
  }

  if (s.y <= ground && b.vy < 0) {
    s.y = ground;
    if (!b.landed) {
      b.landed = true;
      b.onLand?.();
    }
    if (b.bounces < 1) {
      b.bounces++;
      b.vy = 22;
      b.vx *= 0.4;
      b.vz *= 0.4;
      b.angle = b.spin - s.fallDir * 0.25;
    } else {
      b.angle = b.spin;
      b.rollAngle = 0;
      b.air = 0;
      s.fall = 1;
    }
  }
};

const turnToward = (heading: number, goal: number, maxStep: number) => {
  const turn = Math.atan2(Math.sin(goal - heading), Math.cos(goal - heading));
  return heading + THREE.MathUtils.clamp(turn, -maxStep, maxStep);
};

const updateSquad = (squad: Squad, dt: number) => {
  if (squad.rest > 0) {
    squad.rest -= dt;
    if (squad.rest <= 0) pickDestination(squad);
    return;
  }
  const dx = squad.targetX - squad.x;
  const dz = squad.targetZ - squad.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 2) {
    squad.rest = rand(1, 3);
    return;
  }
  const goal = Math.atan2(dx, dz);
  squad.heading = turnToward(squad.heading, goal, 1.8 * dt);
  const facing = Math.max(0.2, Math.cos(goal - squad.heading));
  const step = Math.min(distance, squad.speed * facing * dt);
  squad.x += (dx / distance) * step;
  squad.z += (dz / distance) * step;
};

// Steers a soldier toward its place in the formation.
const follow = (s: Soldier, x: number, z: number, pace: number, heading: number, dt: number) => {
  const dx = x - s.x;
  const dz = z - s.z;
  const distance = Math.hypot(dx, dz);
  const speed = Math.min(pace + distance * 2, Math.max(pace, SQUAD_SPEED) * 1.5);
  const step = Math.min(distance, speed * dt);
  if (step > 1e-4) {
    s.x += (dx / distance) * step;
    s.z += (dz / distance) * step;
  }
  const moving = dt > 0 ? step / dt : 0;
  s.speed = moving;
  s.rest = moving < 3 ? 1 : 0;
  s.run = THREE.MathUtils.clamp(s.run + (moving > 3 ? 3 : -3) * dt, 0, 1);
  const goal = distance > 20 ? Math.atan2(dx, dz) : heading;
  s.heading = turnToward(s.heading, goal, TURN_RATE * dt);
  s.phase = (s.phase + (step / (s.height * 1.8)) * Math.PI * 2) % (Math.PI * 2);
};

// Pushes soldiers out of vehicles and away from each other.
const separate = () => {
  const vehicles = getVehicles();
  for (let i = 0; i < active.length; i++) {
    const s = active[i];
    if (!alive(s)) continue;
    for (let j = i + 1; j < active.length; j++) {
      const o = active[j];
      const dx = o.x - s.x;
      const dz = o.z - s.z;
      if (Math.abs(dx) > PERSONAL_SPACE || Math.abs(dz) > PERSONAL_SPACE || !alive(o)) continue;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d >= PERSONAL_SPACE) continue;
      const push = (PERSONAL_SPACE - d) / 2 / d;
      s.x -= dx * push;
      s.z -= dz * push;
      o.x += dx * push;
      o.z += dz * push;
    }
    for (const v of vehicles) {
      const dx = s.x - v.x;
      const dz = s.z - v.z;
      if (Math.abs(dx) > 60 || Math.abs(dz) > 60) continue;
      const sin = Math.sin(v.heading);
      const cos = Math.cos(v.heading);
      const along = dx * sin + dz * cos;
      const side = dx * cos - dz * sin;
      const halfLength = VEHICLE_SPECS[v.kind].length / 2 + 10;
      const halfWidth = VEHICLE_HALF_WIDTH + 10;
      const outAlong = halfLength - Math.abs(along);
      const outSide = halfWidth - Math.abs(side);
      if (outAlong <= 0 || outSide <= 0) continue;
      if (outSide < outAlong) {
        const push = outSide * (side < 0 ? -1 : 1);
        s.x += cos * push;
        s.z -= sin * push;
      } else {
        const push = outAlong * (along < 0 ? -1 : 1);
        s.x += sin * push;
        s.z += cos * push;
      }
    }
  }
};

export const updateSoldiers = (dt: number) => {
  activeSquads.forEach((squad) => updateSquad(squad, dt));

  for (const s of active) {
    if (s.blast) {
      updateBlast(s, s.blast, dt);
      continue;
    }
    if (s.fall > 0) {
      if (s.fall < 1) {
        s.fall = Math.min(1, s.fall + dt / FALL_SECONDS);
        // Carry a little momentum into the fall.
        const slide = s.speed * s.run * 0.5 * dt;
        s.x += Math.sin(s.heading) * slide;
        s.z += Math.cos(s.heading) * slide;
        s.y = desertHeightAt(s.x, s.z);
        s.run = Math.max(0, s.run - dt * 3);
      }
      continue;
    }
    if (!alive(s)) continue;

    if (s.escort) {
      const p = escortSlot(s.escort, s);
      follow(s, p.x, p.z, s.escort.tailSpeed, p.heading, dt);
    } else if (s.squad) {
      const p = squadSlot(s.squad, s);
      follow(s, p.x, p.z, s.squad.rest > 0 ? 0 : s.squad.speed, s.squad.heading, dt);
    }
  }

  separate();
  for (const s of active) {
    if (!alive(s)) continue;
    if (!escortMode) s.x = Math.max(s.x, coastX(s.z) + LAND_LIMIT);
    s.y = desertHeightAt(s.x, s.z);
  }
};
