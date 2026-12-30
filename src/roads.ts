import * as THREE from "three";

// Fixed road network: a closed loop for enemy convoys inside the combat zone,
// and a separate route the hostage convoy follows to the helicopter base.

export const ZONE = { x: 2800, z: 800, rx: 2500, rz: 2000, margin: 700 };
export const HELIBASE = { x: 13500, z: 6500, radius: 260 };

// Distance outside the combat zone boundary; 0 inside.
export const outsideZone = (x: number, z: number) => {
  const rx = ZONE.rx + ZONE.margin;
  const rz = ZONE.rz + ZONE.margin;
  const dx = x - ZONE.x;
  const dz = z - ZONE.z;
  const e = Math.hypot(dx / rx, dz / rz);
  return e <= 1 ? 0 : Math.hypot(dx, dz) * (1 - 1 / e);
};

const loopRadius = (a: number) => 1 + 0.1 * Math.sin(3 * a + 0.6) + 0.06 * Math.sin(5 * a + 2.1);
const loopAt = (a: number, offset = 0) => {
  const r = loopRadius(a);
  return { x: ZONE.x + Math.cos(a) * (ZONE.rx * r + offset), z: ZONE.z + Math.sin(a) * (ZONE.rz * r + offset) };
};

export interface RoadPoint {
  x: number;
  z: number;
}

// A road sampled at even spacing.
export class Road {
  readonly points: RoadPoint[];
  readonly length: number;
  private step: number;

  constructor(readonly id: string, controls: RoadPoint[], readonly closed: boolean) {
    const curve = new THREE.CatmullRomCurve3(
      controls.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      closed,
      "centripetal"
    );
    curve.arcLengthDivisions = 4000;
    this.length = curve.getLength();
    const n = Math.ceil(this.length / 20);
    this.step = this.length / n;
    this.points = curve.getSpacedPoints(n).map((p) => ({ x: p.x, z: p.z }));
  }

  wrap(along: number) {
    return this.closed ? ((along % this.length) + this.length) % this.length : along;
  }

  // Signed shortest distance from a to b along the road.
  delta(a: number, b: number) {
    const d = b - a;
    if (!this.closed) return d;
    return ((((d + this.length / 2) % this.length) + this.length) % this.length) - this.length / 2;
  }

  pointAt(along: number): RoadPoint {
    const pts = this.points;
    const last = pts.length - 1;
    if (!this.closed && (along < 0 || along > this.length)) {
      // Extend straight past either end.
      const [a, b] = along < 0 ? [pts[0], pts[1]] : [pts[last], pts[last - 1]];
      const over = along < 0 ? -along : along - this.length;
      return { x: a.x + ((a.x - b.x) / this.step) * over, z: a.z + ((a.z - b.z) / this.step) * over };
    }
    const f = this.wrap(along) / this.step;
    const i = Math.min(last - 1, Math.floor(f));
    const t = f - i;
    return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * t, z: pts[i].z + (pts[i + 1].z - pts[i].z) * t };
  }
}

export const LOOP_ROAD = new Road(
  "loop",
  Array.from({ length: 48 }, (_, i) => loopAt((i / 48) * Math.PI * 2)),
  true
);

// Runs beside the loop for a while, then winds inland to the helibase gate.
const hostageControls = () => {
  const pts: RoadPoint[] = [];
  for (let a = -1.5; a <= 0.35; a += 0.25) pts.push(loopAt(a, 520));
  const from = pts[pts.length - 1];
  const to = { x: HELIBASE.x - 150, z: HELIBASE.z - 40 };
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  const n = 10;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const sway = Math.sin(t * Math.PI * 4) * 700 * Math.sin(t * Math.PI);
    pts.push({ x: from.x + dx * t - (dz / len) * sway, z: from.z + dz * t + (dx / len) * sway });
  }
  return pts;
};
export const HOSTAGE_ROAD = new Road("hostage", hostageControls(), false);
export const ROADS = [LOOP_ROAD, HOSTAGE_ROAD];

export const roadPoint = (road: Road, along: number) => road.pointAt(along);

// Distance field shared by gameplay queries and the ground shaders.
const CELL = 16;
const MAX_DIST = 255;
const all = ROADS.flatMap((r) => r.points);
const minX = Math.floor(Math.min(...all.map((p) => p.x)) - MAX_DIST - CELL);
const minZ = Math.floor(Math.min(...all.map((p) => p.z)) - MAX_DIST - CELL);
const W = Math.ceil((Math.max(...all.map((p) => p.x)) + MAX_DIST + CELL - minX) / CELL);
const H = Math.ceil((Math.max(...all.map((p) => p.z)) + MAX_DIST + CELL - minZ) / CELL);

let field: Float32Array | null = null;
const getField = () => {
  if (field) return field;
  const f = new Float32Array(W * H).fill(MAX_DIST);
  const reach = Math.ceil(MAX_DIST / CELL);
  for (const road of ROADS) {
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const len2 = ex * ex + ez * ez || 1;
      const cx = Math.floor((a.x - minX) / CELL);
      const cz = Math.floor((a.z - minZ) / CELL);
      for (let j = Math.max(0, cz - reach); j <= Math.min(H - 1, cz + reach); j++) {
        const pz = minZ + (j + 0.5) * CELL - a.z;
        for (let k = Math.max(0, cx - reach); k <= Math.min(W - 1, cx + reach); k++) {
          const px = minX + (k + 0.5) * CELL - a.x;
          const t = Math.max(0, Math.min(1, (px * ex + pz * ez) / len2));
          const qx = px - ex * t;
          const qz = pz - ez * t;
          const d2 = qx * qx + qz * qz;
          const idx = j * W + k;
          if (d2 < f[idx] * f[idx]) f[idx] = Math.sqrt(d2);
        }
      }
    }
  }
  field = f;
  return f;
};

// Distance to the nearest road, capped at 255.
export const roadDistance = (x: number, z: number) => {
  const fx = (x - minX) / CELL - 0.5;
  const fz = (z - minZ) / CELL - 0.5;
  if (fx < 0 || fz < 0 || fx >= W - 1 || fz >= H - 1) return MAX_DIST;
  const f = getField();
  const i = Math.floor(fx);
  const j = Math.floor(fz);
  const u = fx - i;
  const v = fz - j;
  const o = j * W + i;
  return (f[o] * (1 - u) + f[o + 1] * u) * (1 - v) + (f[o + W] * (1 - u) + f[o + W + 1] * u) * v;
};

export const nearRoad = (x: number, z: number, margin: number) => roadDistance(x, z) < Math.min(margin, MAX_DIST);

let bytes: Uint8Array | null = null;
export const roadFieldData = () => {
  if (!bytes) bytes = Uint8Array.from(getField(), (d) => Math.round(d));
  return { data: bytes, width: W, height: H };
};

let texture: THREE.DataTexture | null = null;
export const roadTexture = () => {
  if (!texture) {
    const { data, width, height } = roadFieldData();
    texture = new THREE.DataTexture(data, width, height, THREE.RedFormat, THREE.UnsignedByteType);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
  }
  return texture;
};

export const ROAD_GLSL = `
  uniform sampler2D roadMap;
  float roadDist(vec2 p) {
    vec2 uv = (p - vec2(${minX.toFixed(1)}, ${minZ.toFixed(1)})) / vec2(${(W * CELL).toFixed(1)}, ${(H * CELL).toFixed(1)});
    if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return ${MAX_DIST.toFixed(1)};
    return texture2D(roadMap, uv).r * ${MAX_DIST.toFixed(1)};
  }
`;
