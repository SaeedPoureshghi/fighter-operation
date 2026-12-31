import { combatState } from "./combatState";
import { inCombat } from "./gamePhase";
import { desertHeightAt } from "./desertWorld";
import { HOSTAGE_ROAD, LOOP_ROAD, Road, roadPoint } from "./roads";
import { MISSION } from "./missionConfig";
import { hostageProgress, mission, missionLive, recordVehicle } from "./mission";

export type VehicleKind = "truck" | "apc" | "jeep";

// Shares the fields weapons use for soldiers, so both can be targeted alike.
export interface Vehicle {
  id: string;
  kind: VehicleKind;
  vehicle: true;
  x: number;
  y: number;
  z: number;
  height: number;
  radius: number;
  heading: number;
  speed: number;
  run: number;
  rest: number;
  along: number;
  lane: number;
  cruise: number;
  dir: number;
  road: Road;
  wrecked: boolean;
  wreckTime: number;
  twist: number;
  twistTarget: number;
  // Strength of the rocking on the suspension, from 0 (still) to 1 (direct blast).
  jolt: number;
  joltTarget: number;
  joltPhase: number;
  smokeTimer: number;
  convoy: number;
  hostageConvoy: boolean;
  hostage: boolean;
  steer: number;
  // Offset behind the head of the convoy at the start.
  slot: number;
  // Standing empty at a post. Destroying it doesn't count toward the mission.
  parked?: boolean;
}

export interface Convoy {
  id: number;
  road: Road;
  dir: number;
  cruise: number;
  vehicles: Vehicle[];
  // Point on the road just behind the last vehicle, where the escort follows.
  tail: number;
  tailSpeed: number;
  escortLength: number;
  hold: number;
  bypassSide: number;
}

export const VEHICLE_SPECS: Record<VehicleKind, { length: number; height: number; hits: number }> = {
  truck: { length: 62, height: 26, hits: 10 },
  apc: { length: 56, height: 22, hits: 16 },
  jeep: { length: 40, height: 16, hits: 7 },
};

export const CONVOY_COUNT = 10;
export const VEHICLE_HALF_WIDTH = 13;
const GAP = 110;
const TAIL_GAP = 110;
const ESCORT_LENGTH = 150;
const HOLD_SECONDS = 3;
const BYPASS_OFFSET = 46;
const BYPASS_FLAT = 65;
const BYPASS_RAMP = 90;
const HOSTAGE_START = 500;

let convoys: Convoy[] = [];
let vehicles: Vehicle[] = [];
const parked = new Map<string, Vehicle>();
let activeParked: Vehicle[] = [];
// Convoy vehicles and the parked ones close enough to matter.
let targets: Vehicle[] = [];

const rand = (min: number, max: number) => min + Math.random() * (max - min);

// Position on a road, shifted sideways by `lane`.
export const lanePoint = (road: Road, along: number, dir: number, lane: number) => {
  const p = roadPoint(road, along);
  const q = roadPoint(road, along + dir * 15);
  const heading = Math.atan2(q.x - p.x, q.z - p.z);
  return { x: p.x + Math.cos(heading) * lane, z: p.z - Math.sin(heading) * lane, heading };
};

const place = (v: Vehicle) => {
  const p = lanePoint(v.road, v.along, v.dir, v.lane);
  v.x = p.x;
  v.z = p.z;
  v.y = desertHeightAt(v.x, v.z);
  v.heading = p.heading + v.twist + v.steer;
};

// Where a vehicle will be after `seconds`, following the curve of its road.
export const predictVehicle = (v: Vehicle, seconds: number) =>
  lanePoint(v.road, v.along + v.dir * v.speed * seconds, v.dir, v.lane);

const createConvoy = (id: number, road: Road, cruise: number, start: number, count: number, hostageConvoy: boolean): Convoy => {
  // The hostages ride in a truck or jeep, never the armored carrier.
  const hostageIndex = hostageConvoy ? 1 + Math.floor(Math.random() * (count - 1)) : -1;
  const list: Vehicle[] = [];
  for (let i = 0; i < count; i++) {
    let kind: VehicleKind = i === 0 ? "apc" : i === count - 1 ? "jeep" : Math.random() < 0.75 ? "truck" : "apc";
    if (i === hostageIndex && kind === "apc") kind = "truck";
    const spec = VEHICLE_SPECS[kind];
    const v: Vehicle = {
      id: `vehicle:${id}:${i}`,
      kind,
      vehicle: true,
      x: 0,
      y: 0,
      z: 0,
      height: spec.height,
      radius: spec.length * 0.5,
      heading: 0,
      speed: hostageConvoy ? 0 : cruise,
      run: 1,
      rest: 0,
      along: start - i * GAP,
      lane: 0,
      cruise,
      dir: 1,
      road,
      wrecked: false,
      wreckTime: 0,
      twist: 0,
      twistTarget: 0,
      jolt: 0,
      joltTarget: 0,
      joltPhase: 0,
      smokeTimer: 0,
      convoy: id,
      hostageConvoy,
      hostage: i === hostageIndex,
      steer: 0,
      slot: i * GAP,
    };
    place(v);
    list.push(v);
  }
  return {
    id,
    road,
    dir: 1,
    cruise,
    vehicles: list,
    tail: list[count - 1].along - TAIL_GAP,
    tailSpeed: hostageConvoy ? 0 : cruise,
    escortLength: ESCORT_LENGTH,
    hold: 0,
    bypassSide: Math.random() < 0.5 ? 1 : -1,
  };
};

// Creates the fixed set of convoys once: nine circling the loop and the hostage convoy.
export const setupConvoys = () => {
  if (convoys.length) return;
  const enemies = CONVOY_COUNT - 1;
  const counts = Array.from({ length: enemies }, () => 3 + Math.floor(Math.random() * 3));
  for (let i = 0; counts.reduce((a, b) => a + b, 0) < MISSION.minEnemyVehicles; i++) {
    if (counts[i % enemies] < 5) counts[i % enemies]++;
  }
  const cruise = 42;
  const offset = Math.random() * LOOP_ROAD.length;
  convoys = counts.map((n, i) =>
    createConvoy(i, LOOP_ROAD, cruise, offset + (i / enemies) * LOOP_ROAD.length + rand(-150, 150), n, false)
  );
  const pace = (HOSTAGE_ROAD.length - HOSTAGE_START) / MISSION.hostageJourney;
  convoys.push(createConvoy(enemies, HOSTAGE_ROAD, pace, HOSTAGE_START, 4, true));
  vehicles = convoys.flatMap((c) => c.vehicles);
  targets = vehicles.concat(activeParked);
};

// A vehicle left standing, remembered so a wreck stays a wreck.
export const parkVehicle = (id: string, kind: VehicleKind, x: number, z: number, heading: number) => {
  let v = parked.get(id);
  if (!v) {
    const spec = VEHICLE_SPECS[kind];
    v = {
      id, kind, vehicle: true, parked: true,
      x, y: desertHeightAt(x, z), z, heading,
      height: spec.height, radius: spec.length * 0.5,
      speed: 0, run: 1, rest: 0, along: 0, lane: 0, cruise: 0, dir: 1, road: LOOP_ROAD,
      wrecked: false, wreckTime: 0, twist: 0, twistTarget: 0,
      jolt: 0, joltTarget: 0, joltPhase: 0, smokeTimer: 0,
      convoy: -1, hostageConvoy: false, hostage: false, steer: 0, slot: 0,
    };
    parked.set(id, v);
  }
  return v;
};

export const setActiveParked = (list: Vehicle[]) => {
  activeParked = list;
  targets = vehicles.concat(activeParked);
};

// Convoys stay hidden and parked until the fight begins.
const NO_CONVOYS: Convoy[] = [];
const NO_VEHICLES: Vehicle[] = [];
export const getConvoys = () => (inCombat() ? convoys : NO_CONVOYS);
export const getVehicles = () => (inCombat() ? targets : NO_VEHICLES);
export const getHostageVehicle = () => getVehicles().find((v) => v.hostage);
export const hostageConvoyNear = (x: number, z: number, radius: number) =>
  getVehicles().some((v) => v.hostageConvoy && !v.wrecked && Math.hypot(v.x - x, v.z - z) < radius);

// Heavier vehicles rock less under the same hit.
const JOLT_SCALE: Record<VehicleKind, number> = { truck: 1, apc: 0.8, jeep: 1.15 };
// About two and a half sways per second, like a loaded truck on its springs.
const JOLT_RATE = 2.5 * Math.PI * 2;

// Rocks a vehicle on its suspension. Repeated light hits build up only to `cap`.
export const joltVehicle = (v: Vehicle, strength: number, cap = 1) => {
  const amount = strength * JOLT_SCALE[v.kind];
  const limit = cap * JOLT_SCALE[v.kind];
  if (v.joltTarget < limit) v.joltTarget = Math.min(limit, v.joltTarget + amount);
};

// Current sway of the body: side-to-side roll, fore-and-aft pitch, and a slight shift.
export const vehicleSway = (v: Vehicle) => {
  const s = v.jolt;
  const p = v.joltPhase;
  return {
    roll: Math.sin(p) * 0.15 * s,
    pitch: Math.sin(p * 0.8 + 1.3) * 0.06 * s,
    yaw: Math.sin(p * 0.6 + 0.7) * 0.05 * s,
    shift: Math.sin(p - 0.6) * 2.4 * s,
  };
};

const updateJolt = (v: Vehicle, dt: number) => {
  if (v.jolt === 0 && v.joltTarget === 0) return;
  v.joltPhase += JOLT_RATE * dt;
  // Ease in over a fraction of a second, then let it die away.
  v.jolt += (v.joltTarget - v.jolt) * Math.min(1, dt * 12);
  v.joltTarget *= Math.exp(-0.8 * dt);
  if (v.joltTarget < 0.005 && v.jolt < 0.01) {
    v.jolt = 0;
    v.joltTarget = 0;
    v.joltPhase = 0;
  }
};

export const destroyVehicle = (id: string, byBlast: boolean) => {
  const v = parked.get(id) ?? vehicles.find((item) => item.id === id);
  if (!v || v.wrecked) return;
  combatState.destroyed.add(id);
  if (v.parked) {
    v.wrecked = true;
    joltVehicle(v, byBlast ? 1 : 0.7, byBlast ? 1 : 0.7);
    return;
  }
  recordVehicle(v.hostageConvoy, v.hostage);
  v.wrecked = true;
  // Drift a little off line while rolling to a stop.
  v.twist = v.steer;
  v.twistTarget = v.steer + rand(-0.15, 0.15);
  v.steer = 0;
  // Everyone behind the wreck halts before working out a way around.
  convoys[v.convoy].hold = HOLD_SECONDS;
  joltVehicle(v, byBlast ? 1 : 0.7, byBlast ? 1 : 0.7);
};

const updateWreck = (v: Vehicle, dt: number) => {
  v.wreckTime += dt;
  v.speed = Math.max(0, v.speed - 60 * dt);
  v.along += v.dir * v.speed * dt;
  v.twist += (v.twistTarget - v.twist) * Math.min(1, dt * 3);
  place(v);
};

const isMoving = (c: Convoy) => c.vehicles.some((v) => !v.wrecked);
const headOf = (c: Convoy) => (c.vehicles.find((v) => !v.wrecked) ?? c.vehicles[0]).along;
const rearOf = (c: Convoy) => c.tail - c.escortLength;

// How far the convoy may advance before it must wait for another convoy.
const roomAhead = (c: Convoy) => {
  const head = headOf(c);
  let room = Infinity;
  for (const o of convoys) {
    if (o === c || o.road !== c.road || !isMoving(o)) continue;
    if (c.road.delta(head, headOf(o)) <= 0) continue;
    room = Math.min(room, c.road.delta(head, rearOf(o)) - 100);
  }
  return room;
};

// Sideways offset that curves smoothly around any wreck near this point.
const bypassOffset = (c: Convoy, along: number, wrecks: Vehicle[]) => {
  let amount = 0;
  for (const w of wrecks) {
    const d = Math.abs(c.road.delta(along, w.along));
    const t = Math.min(1, Math.max(0, 1 - (d - BYPASS_FLAT) / BYPASS_RAMP));
    amount = Math.max(amount, t * t * (3 - 2 * t));
  }
  return amount * BYPASS_OFFSET * c.bypassSide;
};

// The hostage convoy follows the mission clock exactly, so the countdown is honest.
const updateHostageConvoy = (c: Convoy, dt: number, wrecks: Vehicle[]) => {
  const head = HOSTAGE_START + (HOSTAGE_ROAD.length - HOSTAGE_START) * hostageProgress();
  const moving = missionLive() && mission.journey > 0;
  let last: Vehicle | undefined;
  for (const v of c.vehicles) {
    updateJolt(v, dt);
    if (v.wrecked) {
      updateWreck(v, dt);
      continue;
    }
    v.along = head - v.slot;
    v.speed = moving ? c.cruise : 0;
    const lane = bypassOffset(c, v.along, wrecks);
    v.lane += Math.max(-30 * dt, Math.min(30 * dt, lane - v.lane));
    place(v);
    last = v;
  }
  if (last) c.tail = last.along - TAIL_GAP;
  c.tailSpeed = moving ? c.cruise : 0;
};

export const updateConvoys = (dt: number) => {
  if (!inCombat()) return;
  for (const v of activeParked) {
    updateJolt(v, dt);
    if (v.wrecked) v.wreckTime += dt;
  }
  for (const c of convoys) {
    const wrecks = vehicles.filter((w) => w.wrecked && w.road === c.road);
    if (c.road === HOSTAGE_ROAD) {
      updateHostageConvoy(c, dt, wrecks);
      continue;
    }
    const room = isMoving(c) ? roomAhead(c) : Infinity;
    c.hold = Math.max(0, c.hold - dt);
    let previous: Vehicle | undefined;
    let last: Vehicle | undefined;

    for (const v of c.vehicles) {
      updateJolt(v, dt);
      if (v.wrecked) {
        updateWreck(v, dt);
        continue;
      }
      let target = v.cruise;
      let rate = 2;
      const nearestWreck = Math.min(
        Infinity,
        ...wrecks.map((w) => c.road.delta(v.along, w.along)).filter((gap) => gap > 0)
      );
      const ownWreckAhead = c.vehicles.some((w) => w.wrecked && w.along > v.along);
      if (c.hold > 0 && ownWreckAhead) {
        target = 0;
        rate = 5;
      } else if (nearestWreck < BYPASS_FLAT + BYPASS_RAMP + 20) {
        target = 0.6 * v.cruise;
      }

      // Pull out sideways first if the wreck is too close to curve around.
      const lane = bypassOffset(c, v.along, wrecks);
      if (Math.abs(lane - v.lane) > 12 && nearestWreck < BYPASS_FLAT + BYPASS_RAMP) target = Math.min(target, 8);

      if (previous) {
        const gap = previous.along - v.along;
        if (gap < GAP) {
          target = Math.min(target, Math.max(0, previous.speed * Math.min(1, (gap - 80) / (GAP - 80))));
          if (gap < 80) rate = 5;
        }
      } else if (room < 150) {
        target = Math.min(target, Math.max(0, room) * 0.8);
        rate = 4;
      }
      v.speed += (target - v.speed) * Math.min(1, dt * rate);
      const step = v.speed * dt;
      const shift = Math.max(-30 * dt, Math.min(30 * dt, lane - v.lane));
      if (!(c.hold > 0 && ownWreckAhead)) v.lane += shift;
      const steer = step > 0.01 ? Math.atan2(shift, Math.max(step, 0.3)) : v.steer * 0.95;
      v.steer += (Math.max(-0.6, Math.min(0.6, steer)) - v.steer) * Math.min(1, dt * 6);
      v.along += step;
      place(v);
      previous = v;
      last = v;
    }

    // The escort keeps pace behind the last surviving vehicle.
    if (last) {
      const behind = last.along - TAIL_GAP - c.tail;
      const target = behind > 5 ? last.speed + Math.min(15, behind * 0.5) : last.speed;
      c.tailSpeed += (target - c.tailSpeed) * Math.min(1, dt * 2);
      c.tail += Math.min(c.tailSpeed * dt, Math.max(0, behind + last.speed * dt));
    } else {
      c.tailSpeed = 0;
    }
  }
};
