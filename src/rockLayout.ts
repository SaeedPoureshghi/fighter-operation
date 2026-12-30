import { CHUNK_SIZE, createRng, hashChunk, terrainHeightAt } from "./desertWorld";
import { SEA_LEVEL, coastX } from "./coast";

const VARIANTS = 4;

export interface Rock {
  variant: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  rotation: number;
  tilt: number;
}

const cache = new Map<number, Rock[]>();

// Clusters of sea stacks offshore, with boulders and outcrops along the beach.
export const rocksInRow = (cz: number) => {
  const cached = cache.get(cz);
  if (cached) return cached;
  const rng = createRng((hashChunk(911, cz) ^ 0x1b873593) || 1);
  const rocks: Rock[] = [];
  const add = (z: number, offset: number, radius: number, height: number) => {
    const x = coastX(z) + offset;
    const ground = terrainHeightAt(x, z);
    const base = Math.min(ground, SEA_LEVEL) - height * 0.2 - 4;
    rocks.push({
      variant: Math.floor(rng() * VARIANTS),
      x,
      y: base,
      z,
      radius,
      height: height + (ground - base),
      rotation: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.12,
    });
  };
  const z0 = cz * CHUNK_SIZE;
  // Rocky stretches alternate with open beach.
  const rocky = 0.5 + 0.5 * Math.sin(z0 / 1700 + 1);
  const clusters = 1 + Math.floor(rocky * 2.5);
  for (let i = 0; i < clusters; i++) {
    const z = z0 + rng() * CHUNK_SIZE;
    const offshore = rng() < 0.7;
    const offset = offshore ? -150 - rng() * 1100 : 40 + rng() * 160;
    const tall = offshore ? 180 + rng() * 260 * (0.5 + rocky) : 70 + rng() * 110;
    const radius = tall * (0.25 + rng() * 0.15);
    add(z, offset, radius, tall);
    const around = 2 + Math.floor(rng() * 4);
    for (let j = 0; j < around; j++) {
      const a = rng() * Math.PI * 2;
      const d = radius * (1.2 + rng() * 1.8);
      const h = tall * (0.15 + rng() * 0.5);
      add(z + Math.sin(a) * d, Math.min(260, offset + Math.cos(a) * d), Math.max(8, h * (0.3 + rng() * 0.3)), h);
    }
  }
  for (let i = 0; i < 8; i++) {
    const h = 6 + rng() * 14;
    add(z0 + rng() * CHUNK_SIZE, -80 + rng() * 300, h * (0.8 + rng() * 0.6), h);
  }
  cache.set(cz, rocks);
  return rocks;
};
