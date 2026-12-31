import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BASE_BOUNDS, RUNWAY } from "./airbaseLayout";
import { createRng } from "./desertWorld";
import { buildVehicleGeometry } from "./vehicleModels";
import { HANGAR_SPOTS, RADAR_SPOT, TOWER_SPOT } from "./collision";

export const TOWER = TOWER_SPOT;
export const RADAR = RADAR_SPOT;
export const HANGARS = HANGAR_SPOTS;
export const PARKED_JETS = [
  { x: 205, z: -460 },
  { x: 205, z: -290 },
  { x: 205, z: -110 },
];

const CONCRETE = 0xb9ae98;
const CONCRETE_DARK = 0x8f8674;
const SAND = 0xc9b48c;
const OLIVE = 0x5d6444;
const OLIVE_DARK = 0x434a32;
const STEEL = 0x6d7276;
const DARK = 0x2a2c2e;
const GLASS = 0x24363f;
const WHITE = 0xe6e3da;
const RED = 0xb8352a;

export class Kit {
  parts: THREE.BufferGeometry[] = [];
  add(geometry: THREE.BufferGeometry, hex: number, x = 0, y = 0, z = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute("uv");
    g.clearGroups();
    g.translate(x, y, z);
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const c = new THREE.Color(hex);
    for (let i = 0; i < count; i++) c.toArray(colors, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }
  // Box resting on `y`.
  box(w: number, h: number, l: number, hex: number, x: number, y: number, z: number, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, l);
    if (ry) g.rotateY(ry);
    return this.add(g, hex, x, y + h / 2, z);
  }
  cyl(r: number, h: number, hex: number, x: number, y: number, z: number, seg = 12, top = r) {
    return this.add(new THREE.CylinderGeometry(top, r, h, seg), hex, x, y + h / 2, z);
  }
  dome(r: number, hex: number, x: number, y: number, z: number) {
    return this.add(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hex, x, y, z);
  }
  rod(a: [number, number, number], b: [number, number, number], r: number, hex: number) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va);
    const g = new THREE.CylinderGeometry(r, r, d.length(), 5);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    const m = va.add(vb).multiplyScalar(0.5);
    return this.add(g, hex, m.x, m.y, m.z);
  }
  build() {
    const merged = mergeGeometries(this.parts) as THREE.BufferGeometry;
    this.parts.forEach((p) => p.dispose());
    return merged;
  }
}

// Hardened aircraft shelter opening toward the runway (-X).
const hangar = (k: Kit, x: number, z: number) => {
  const r = 26;
  const len = 60;
  const shell = new THREE.CylinderGeometry(r, r, len, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2);
  // Cylinder along X with the half on top.
  k.add(shell, CONCRETE_DARK, x, 0, z);
  const inner = new THREE.CylinderGeometry(r - 2, r - 2, len, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2);
  k.add(inner, 0x3a3833, x, 0, z);
  for (let i = -2; i <= 2; i++) {
    k.add(new THREE.CylinderGeometry(r + 0.8, r + 0.8, 2, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2), CONCRETE, x + i * 14, 0, z);
  }
  // Front frame and back wall.
  k.add(new THREE.RingGeometry(r - 2.5, r + 1, 16, 1, 0, Math.PI).rotateY(Math.PI / 2), CONCRETE, x - len / 2, 0, z);
  k.add(new THREE.CircleGeometry(r, 16, 0, Math.PI).rotateY(Math.PI / 2), 0x4a463e, x + len / 2 - 1, 0, z);
  // Blast walls flanking the entrance.
  k.box(14, 8, 3, CONCRETE, x - len / 2 - 6, 0, z - r - 2);
  k.box(14, 8, 3, CONCRETE, x - len / 2 - 6, 0, z + r + 2);
  k.box(2, 3, 10, OLIVE, x - len / 2 - 0.5, r - 1, z);
};

const tower = (k: Kit) => {
  const { x, z, height: h } = TOWER;
  // Operations block at the foot.
  k.box(40, 14, 56, SAND, x + 8, 0, z);
  k.box(42, 1.5, 58, CONCRETE_DARK, x + 8, 14, z);
  for (let i = -3; i <= 3; i++) k.box(0.6, 5, 5, GLASS, x - 12.1, 5, z + i * 7.5);
  k.box(0.8, 9, 6, DARK, x - 12.2, 0, z);
  k.box(8, 4, 8, STEEL, x + 18, 15.5, z - 16);
  k.box(6, 3, 6, STEEL, x + 18, 15.5, z + 14);
  // Shaft.
  k.cyl(8, h - 14, CONCRETE, x, 14, z, 8, 6.5);
  for (let y = 22; y < h - 6; y += 9) k.box(1, 5, 3, GLASS, x - 7.2 + (y - 14) * 0.03, y, z);
  k.cyl(8.3, 2, OLIVE, x, 30, z, 8);
  // Balcony and cab with outward-leaning glass.
  k.cyl(9, 5, CONCRETE_DARK, x, h - 5, z, 8, 15);
  k.cyl(16, 1.5, CONCRETE, x, h, z, 8);
  k.cyl(12.5, 3, CONCRETE_DARK, x, h + 1.5, z, 8);
  k.cyl(12.5, 9, GLASS, x, h + 4.5, z, 8, 14.5);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = Math.sin(a), c = Math.cos(a);
    k.rod([x + s * 12.6, h + 4.5, z + c * 12.6], [x + s * 14.6, h + 13.5, z + c * 14.6], 0.45, DARK);
    const b = a + Math.PI / 4;
    k.rod([x + s * 15.5, h + 1.5, z + c * 15.5], [x + s * 15.5, h + 5, z + c * 15.5], 0.25, STEEL);
    k.rod([x + s * 15.5, h + 5, z + c * 15.5], [x + Math.sin(b) * 15.5, h + 5, z + Math.cos(b) * 15.5], 0.25, STEEL);
  }
  k.cyl(16, 2.5, CONCRETE, x, h + 13.5, z, 8, 14);
  k.cyl(14, 2, OLIVE, x, h + 16, z, 8, 10);
  k.dome(4, WHITE, x + 4, h + 18, z + 3);
  k.cyl(0.4, 18, STEEL, x - 4, h + 18, z - 3, 5);
  k.cyl(0.3, 10, STEEL, x - 2, h + 18, z + 6, 5);
  k.box(0.4, 0.4, 6, STEEL, x - 4, h + 30, z - 3);
};

const building = (k: Kit, x: number, z: number, w: number, l: number, h: number, hex = SAND) => {
  k.box(w, h, l, hex, x, 0, z);
  k.box(w + 2, 1.5, l + 2, CONCRETE_DARK, x, h, z);
  const n = Math.floor(l / 10);
  for (let i = 0; i < n; i++) k.box(w + 0.6, 3.5, 5, GLASS, x, h * 0.45, z - l / 2 + (i + 0.5) * (l / n));
  k.box(w + 0.8, 7, 5, DARK, x, 0, z);
  k.box(6, 3, 6, STEEL, x, h + 1.5, z - l / 4);
};

const watchtower = (k: Kit, x: number, z: number) => {
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.rod([x + a * 5, 0, z + b * 5], [x + a * 4, 22, z + b * 4], 0.6, STEEL);
  k.rod([x - 5, 2, z - 5], [x + 4, 20, z - 4], 0.3, STEEL);
  k.rod([x + 5, 2, z + 5], [x - 4, 20, z + 4], 0.3, STEEL);
  k.box(12, 1, 12, CONCRETE_DARK, x, 22, z);
  k.box(11, 4, 11, OLIVE, x, 23, z);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box(0.8, 5, 0.8, STEEL, x + a * 5, 27, z + b * 5);
  k.add(new THREE.ConeGeometry(10, 5, 4).rotateY(Math.PI / 4), OLIVE_DARK, x, 34.5, z);
};

export const buildAirbaseGeometry = () => {
  const k = new Kit();
  const half = RUNWAY.length / 2;
  const hw = RUNWAY.width / 2;

  // Slab edges so the paving has thickness.
  k.box(RUNWAY.width + 16, 2, RUNWAY.length + 40, 0x8a8274, 0, -1.75, 0);

  HANGARS.forEach((z) => hangar(k, 265, z));
  tower(k);

  // Jet blast deflector behind the threshold.
  k.add(new THREE.BoxGeometry(50, 10, 1).rotateX(-0.6), STEEL, 0, 4, -half - 30);
  for (let x = -20; x <= 20; x += 10) k.rod([x, 0, -half - 38], [x, 7, -half - 32], 0.4, DARK);

  // Approach light gantries.
  for (let i = 1; i <= 4; i++) {
    const z = -half - 70 - i * 30;
    k.box(i === 3 ? 40 : 14, 0.6, 0.6, STEEL, 0, 3, z);
    k.box(0.6, 3, 0.6, STEEL, 0, 0, z);
  }

  // Barracks and command post.
  building(k, 250, 400, 30, 80, 12);
  building(k, 300, 420, 30, 80, 12, CONCRETE);
  building(k, 250, 500, 40, 50, 20, CONCRETE);
  building(k, 290, -80, 36, 60, 14, OLIVE);
  // Flag pole.
  k.cyl(0.4, 36, WHITE, 215, 0, 470, 6);
  k.box(0.3, 6, 10, 0x2f4f7a, 215, 29.5, 475);

  // Fuel farm inside a berm.
  for (const [dx, dz] of [[0, 0], [0, 40], [40, 0], [40, 40]]) {
    k.cyl(15, 18, WHITE, 255 + dx, 0, -590 + dz, 18);
    k.cyl(15, 3, 0xcfcac0, 255 + dx, 18, -590 + dz, 18, 4);
    k.cyl(15.3, 2, RED, 255 + dx, 12, -590 + dz, 18);
  }
  k.box(84, 3, 2, SAND, 275, 0, -612);
  k.box(84, 3, 2, SAND, 275, 0, -528);
  k.box(2, 3, 84, SAND, 233, 0, -570);
  k.box(2, 3, 84, SAND, 317, 0, -570);

  // Radar mast.
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    k.rod([RADAR.x + a * 7, 0, RADAR.z + b * 7], [RADAR.x + a * 3, RADAR.height, RADAR.z + b * 3], 0.7, STEEL);
  }
  for (let y = 8; y < RADAR.height; y += 9) {
    const s = 14 - (y / RADAR.height) * 8;
    k.box(s, 0.6, s, STEEL, RADAR.x, y, RADAR.z);
  }
  k.box(10, 1.5, 10, DARK, RADAR.x, RADAR.height, RADAR.z);
  k.cyl(14, 8, CONCRETE, 250, 0, 270, 16);
  k.dome(16, WHITE, 250, 8, 270);

  // Windsock.
  k.cyl(0.4, 16, WHITE, -60, 0, -300, 6);
  for (let i = 0; i < 5; i++) {
    k.add(new THREE.CylinderGeometry(1.6 - i * 0.2, 1.8 - i * 0.2, 2, 8).rotateZ(-Math.PI / 2), i % 2 ? WHITE : 0xe8641e, -59 + i * 2, 15, -300);
  }

  // Runway distance signs.
  for (let z = -half + 200; z < half; z += 200) {
    k.box(6, 4, 0.8, DARK, -hw - 18, 1.5, z);
    k.box(1, 2.6, 1, WHITE, -hw - 18, 2.2, z);
  }

  // Floodlight masts along the apron.
  for (const z of [-350, -170, 40, 170]) {
    k.cyl(0.7, 40, STEEL, 232, 0, z + 15, 6);
    k.box(2, 3, 10, DARK, 232, 40, z + 15);
  }

  // Perimeter fence and watchtowers.
  const { minX, maxX, minZ, maxZ } = BASE_BOUNDS;
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(len / 30);
    for (let i = 0; i <= n; i++) k.box(0.6, 7, 0.6, STEEL, x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n);
    for (const y of [2.5, 5, 6.8]) {
      k.box(Math.max(0.2, Math.abs(x1 - x0)), 0.2, Math.max(0.2, Math.abs(z1 - z0)), 0x8a8d8f, (x0 + x1) / 2, y, (z0 + z1) / 2);
    }
  };
  fence(minX, minZ, minX, maxZ);
  fence(maxX, minZ, maxX, maxZ);
  fence(minX, minZ, maxX, minZ);
  fence(minX, maxZ, maxX, maxZ);
  [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ], [minX, 0], [maxX, 200]].forEach(([x, z]) => watchtower(k, x, z));

  // Crates and ground equipment on the apron.
  const rng = createRng(42);
  for (let i = 0; i < 26; i++) {
    const x = 225 + rng() * 8;
    const z = -440 + rng() * 600;
    const s = 3 + rng() * 3;
    k.box(s, s * 0.8, s * 1.3, rng() < 0.6 ? OLIVE : 0x8a6a44, x, 0.3, z, rng());
  }
  for (const p of PARKED_JETS) k.box(4, 3, 6, 0xd8a21e, p.x - 6, 0.3, p.z + 16);

  // Support vehicles.
  const place = (kind: "truck" | "jeep" | "apc", x: number, z: number, ry: number) => {
    const g = buildVehicleGeometry(kind, false);
    g.scale(0.25, 0.25, 0.25).rotateY(ry).translate(x, 0.3, z);
    k.parts.push(g);
  };
  place("truck", 170, -420, 0.4);
  place("truck", 215, -560, 1.6);
  place("jeep", 150, -330, 2.6);
  place("jeep", 160, -240, 0.2);
  place("jeep", 190, -60, -1.2);
  place("truck", 215, 440, 0);
  place("truck", 200, 445, 0);
  place("apc", 320, 560, 1.57);
  place("apc", 320, -480, 1.57);
  return k.build();
};

export const buildRadarGeometry = () => {
  const k = new Kit();
  k.cyl(1.5, 5, STEEL, 0, 0, 0, 8);
  k.add(new THREE.CylinderGeometry(14, 14, 7, 12, 1, true, -0.7, 1.4).rotateX(-0.2), WHITE, 0, 9, -10);
  k.box(18, 0.6, 0.6, STEEL, 0, 9, 2);
  k.rod([0, 5, 0], [0, 9, 10], 0.4, STEEL);
  k.box(1.5, 1.5, 1.5, DARK, 0, 8.3, 10);
  return k.build();
};

// Edge lights along the runway and taxiway.
export const buildLightsGeometry = () => {
  const k = new Kit();
  const half = RUNWAY.length / 2;
  const hw = RUNWAY.width / 2 + 3;
  for (let z = -half; z <= half; z += 50) {
    const c = z > half - 250 ? 0xffc040 : 0xfff4d8;
    k.box(1.4, 1.2, 1.4, c, -hw, 0.3, z);
    k.box(1.4, 1.2, 1.4, c, hw, 0.3, z);
  }
  for (let x = -28; x <= 28; x += 7) {
    k.box(1.6, 1, 1.4, 0x40ff70, x, 0.3, -half - 2);
    k.box(1.6, 1, 1.4, 0xff3020, x, 0.3, half + 2);
  }
  for (let z = -half + 40; z <= half - 40; z += 60) k.box(1.2, 1, 1.2, 0x4a8cff, 108, 0.3, z);
  for (let i = 1; i <= 4; i++) {
    const w = i === 3 ? 20 : 7;
    for (let x = -w; x <= w; x += 3.5) k.box(1.4, 1, 1.4, 0xffffff, x, 3.6, -half - 70 - i * 30);
  }
  return k.build();
};

const canvasTexture = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

const speckle = (ctx: CanvasRenderingContext2D, w: number, h: number, n: number, seed: number) => {
  const rng = createRng(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rng() < 0.5 ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.05)";
    const s = 1 + rng() * 4;
    ctx.fillRect(rng() * w, rng() * h, s, s);
  }
};

// Apron and taxiway paving covering the area beside the runway.
export const APRON = { minX: 32, maxX: 240, minZ: -580, maxZ: 580 };

export const apronTexture = () => {
  const S = 1.5;
  const W = (APRON.maxX - APRON.minX) * S;
  const H = (APRON.maxZ - APRON.minZ) * S;
  // Canvas x runs toward -X and canvas y toward -Z once laid flat facing up.
  const px = (x: number) => (APRON.maxX - x) * S;
  const py = (z: number) => (APRON.maxZ - z) * S;
  return canvasTexture(W, H, (ctx) => {
    const fill = (x0: number, z0: number, x1: number, z1: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(px(x1), py(z1), (x1 - x0) * S, (z1 - z0) * S);
    };
    const links = [-550, 0, 550];
    fill(80, -565, 106, 565, "#4a4a4a");
    links.forEach((z) => fill(32, z - 14, 106, z + 14, "#4a4a4a"));
    fill(106, -500, 240, 200, "#8d8a82");
    fill(120, 360, 232, 540, "#8d8a82");
    fill(106, 430, 120, 450, "#4a4a4a");
    fill(106, -570, 232, -550, "#4a4a4a");
    ctx.globalCompositeOperation = "source-atop";
    speckle(ctx, W, H, 20000, 5);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    for (let x = 0; x < W; x += 20 * S) ctx.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 20 * S) ctx.fillRect(0, y, W, 1);
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = "#e0b030";
    ctx.lineWidth = 1.6;
    const line = (pts: number[][]) => {
      ctx.beginPath();
      pts.forEach(([x, z], i) => (i ? ctx.lineTo(px(x), py(z)) : ctx.moveTo(px(x), py(z))));
      ctx.stroke();
    };
    line([[93, -550], [93, 550]]);
    links.forEach((z) => {
      line([[32, z], [93, z]]);
      line([[60, z - 14], [60, z + 14]]);
      line([[63, z - 14], [63, z + 14]]);
    });
    HANGARS.forEach((z) => {
      line([[93, z], [240, z]]);
      line([[190, z - 6], [190, z + 6]]);
    });
    line([[93, 440], [200, 440]]);
    ctx.strokeStyle = "rgba(200,50,40,0.8)";
    line([[140, -490], [140, 190]]);
  });
};
