import * as THREE from "three";
import { BuildingPlot, desertHeightAt } from "./desertWorld";
import { combatState } from "./combatState";
import { inCombat } from "./gamePhase";
import { recordSoldier } from "./mission";
import { nearRoad } from "./roads";
import { LAND_LIMIT, coastX, onDryLand } from "./coast";
import { worldScale } from "./worldScale";
import {
  Convoy,
  VEHICLE_HALF_WIDTH,
  VEHICLE_SPECS,
  Vehicle,
  VehicleKind,
  getConvoys,
  getVehicles,
  lanePoint,
  parkVehicle,
  setActiveParked,
} from "./convoys";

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
  post?: Post;
  // Patrols: the compound they're in or heading to, and the way there.
  yard: number;
  path: { x: number; z: number }[];
  // Seconds left standing still.
  wait: number;
  face: number;
  escort?: Convoy;
  // Offset inside the formation: sideways and backward.
  slotX: number;
  slotZ: number;
}

// A small walled compound with one gate.
export interface Camp {
  x: number;
  z: number;
  // Direction the gate faces.
  heading: number;
}

// What a squad that isn't escorting a convoy does: walk between two compounds,
// hang about a parked vehicle, or just stand around.
interface Post {
  x: number;
  z: number;
  camps?: [Camp, Camp];
  vehicle?: Vehicle;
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

const WALK_SPEED = 6.5;
// Share of the running pose used for a walk.
const WALK_POSE = 0.42;
export const CAMP_HALF = 34;
const CAMP_SPACING = 100;
const SQUAD_SPEED = 42;
const TURN_RATE = 5;
const PERSONAL_SPACE = 22;
// Men at ease stand much closer than men on the march.
const POST_SPACE = 10;
// Distances from the road center that keep escorts clear of traffic.
const ROADSIDE_NEAR = 60;
const ROADSIDE_FAR = 150;

// Kept across chunk reloads so soldiers don't snap back to their spawn points.
export const soldiers = new Map<string, Soldier>();
const posts = new Map<string, Post>();
let camps: Camp[] = [];
let escorts: Soldier[] = [];
let active: Soldier[] = [];
let buildings: BuildingPlot[] = [];
let escortMode = false;

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const alive = (s: Soldier) => !combatState.destroyed.has(s.id);

const clearGround = (x: number, z: number, room: number) =>
  !nearRoad(x, z, room + 40) &&
  onDryLand(x - room, z) &&
  buildings.every((b) => Math.hypot(b.x - x, b.z - z) > room + 25);

const hashKey = (key: string) => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
};

const PARKED_KINDS: VehicleKind[] = ["jeep", "truck", "apc"];

const createPost = (key: string, plot: BuildingPlot): Post => {
  const post: Post = { x: plot.x, z: plot.z, members: [] };
  const hash = hashKey(key);
  if (hash % 2) {
    // Two compounds with their gates facing each other.
    for (let turn = 0; turn < 4; turn++) {
      const a = plot.rotation + (turn * Math.PI) / 4;
      const pair = [1, -1].map((side) => ({
        x: plot.x + Math.sin(a) * CAMP_SPACING * side,
        z: plot.z + Math.cos(a) * CAMP_SPACING * side,
        heading: side > 0 ? a + Math.PI : a,
      })) as [Camp, Camp];
      if (pair.every((c) => clearGround(c.x, c.z, CAMP_HALF + 10))) {
        post.camps = pair;
        return post;
      }
    }
  }
  if (clearGround(plot.x, plot.z, 30)) {
    post.vehicle = parkVehicle(`vehicle:parked:${key}`, PARKED_KINDS[(hash >>> 3) % 3], plot.x, plot.z, plot.rotation);
  }
  return post;
};

// A point in a compound, `across` and `out` from its middle toward the gate.
const inCamp = (c: Camp, across: number, out: number) => ({
  x: c.x + Math.sin(c.heading) * out + Math.cos(c.heading) * across,
  z: c.z + Math.cos(c.heading) * out - Math.sin(c.heading) * across,
});
const campSpot = (c: Camp) => inCamp(c, rand(-25, 25), rand(-26, 18));
const campGate = (c: Camp) => inCamp(c, rand(-2, 2), CAMP_HALF + 4);

// Where soldier `i` of a post starts, or stands guard.
const postSpot = (post: Post, i: number) => {
  const v = post.vehicle;
  if (v) {
    // Three to each side, a few paces off the bodywork at whatever size it is drawn.
    const size = worldScale().vehicle;
    const side = i % 2 ? 1 : -1;
    const across = side * (VEHICLE_HALF_WIDTH * size + 9 + ((i * 37) % 5) * 3);
    const along = (Math.floor(i / 2) % 3 - 1) * VEHICLE_SPECS[v.kind].length * size * 0.9 + ((i * 53) % 4) * 3 - 4;
    return {
      x: v.x + Math.cos(v.heading) * across + Math.sin(v.heading) * along,
      z: v.z - Math.sin(v.heading) * across + Math.cos(v.heading) * along,
    };
  }
  const a = i * 2.4;
  const r = 16 + (i % 3) * 9;
  return { x: post.x + Math.sin(a) * r, z: post.z + Math.cos(a) * r };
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
        slotZ: rand(-60, count * 24),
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

const createSoldier = (id: string, x: number, z: number, height: number, heading: number) => {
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
    slotX: 0,
    slotZ: 0,
    yard: 0,
    path: [],
    wait: 0,
    face: heading,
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
      const s = createSoldier(`escort:${c.id}:${i}`, 0, 0, rand(19, 23), 0);
      s.escort = c;
      Object.assign(s, spots[i]);
      const p = escortSlot(c, s);
      s.x = p.x;
      s.z = p.z;
      s.y = desertHeightAt(p.x, p.z);
      s.heading = p.heading;
      escorts.push(s);
    }
    c.escortLength = size * 24 + 20;
  }
};

const joinPost = (s: Soldier, post: Post) => {
  const i = post.members.length;
  s.post = post;
  post.members.push(s);
  let p;
  if (post.camps) {
    s.yard = i % 2;
    p = campSpot(post.camps[s.yard]);
    // Staggered, so they don't all set off together.
    s.wait = rand(1, 16);
    s.face = rand(0, Math.PI * 2);
  } else {
    p = postSpot(post, i);
    s.wait = rand(2, 10);
    // Some watch the vehicle, others the desert.
    const inward = Math.atan2(post.x - p.x, post.z - p.z);
    s.face = i % 3 ? inward : inward + Math.PI;
  }
  Object.assign(s, { x: p.x, z: p.z, y: desertHeightAt(p.x, p.z), heading: s.face, run: 0 });
};

export const activateSoldiers = (plots: BuildingPlot[], obstacles: BuildingPlot[], escort = false) => {
  buildings = obstacles;
  escortMode = escort;
  if (!inCombat()) {
    active = [];
    camps = [];
    setActiveParked([]);
    return active;
  }
  if (!escorts.length) createEscorts();

  const inUse = new Set<Post>();
  const next = plots.map((plot) => {
    const key = plot.id.slice(0, plot.id.lastIndexOf(":"));
    let post = posts.get(key);
    if (!post) {
      post = createPost(key, plot);
      posts.set(key, post);
    }
    inUse.add(post);
    let soldier = soldiers.get(plot.id);
    if (!soldier) {
      soldier = createSoldier(plot.id, plot.x, plot.z, plot.height, plot.rotation);
      joinPost(soldier, post);
    }
    return soldier;
  });
  // Escorts first, so they survive if the instance limit is reached.
  active = escorts.concat(next);
  camps = [...inUse].flatMap((p) => p.camps ?? []);
  setActiveParked([...inUse].flatMap((p) => p.vehicle ?? []));
  return active;
};

export const getActiveSoldiers = () => active;
export const isHostageEscort = (id: string) => !!soldiers.get(id)?.escort?.vehicles[0].hostageConvoy;
export const getEscorts = () => escorts;
// Compounds near enough to draw.
export const getCamps = () => camps;
// Members of a squad that has already been in play, keyed like "cx:cz:army".
export const getSquadMembers = (key: string) => posts.get(key)?.members;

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

// Walks toward a point, or stands still once there. Returns true on arrival.
const walk = (s: Soldier, x: number, z: number, dt: number) => {
  const dx = x - s.x;
  const dz = z - s.z;
  const distance = Math.hypot(dx, dz);
  const moving = distance > 1.5;
  const step = moving ? Math.min(distance, WALK_SPEED * dt) : 0;
  if (moving) {
    s.x += (dx / distance) * step;
    s.z += (dz / distance) * step;
    s.phase = (s.phase + (step / (s.height * worldScale().soldier * 1.6)) * Math.PI * 2) % (Math.PI * 2);
  }
  s.speed = moving ? WALK_SPEED : 0;
  s.run = THREE.MathUtils.clamp(s.run + (moving ? 2 : -2) * dt, 0, WALK_POSE);
  s.heading = turnToward(s.heading, moving ? Math.atan2(dx, dz) : s.face, (moving ? TURN_RATE : 1.5) * dt);
  return !moving;
};

const updatePatrol = (s: Soldier, pair: [Camp, Camp], dt: number) => {
  if (s.path.length) {
    if (walk(s, s.path[0].x, s.path[0].z, dt)) s.path.shift();
    return;
  }
  walk(s, s.x, s.z, dt);
  s.wait -= dt;
  if (s.wait > 0) return;
  // Out through this gate, across, and in through the other.
  const from = pair[s.yard];
  s.yard = 1 - s.yard;
  const to = pair[s.yard];
  s.path = [campGate(from), campGate(to), campSpot(to)];
  s.wait = rand(7, 18);
  s.face = rand(0, Math.PI * 2);
};

const updateGuard = (s: Soldier, post: Post, dt: number) => {
  const spot = postSpot(post, post.members.indexOf(s));
  const shift = s.path[0];
  const there = walk(s, spot.x + (shift?.x ?? 0), spot.z + (shift?.z ?? 0), dt);
  if (!there) return;
  s.wait -= dt;
  if (s.wait > 0) return;
  // Now and then look the other way, or shift a pace or two.
  s.wait = rand(5, 14);
  s.face += rand(-1.2, 1.2);
  s.path = Math.random() < 0.3 ? [{ x: rand(-2.5, 2.5), z: rand(-2.5, 2.5) }] : [];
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
      const space = s.post && o.post ? POST_SPACE : PERSONAL_SPACE;
      if (Math.abs(dx) > space || Math.abs(dz) > space || !alive(o)) continue;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d >= space) continue;
      const push = (space - d) / 2 / d;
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
      // Parked vehicles are stood beside closely, at the size they are drawn.
      const size = v.parked ? worldScale().vehicle : 1;
      const margin = v.parked ? 2 : 10;
      const halfLength = (VEHICLE_SPECS[v.kind].length / 2) * size + margin;
      const halfWidth = VEHICLE_HALF_WIDTH * size + margin;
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
    } else if (s.post?.camps) {
      updatePatrol(s, s.post.camps, dt);
    } else if (s.post) {
      updateGuard(s, s.post, dt);
    }
  }

  separate();
  for (const s of active) {
    if (!alive(s)) continue;
    if (!escortMode) s.x = Math.max(s.x, coastX(s.z) + LAND_LIMIT);
    s.y = desertHeightAt(s.x, s.z);
  }
};
