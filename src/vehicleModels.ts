import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { VehicleKind } from "./convoys";

// Surface types: [daylight color, heat seen by the thermal camera].
type Surface = "body" | "bodyDark" | "bodyLight" | "canvas" | "canvasDark" | "metal" | "tire" | "rim" | "glass" | "engine" | "exhaust" | "lamp" | "tail" | "wood" | "crate" | "jerry" | "shadow";

const PAINT: Record<VehicleKind, number> = { truck: 0x5f6a42, apc: 0x8c7d58, jeep: 0xa8925f };

const SURFACES: Record<Exclude<Surface, "body" | "bodyDark" | "bodyLight">, [number, number]> = {
  canvas: [0x8d7f5a, 0.32],
  canvasDark: [0x6f6446, 0.27],
  metal: [0x2c2d2a, 0.38],
  tire: [0x1b1b1b, 0.55],
  rim: [0x6b6650, 0.6],
  glass: [0x1d2a30, 0.22],
  engine: [0x3a3b34, 1.3],
  exhaust: [0x4a3f38, 1.4],
  lamp: [0xf2ecd0, 0.7],
  tail: [0xb3261c, 0.6],
  wood: [0x7a5a38, 0.3],
  crate: [0x4f5a36, 0.36],
  jerry: [0x6d3b2a, 0.4],
  shadow: [0x15150f, 0.2],
};
const BODY_HEAT: Record<string, [number, number]> = { body: [1, 0.48], bodyDark: [0.75, 0.42], bodyLight: [1.18, 0.55] };

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

class Builder {
  parts: THREE.BufferGeometry[] = [];
  constructor(private kind: VehicleKind, private thermal: boolean) {}

  add(geometry: THREE.BufferGeometry, s: Surface, x = 0, y = 0, z = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute("uv");
    g.clearGroups();
    g.translate(x, y, z);
    const body = BODY_HEAT[s];
    const color = body ? new THREE.Color(PAINT[this.kind]).multiplyScalar(body[0]) : new THREE.Color(SURFACES[s as keyof typeof SURFACES][0]);
    const heat = body ? body[1] : SURFACES[s as keyof typeof SURFACES][1];
    const n = g.attributes.normal;
    const p = g.attributes.position;
    const colors = new Float32Array(n.count * 3);
    const c = new THREE.Color();
    const dust = new THREE.Color(0x9c8462);
    for (let i = 0; i < n.count; i++) {
      if (this.thermal) {
        // Baked shading so the shape reads from above.
        colors.fill(heat * (0.55 + 0.45 * Math.max(0, n.getY(i)) + 0.12 * n.getX(i)), i * 3, i * 3 + 3);
      } else {
        const h = p.getY(i);
        c.copy(color);
        // Dust settles on the lower body; undersides stay darker.
        if (s !== "glass" && s !== "lamp" && s !== "tail") c.lerp(dust, Math.max(0, 1 - h / 12) * 0.3);
        c.multiplyScalar(0.78 + 0.22 * Math.min(1, h / 20));
        c.toArray(colors, i * 3);
      }
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, l: number, s: Surface, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, l);
    if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    return this.add(g, s, x, y, z);
  }
  // Mirrored pair on both sides.
  pair(w: number, h: number, l: number, s: Surface, x: number, y: number, z: number, rx = 0, rz = 0) {
    this.box(w, h, l, s, x, y, z, rx, 0, rz);
    return this.box(w, h, l, s, -x, y, z, rx, 0, -rz);
  }
  cyl(r: number, len: number, s: Surface, x: number, y: number, z: number, axis: "x" | "y" | "z" = "y", seg = 10, r2 = r) {
    const g = new THREE.CylinderGeometry(r, r2, len, seg);
    if (axis === "x") g.rotateZ(Math.PI / 2);
    if (axis === "z") g.rotateX(Math.PI / 2);
    return this.add(g, s, x, y, z);
  }
  // A rod between two points.
  rod(a: THREE.Vector3, b: THREE.Vector3, r: number, s: Surface, seg = 5) {
    const d = b.clone().sub(a);
    const g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()));
    const m = a.clone().add(b).multiplyScalar(0.5);
    return this.add(g, s, m.x, m.y, m.z);
  }
  // Extrudes a side profile of [z, y] points across the width.
  profile(points: [number, number][], width: number, s: Surface, x = 0, bevel = 0) {
    const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: width - bevel * 2,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
    });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(-Math.PI / 2);
    return this.add(g, s, x, 0, 0);
  }
  // Extrudes a front cross-section of [x, y] points along the length.
  section(points: [number, number][], z0: number, z1: number, s: Surface) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false });
    return this.add(g, s, 0, 0, z0);
  }
  wheel(x: number, y: number, z: number, r: number, w = 4) {
    const side = Math.sign(x) || 1;
    this.cyl(r, w, "tire", x, y, z, "x", 14);
    this.cyl(r * 0.58, w + 0.4, "rim", x, y, z, "x", 10);
    this.cyl(r * 0.25, w + 1, "metal", x + side * 0.1, y, z, "x", 6);
    // Tread blocks.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.box(w + 0.2, 0.8, r * 0.28, "tire", x, y + Math.cos(a) * r, z + Math.sin(a) * r, a);
    }
    return this;
  }
  axle(half: number, z: number, r: number, w = 4) {
    this.cyl(0.9, half * 2, "metal", 0, r, z, "x", 6);
    this.wheel(half, r, z, r, w);
    return this.wheel(-half, r, z, r, w);
  }
  antenna(x: number, y: number, z: number, len: number) {
    this.cyl(0.8, 1.5, "metal", x, y, z, "y", 6);
    return this.rod(V(x, y, z), V(x, y + len, z - len * 0.12), 0.22, "metal", 4);
  }
  build() {
    const merged = mergeGeometries(this.parts) as THREE.BufferGeometry;
    this.parts.forEach((p) => p.dispose());
    return merged;
  }
}

// Six-wheeled cargo truck with a canvas-covered bed.
const truck = (b: Builder) => {
  // Chassis rails and axles.
  b.pair(2, 3, 58, "metal", 5, 8, 0);
  b.axle(10, 21, 5.5).axle(10, -11, 5.5).axle(10, -23, 5.5);
  b.pair(4.5, 4, 0.6, "tire", 10, 6, -29.5);

  // Flatbed with drop sides.
  b.box(23, 2, 40, "bodyDark", 0, 11, -10);
  b.pair(0.8, 4.5, 40, "body", 11.3, 14, -10);
  b.box(23, 4.5, 0.8, "body", 0, 14, -29.8);
  b.box(23, 4.5, 0.8, "body", 0, 14, 9.8);
  for (let z = -28; z <= 9; z += 7.2) b.pair(0.6, 5, 1, "bodyDark", 11.8, 14, z);

  // Arched canvas cover with hoops.
  const arch = (w: number, base: number, top: number): [number, number][] => [
    [-w, base], [w, base], [w, top - 4], [w - 1.2, top - 1.2], [w - 4, top], [-w + 4, top], [-w + 1.2, top - 1.2], [-w, top - 4],
  ];
  b.section(arch(11, 15, 28), -29.5, 9.5, "canvas");
  for (let z = -29; z <= 9.5; z += 7.6) b.section(arch(11.35, 15.5, 28.35), z - 0.5, z + 0.5, "canvasDark");
  // Open rear flap showing cargo.
  b.box(14, 8, 0.4, "shadow", 0, 20.5, -29.6);
  b.cyl(1.3, 15, "canvasDark", 0, 25, -30.2, "x", 8);
  b.box(6, 4, 0.6, "wood", -3, 18.3, -29.8);
  b.box(5, 3, 0.6, "crate", 3.5, 17.8, -29.8);

  // Cab.
  b.profile([[11, 9], [22, 9], [22, 18], [20.5, 24.5], [11.5, 24.5], [11, 23]], 20, "body", 0, 0.5);
  b.box(21, 1, 10, "bodyLight", 0, 25.2, 16);
  b.cyl(3, 1, "bodyDark", 3, 26, 15.5, "y", 10);
  b.pair(7.8, 5, 0.5, "glass", 4.4, 21.2, 21.9, -0.23);
  b.pair(0.5, 5, 6.5, "glass", 10.1, 21, 16.8);
  b.pair(0.4, 8, 0.4, "bodyDark", 10.1, 14, 13);
  b.pair(0.6, 0.6, 2, "metal", 10.3, 17.5, 14.5);
  b.pair(2.5, 0.8, 7, "metal", 10.5, 9, 16.5);
  // Mirrors.
  for (const s of [-1, 1]) {
    b.rod(V(s * 10, 21, 20), V(s * 13, 21, 20.5), 0.3, "metal", 4);
    b.box(0.6, 3.5, 1.8, "metal", s * 13, 21, 20.5);
  }

  // Hood, grille and fenders.
  b.profile([[22, 10], [30, 10], [30, 16], [28.5, 17.5], [22, 18.5]], 13, "body", 0, 0.5);
  b.box(9, 0.6, 6, "engine", 0, 18.5, 25.5, 0.12);
  for (let z = 23.5; z < 29; z += 1.6) b.pair(0.4, 3, 0.7, "engine", 6.6, 14.5, z);
  b.box(10, 5.5, 0.6, "engine", 0, 13.5, 30.5);
  for (let y = 11.5; y < 16; y += 1.4) b.box(10, 0.4, 0.4, "bodyDark", 0, y, 30.9);
  for (const s of [-1, 1]) {
    b.profile([[14.5, 9], [16, 12.5], [26, 12.5], [28.5, 9.5], [28.5, 11.5], [26.5, 13.8], [15.5, 13.8], [14.5, 12]], 6, "bodyDark", s * 9.5);
    b.cyl(1.5, 1.2, "lamp", s * 9.5, 15, 27, "z", 8);
    b.box(2.5, 1.4, 0.5, "tail", s * 9, 11, -30.3);
  }
  b.box(23, 2.6, 2.2, "metal", 0, 9, 31.5);
  b.pair(1, 1.5, 1.5, "metal", 5, 9, 33);

  // Fuel tank, spare wheel, exhaust stack, antenna.
  b.cyl(2.8, 9, "bodyDark", 9, 8, 2, "z", 10);
  b.box(4, 4.5, 8, "crate", -9, 8, 2);
  b.cyl(1, 16, "exhaust", -9, 20, 10.6, "y", 8);
  b.antenna(8.5, 25.5, 12.5, 12);
};

// Eight-wheeled armored carrier with a sloped hull and turret.
const apc = (b: Builder) => {
  [-18, -7, 6, 17].forEach((z) => b.axle(10.5, z, 5.2, 4.5));
  // Lower hull.
  b.profile([[-26, 7], [-24, 5], [20, 5], [28, 11], [28, 13], [-27, 13]], 16, "bodyDark");
  // Sloped upper hull.
  b.section([[-13, 11.5], [13, 11.5], [13, 13], [9.5, 20], [-9.5, 20], [-13, 13]], -26, 16, "body");
  b.profile([[16, 11.5], [29, 11.5], [29, 12.5], [16, 20]], 19, "body");
  for (const s of [-1, 1]) {
    b.profile([[16, 11.5], [27, 11.5], [27, 12.5], [16, 15]], 3.5, "bodyDark", s * 11.2);
  }
  // Trim vane and driver vision blocks.
  b.box(16, 0.8, 6, "bodyLight", 0, 16.2, 24, 0.52);
  for (const x of [-6, -3.5, -1]) b.box(2, 1.2, 1.2, "glass", x, 20.5, 15.5);
  b.cyl(3, 1, "bodyLight", -4.5, 20.4, 12, "y", 10);

  // Side armor plates, stowage and handrails.
  for (let z = -22; z <= 12; z += 6.8) b.pair(0.8, 4.5, 6, "bodyLight", 11.6, 16.5, z, 0, 0.46);
  b.pair(2.5, 3, 10, "crate", 12.8, 14.5, -12);
  b.pair(2.5, 3, 6, "canvasDark", 12.8, 14.5, 4);
  for (const s of [-1, 1]) b.rod(V(s * 9, 21, -24), V(s * 9, 21, -8), 0.3, "metal", 4);

  // Engine deck at the rear.
  b.box(13, 0.8, 11, "engine", 0, 20.3, -19);
  for (let z = -23.5; z <= -14.5; z += 1.8) b.box(13, 0.5, 0.6, "bodyDark", 0, 20.9, z);
  b.pair(1.8, 1.8, 8, "exhaust", 10.5, 19, -20);

  // Rear ramp and lights.
  b.box(10, 10, 0.8, "bodyDark", 0, 13, -26.8);
  b.pair(2, 1.5, 0.6, "tail", 8, 14, -26.3);
  b.pair(2.5, 1.6, 1, "lamp", 8, 15, 24.5);
  b.pair(1.2, 1.5, 2, "metal", 5, 10, 28);

  // Turret.
  b.cyl(7.5, 1.5, "bodyDark", 0, 20.7, 1, "y", 12);
  b.section([[-7, 21], [7, 21], [7, 23], [5.5, 26.5], [-5.5, 26.5], [-7, 23]], -5, 5, "body");
  b.profile([[5, 21.5], [10, 22.5], [10, 24.5], [5, 26.5]], 11, "body");
  b.box(5, 3.5, 2.5, "bodyDark", 0, 24, 10.5);
  b.cyl(0.9, 22, "metal", 0, 24, 22, "z", 8, 1.2);
  b.cyl(1.5, 5, "bodyDark", 0, 24, 15, "z", 8);
  b.cyl(1.4, 2.5, "metal", 0, 24, 33, "z", 8);
  b.cyl(0.5, 6, "metal", 3.5, 24, 12, "z", 6);
  b.cyl(2.6, 1.2, "bodyLight", 2.8, 27, -1, "y", 10);
  b.box(2.5, 2.5, 3, "bodyDark", -3.5, 27.7, 3);
  b.box(2, 1.4, 0.4, "glass", -3.5, 27.9, 4.6);
  // Smoke dischargers and bustle rack.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) b.rod(V(s * 6.5, 23.5, 2 + i * 1.3), V(s * 8.5, 25.5, 4 + i * 1.3), 0.6, "metal", 6);
  }
  b.box(11, 3, 3.5, "canvas", 0, 24, -7);
  b.antenna(-5, 26.5, -4, 13);
  b.antenna(8, 20, -24, 10);
};

// Light tactical vehicle with a roof gun.
const jeep = (b: Builder) => {
  b.axle(9.5, 12.5, 5, 4.5).axle(9.5, -12.5, 5, 4.5);
  b.box(14, 3, 36, "metal", 0, 6.5, 0);
  // Body with wheel arches cut out.
  b.profile(
    [[-20, 7], [-18.5, 7], [-17, 11], [-8, 11], [-6.5, 7], [6.5, 7], [8, 11], [17, 11], [18.5, 8], [20, 8], [20, 12.5], [18, 14], [6, 15], [-20, 15]],
    21, "body", 0, 0.4
  );
  // Cabin.
  b.profile([[-19, 15], [6, 15], [3.5, 22], [-12, 22], [-19, 17.5]], 18, "body", 0, 0.4);
  b.pair(7.2, 5, 0.5, "glass", 4, 18.6, 5.2, -0.34);
  b.pair(0.5, 4.2, 5, "glass", 9.1, 18.5, -0.5);
  b.pair(0.5, 4.2, 5.5, "glass", 9.1, 18.5, -7.5);
  b.pair(0.4, 7, 0.4, "bodyDark", 10.6, 11, -3.8);
  b.pair(0.5, 0.6, 1.6, "metal", 10.7, 14, -2);
  b.pair(0.5, 0.6, 1.6, "metal", 10.7, 14, -9.5);
  b.pair(1.5, 0.8, 12, "metal", 11, 7.5, 0);
  b.pair(0.6, 2.6, 1.6, "metal", 12, 17.5, 4.5);
  b.pair(2.5, 0.4, 0.4, "metal", 10.8, 17, 4.5);

  // Hood louvers, grille, brush guard.
  b.box(11, 0.5, 7, "engine", 0, 15.1, 12, 0.08);
  for (let x = -4.5; x <= 4.5; x += 1.8) b.box(0.6, 0.5, 7, "bodyDark", x, 15.4, 12, 0.08);
  b.box(10, 3.5, 0.5, "engine", 0, 10.8, 20.5);
  b.pair(2.6, 2.2, 0.6, "lamp", 7.5, 11, 20.5);
  b.box(22, 2.2, 2.5, "metal", 0, 8, 21.3);
  b.cyl(1.3, 6, "metal", 0, 9.5, 22.3, "x", 8);
  for (const s of [-1, 1]) b.rod(V(s * 5.5, 8, 22.5), V(s * 5.5, 14, 21.5), 0.45, "metal");
  b.rod(V(-5.5, 14, 21.5), V(5.5, 14, 21.5), 0.45, "metal");
  b.rod(V(10, 14, 7), V(10, 23, 5), 0.8, "metal", 6);

  // Roof ring, shield and machine gun.
  b.add(new THREE.TorusGeometry(4.5, 0.8, 5, 14).rotateX(Math.PI / 2), "metal", 0, 22.8, -4);
  b.box(8, 4, 0.7, "bodyLight", 0, 25, 0.5, -0.15);
  b.box(5, 3.5, 0.7, "bodyLight", 5.5, 24.8, -1.2, 0, 0.9);
  b.box(5, 3.5, 0.7, "bodyLight", -5.5, 24.8, -1.2, 0, -0.9);
  b.box(1.8, 2, 6, "metal", 0, 27.5, -1);
  b.cyl(0.45, 10, "metal", 0, 27.7, 7, "z", 6);
  b.box(2.2, 2.2, 3, "crate", -2.2, 27, -1);
  b.rod(V(0, 22.5, -1), V(0, 26.5, -1), 0.5, "metal");

  // Rear cargo, spare and jerrycans.
  b.box(7, 3.5, 5, "crate", -4, 19.5, -16.5, -0.57);
  b.cyl(1.8, 7, "canvas", 4.5, 20, -16, "x", 8);
  b.cyl(4.5, 3, "tire", -3, 12, -21.8, "z", 12);
  b.cyl(2.5, 3.3, "rim", -3, 12, -21.8, "z", 8);
  b.box(3.5, 5, 2, "jerry", 5, 12, -21.3);
  b.box(3.5, 5, 2, "crate", 8.8, 12, -21.3);
  b.pair(2, 1.4, 0.5, "tail", 9, 9.5, -20.5);
  b.box(21, 1.8, 2, "metal", 0, 7.5, -21);
  b.cyl(0.8, 3, "exhaust", 7, 7, -21.5, "z", 6);
  b.antenna(-8.5, 18, -18.5, 14);
};

const BUILDERS: Record<VehicleKind, (b: Builder) => void> = { truck, apc, jeep };

// Vehicles face +Z. Vertex colors hold paint, or heat for the thermal view.
export const buildVehicleGeometry = (kind: VehicleKind, thermal: boolean) => {
  const b = new Builder(kind, thermal);
  BUILDERS[kind](b);
  return b.build();
};
