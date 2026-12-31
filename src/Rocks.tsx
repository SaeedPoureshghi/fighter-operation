// Rock outcrops and loose stones scattered over the desert.
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { CHUNK_SIZE, createRng, desertHeightAt, generateChunkPlots, hashChunk, nearBase } from "./desertWorld";
import { BEACH_WIDTH, inland } from "./coast";
import { nearRoad } from "./roads";
import { inAirbaseClearZone } from "./airbaseLayout";
import { oasisDistance } from "./landforms";
import { IS_TOUCH } from "./touch";

interface Rock {
  x: number;
  y: number;
  z: number;
  size: [number, number, number];
  turn: number;
  tint: number;
}

const STONES_PER_CHUNK = IS_TOUCH ? 24 : 60;
const OUTCROP_CHANCE = 0.4;
const CAPACITY = 121 * (STONES_PER_CHUNK + 6);

// A lumpy boulder one unit across.
const buildRock = () => {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const position = geometry.attributes.position;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    // Shared corners get the same bump, so no gaps open.
    const bump = 1 + 0.32 * Math.sin(point.x * 5.1 + point.y * 3.7) * Math.sin(point.z * 4.3 - point.y * 2.9);
    point.multiplyScalar(bump);
    position.setXYZ(i, point.x, point.y, point.z);
  }
  geometry.computeVertexNormals();
  return geometry;
};

const cache = new Map<string, Rock[]>();

const rocksInChunk = (cx: number, cz: number) => {
  const key = `${cx}:${cz}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const rng = createRng((hashChunk(cx, cz) ^ 0x7f4a7c15) || 1);
  const buildings = generateChunkPlots(cx, cz).filter((p) => p.kind === "building");
  const rocks: Rock[] = [];
  const add = (x: number, z: number, radius: number) => {
    const flat = 0.45 + rng() * 0.5;
    const size: Rock["size"] = [radius, radius * flat, radius * (0.6 + rng() * 0.7)];
    const turn = rng() * Math.PI * 2;
    const tint = 0.8 + rng() * 0.35;
    if (inland(x, z) < BEACH_WIDTH || oasisDistance(x, z) < 60 || nearRoad(x, z, 55 + radius)) return;
    if (nearBase(x, z, 80) || buildings.some((b) => Math.hypot(b.x - x, b.z - z) < 80)) return;
    rocks.push({ x, y: desertHeightAt(x, z) + size[1] * 0.25, z, size, turn, tint });
  };

  for (let i = 0; i < STONES_PER_CHUNK; i++) add((cx + rng()) * CHUNK_SIZE, (cz + rng()) * CHUNK_SIZE, 0.8 + rng() * rng() * 4);

  const ox = (cx + 0.2 + rng() * 0.6) * CHUNK_SIZE;
  const oz = (cz + 0.2 + rng() * 0.6) * CHUNK_SIZE;
  if (rng() < OUTCROP_CHANCE && !inAirbaseClearZone(ox, oz)) {
    const count = 4 + Math.floor(rng() * 3);
    for (let i = 0; i < count; i++) {
      const angle = rng() * Math.PI * 2;
      const reach = i === 0 ? 0 : 12 + rng() * 40;
      add(ox + Math.cos(angle) * reach, oz + Math.sin(angle) * reach, i === 0 ? 20 + rng() * 9 : 7 + rng() * 10);
    }
  }
  if (cache.size > 400) cache.clear();
  cache.set(key, rocks);
  return rocks;
};

const dummy = new THREE.Object3D();
const color = new THREE.Color();

const Rocks = ({ chunks }: { chunks: { cx: number; cz: number }[] }) => {
  const mesh = useMemo(() => {
    const material = new THREE.MeshLambertMaterial({ color: "#a08264", flatShading: true });
    const built = new THREE.InstancedMesh(buildRock(), material, CAPACITY);
    built.count = 0;
    built.frustumCulled = false;
    built.setColorAt(0, color.setScalar(1));
    return built;
  }, []);

  useEffect(() => {
    mesh.count = 0;
    for (const { cx, cz } of chunks) {
      for (const rock of rocksInChunk(cx, cz)) {
        if (mesh.count >= CAPACITY) break;
        dummy.position.set(rock.x, rock.y, rock.z);
        dummy.rotation.set(0, rock.turn, 0);
        dummy.scale.set(...rock.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count, dummy.matrix);
        mesh.setColorAt(mesh.count, color.setScalar(rock.tint));
        mesh.count++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [chunks, mesh]);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh]
  );

  return <primitive object={mesh} />;
};

export default Rocks;
