import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CHUNK_SIZE,
  GREEN_THRESHOLD,
  createRng,
  desertHeightAt,
  generateChunkPlots,
  greenField,
  hashChunk,
  terrainHeightAt,
} from "./desertWorld";
import { BEACH_WIDTH, inland } from "./coast";
import { nearRoad } from "./roads";
import { nearBase } from "./desertWorld";
import { underFlightPath } from "./airbaseLayout";
import { OASES, oasisDistance, wadiAt } from "./landforms";
import { IS_TOUCH } from "./touch";

type PlantKind = "palm" | "tree" | "bush";
const KINDS: PlantKind[] = ["palm", "tree", "bush"];
const CAPACITY: Record<PlantKind, number> = { palm: 1200, tree: 900, bush: 4000 };

interface Plant {
  kind: PlantKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  tint: number;
}

const paint = (geometry: THREE.BufferGeometry, hex: number, shade = 0.25) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  g.computeBoundingBox();
  const box = g.boundingBox as THREE.Box3;
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(hex);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - box.min.y) / Math.max(box.max.y - box.min.y, 1e-3);
    c.copy(base).multiplyScalar(1 - shade + shade * 1.6 * t).toArray(colors, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
};

const blob = (r: number, x: number, y: number, z: number, hex: number, squash = 0.8) =>
  paint(new THREE.IcosahedronGeometry(r, 1).scale(1, squash, 1).translate(x, y, z), hex);

// A drooping palm frond, built as a bent strip.
const frond = (angle: number, length: number, top: THREE.Vector3, hex: number) => {
  const g = new THREE.PlaneGeometry(1, 1, 2, 5);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const across = pos.getX(i) * 2;
    const t = pos.getY(i) + 0.5;
    const width = Math.sin(Math.PI * Math.min(0.98, t * 0.95 + 0.05)) * length * 0.12;
    const y = length * (0.35 * Math.sin(t * 2.4) - 0.45 * t * t) - Math.abs(across) * width * 0.4;
    pos.setXYZ(i, across * width, y, t * length);
  }
  g.rotateY(angle).translate(top.x, top.y, top.z);
  return paint(g, hex, 0.2);
};

const buildPalm = () => {
  const height = 55;
  const trunk = new THREE.CylinderGeometry(1.6, 2.6, height, 6, 6).translate(0, height / 2, 0);
  const pos = trunk.attributes.position;
  const bend = (y: number) => (y / height) ** 2 * 8;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + bend(pos.getY(i)));
  const top = new THREE.Vector3(bend(height), height, 0);
  const parts = [paint(trunk, 0x7a5c3e), blob(3.5, top.x, top.y, 0, 0x5d5a2a)];
  for (let i = 0; i < 8; i++) {
    parts.push(frond((i / 8) * Math.PI * 2 + (i % 2) * 0.2, i % 2 ? 22 : 26, top, i % 2 ? 0x6f8f3c : 0x5c7f34));
  }
  return (mergeGeometries(parts) as THREE.BufferGeometry).scale(0.5, 0.5, 0.5);
};

// Flat-topped acacia.
const buildTree = () =>
  (mergeGeometries([
    paint(new THREE.CylinderGeometry(1.8, 3, 26, 6).translate(0, 13, 0), 0x6b5038),
    paint(new THREE.CylinderGeometry(1, 1.6, 18, 5).rotateZ(0.7).translate(-6, 28, 0), 0x6b5038),
    paint(new THREE.CylinderGeometry(1, 1.6, 18, 5).rotateZ(-0.7).translate(6, 28, 0), 0x6b5038),
    blob(18, 0, 38, 0, 0x5b7a2e, 0.35),
    blob(12, 13, 35, 5, 0x4d6c28, 0.4),
    blob(12, -12, 36, -6, 0x66852f, 0.4),
  ]) as THREE.BufferGeometry).scale(0.36, 0.36, 0.36);

const buildBush = () =>
  (mergeGeometries([
    blob(7, 0, 4, 0, 0x5a7a2c),
    blob(5, 6, 3, 2, 0x6c8a34),
    blob(5, -5, 3, -3, 0x4a6a26),
  ]) as THREE.BufferGeometry).scale(0.45, 0.45, 0.45);

const BUILDERS: Record<PlantKind, () => THREE.BufferGeometry> = { palm: buildPalm, tree: buildTree, bush: buildBush };

const cache = new Map<string, Plant[]>();

const plantsInChunk = (cx: number, cz: number) => {
  const key = `${cx}:${cz}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const rng = createRng((hashChunk(cx, cz) ^ 0x27d4eb2f) || 1);
  const buildings = generateChunkPlots(cx, cz).filter((p) => p.kind === "building");
  const plants: Plant[] = [];
  for (let i = 0; i < (IS_TOUCH ? 60 : 110); i++) {
    const x = (cx + rng()) * CHUNK_SIZE;
    const z = (cz + rng()) * CHUNK_SIZE;
    const roll = rng();
    const pick = rng();
    const scale = 0.55 + rng() * 0.3;
    const rotation = rng() * Math.PI * 2;
    const tint = 0.8 + rng() * 0.35;
    const shore = inland(x, z);
    if (shore < BEACH_WIDTH * 0.6 || nearBase(x, z, 60) || oasisDistance(x, z) === 0) continue;
    // Palms line the back of the beach.
    if (shore < BEACH_WIDTH + 200) {
      if (roll < 0.25 && !nearRoad(x, z, 130)) {
        plants.push({ kind: "palm", x, y: terrainHeightAt(x, z) - 1, z, scale, rotation, tint });
      }
      continue;
    }
    const field = greenField(x, z);
    // Greenery also follows the banks of dry riverbeds.
    const bank = wadiAt(x, z);
    const lush = field > GREEN_THRESHOLD || (bank > 0.05 && bank < 0.7);
    // Dense growth in green patches, the odd shrub out on the sand.
    if (roll > (lush ? 0.6 : 0.06)) continue;
    const kind: PlantKind = !lush ? "bush" : pick < 0.2 ? "palm" : pick < 0.32 ? "tree" : "bush";
    if (nearRoad(x, z, kind === "bush" ? 130 : 170)) continue;
    // Keep tall trees out from under the flight path.
    if (kind !== "bush" && underFlightPath(x, z)) continue;
    if (buildings.some((b) => Math.hypot(b.x - x, b.z - z) < b.height * 1.4)) continue;
    plants.push({ kind, x, y: desertHeightAt(x, z) - 1, z, scale, rotation, tint });
  }
  // A ring of palms and thick growth around each pond.
  for (const oasis of OASES) {
    if (Math.floor(oasis.x / CHUNK_SIZE) !== cx || Math.floor(oasis.z / CHUNK_SIZE) !== cz) continue;
    for (let i = 0; i < 110; i++) {
      const angle = rng() * Math.PI * 2;
      const reach = oasis.radius * (0.55 + rng() * 0.6);
      const x = oasis.x + Math.cos(angle) * reach;
      const z = oasis.z + Math.sin(angle) * reach * 0.8;
      const kind: PlantKind = i < 40 ? "palm" : i < 50 ? "tree" : "bush";
      plants.push({ kind, x, y: desertHeightAt(x, z) - 1, z, scale: 0.6 + rng() * 0.35, rotation: rng() * Math.PI * 2, tint: 0.8 + rng() * 0.35 });
    }
  }
  if (cache.size > 400) cache.clear();
  cache.set(key, plants);
  return plants;
};

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

const Vegetation = ({ chunks }: { chunks: { cx: number; cz: number }[] }) => {
  const { meshes, material } = useMemo(() => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const built = {} as Record<PlantKind, THREE.InstancedMesh>;
    KINDS.forEach((kind) => {
      const mesh = new THREE.InstancedMesh(BUILDERS[kind](), mat, CAPACITY[kind]);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.setColorAt(0, tint.setScalar(1));
      built[kind] = mesh;
    });
    return { meshes: built, material: mat };
  }, []);

  useEffect(() => {
    KINDS.forEach((kind) => (meshes[kind].count = 0));
    for (const { cx, cz } of chunks) {
      for (const p of plantsInChunk(cx, cz)) {
        const mesh = meshes[p.kind];
        if (mesh.count >= CAPACITY[p.kind]) continue;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotation, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count, dummy.matrix);
        mesh.setColorAt(mesh.count, tint.setScalar(p.tint));
        mesh.count++;
      }
    }
    KINDS.forEach((kind) => {
      meshes[kind].instanceMatrix.needsUpdate = true;
      const colors = meshes[kind].instanceColor;
      if (colors) colors.needsUpdate = true;
    });
  }, [chunks, meshes]);

  useEffect(
    () => () => {
      KINDS.forEach((kind) => {
        meshes[kind].geometry.dispose();
        meshes[kind].dispose();
      });
      material.dispose();
    },
    [meshes, material]
  );

  return (
    <group name="vegetation">
      {KINDS.map((kind) => (
        <primitive key={kind} object={meshes[kind]} />
      ))}
    </group>
  );
};

export default Vegetation;
