import * as THREE from "three";
import { BuildingPlot, desertHeightAt, hashChunk } from "./desertWorld";
import { combatState } from "./combatState";
import { inCombat } from "./gamePhase";
import { recordLauncher } from "./mission";

export const FLARE_KEY = "C";
export const FLARE_COOLDOWN = 4;
export const LOCK_SECONDS = 4.5;

export const LAUNCHER_HITS = 8;

// Shares the fields weapons use for soldiers, so launchers can be targeted alike.
export interface Launcher {
  id: string;
  launcher: true;
  height: number;
  radius: number;
  heading: number;
  speed: number;
  run: number;
  rest: number;
  destroyed: boolean;
  wreckTime: number;
  smokeTimer: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  pitch: number;
  // Seconds until this launcher may engage again.
  cooldown: number;
}

export type ThreatPhase = "idle" | "lock" | "inbound" | "evaded" | "decoyed" | "broken" | "hit";

// Shared with the HUD and the radio.
export const threat = {
  phase: "idle" as ThreatPhase,
  // Who is locking on: a ground launcher or an enemy fighter.
  source: "sam" as "sam" | "bandit",
  progress: 0,
  distance: 0,
  // Seconds until the incoming missile arrives.
  eta: 0,
  // Direction of the threat relative to the nose, clockwise in radians.
  bearing: 0,
  marker: { x: 0, y: 0 },
  // performance.now() timestamps of the latest events.
  lockAt: -Infinity,
  launchAt: -Infinity,
  flareFill: 1,
  // Set by the radio while the opening briefing is still pending or playing.
  holdFire: false,
};

const launchers = new Map<string, Launcher>();
let active: Launcher[] = [];

const NO_LAUNCHERS: Launcher[] = [];
export const getLaunchers = () => (inCombat() ? active : NO_LAUNCHERS);

export const destroyLauncher = (l: Launcher) => {
  if (l.destroyed) return;
  l.destroyed = true;
  combatState.destroyed.add(l.id);
  recordLauncher();
};

const LAUNCHER_CHANCE = 0.6;
export const REST_PITCH = 0.6;

// Finds the main flat roof of a building model, in model units.
export const findRoof = (geometry: THREE.BufferGeometry) => {
  const box = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(
    geometry.attributes.position as THREE.BufferAttribute
  );
  const size = box.getSize(new THREE.Vector3());
  const probe = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const cells: THREE.Vector3[] = [];
  const n = 10;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const x = box.min.x + ((i + 0.5) / n) * size.x;
      const z = box.min.z + ((j + 0.5) / n) * size.z;
      ray.set(new THREE.Vector3(x, box.max.y + 1, z), down);
      const hit = ray.intersectObject(probe)[0];
      if (hit && hit.point.y - box.min.y > size.y * 0.15) cells.push(hit.point.clone());
    }
  }
  probe.material.dispose();
  if (!cells.length) return new THREE.Vector3(0, box.max.y, 0);

  // The level shared by the most samples is the roof; masts and clutter are ignored.
  const tolerance = size.y * 0.03;
  const level = (c: THREE.Vector3) => cells.filter((o) => Math.abs(o.y - c.y) < tolerance);
  const roof = cells.map(level).reduce((a, b) => (b.length > a.length ? b : a));
  const center = roof.reduce((sum, c) => sum.add(c), new THREE.Vector3()).divideScalar(roof.length);
  // Prefer open roof away from anything standing on it.
  const clutter = cells.filter((c) => c.y > center.y + tolerance);
  const score = (c: THREE.Vector3) =>
    Math.min(size.x * 0.4, ...clutter.map((o) => Math.hypot(o.x - c.x, o.z - c.z))) - c.distanceTo(center) * 0.5;
  return roof.reduce((a, b) => (score(b) > score(a) ? b : a)).clone();
};

export const chunkHasLauncher = (cx: number, cz: number) =>
  (Math.imul(hashChunk(cx, cz) ^ 0x5bd1e995, 0x85ebca6b) >>> 8) / 0x1000000 <= LAUNCHER_CHANCE;

// Mounts one launcher on the first building of some settlements.
export const activateLaunchers = (
  buildings: BuildingPlot[],
  roof: THREE.Vector3,
  modelHeight: number,
  size = 1
) => {
  const seen = new Set<string>();
  const next: Launcher[] = [];
  for (const plot of buildings) {
    const [cx, cz] = plot.id.split(":").map(Number);
    const chunk = `${cx}:${cz}`;
    if (seen.has(chunk)) continue;
    seen.add(chunk);
    if (!chunkHasLauncher(cx, cz)) continue;

    const s = (plot.height * size) / modelHeight;
    const offset = roof.clone().multiplyScalar(s).applyAxisAngle(new THREE.Vector3(0, 1, 0), plot.rotation);
    const scale = (plot.height * size) / 52;
    let launcher = launchers.get(plot.id);
    if (launcher) {
      // Buildings change size between views, so refit the launcher to its roof.
      launcher.x = plot.x + offset.x;
      launcher.y = desertHeightAt(plot.x, plot.z) + offset.y;
      launcher.z = plot.z + offset.z;
      launcher.scale = scale;
      launcher.height = 16 * scale;
    } else {
      launcher = {
        id: `launcher:${plot.id}`,
        launcher: true,
        height: 16 * scale,
        radius: Math.max(14, 16 * scale),
        heading: 0,
        speed: 0,
        run: 0,
        rest: 1,
        destroyed: false,
        wreckTime: 0,
        smokeTimer: 0,
        x: plot.x + offset.x,
        y: desertHeightAt(plot.x, plot.z) + offset.y,
        z: plot.z + offset.z,
        scale,
        yaw: plot.rotation,
        pitch: REST_PITCH,
        cooldown: 0,
      };
      launchers.set(plot.id, launcher);
    }
    next.push(launcher);
  }
  active = next;
  return active;
};
