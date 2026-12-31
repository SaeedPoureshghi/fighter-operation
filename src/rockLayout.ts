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
  const clusters = Math.floor(rocky * 2.2 + rng() * 0.6);
  for (let i = 0; i < clusters; i++) {
    const z = z0 + rng() * CHUNK_SIZE;
    const offshore = rng() < 0.55;
    const offset = offshore ? -90 - rng() * 620 : -20 + rng() * 120;
    // Low and broad; only the odd stack stands tall.
    const tall = offshore ? 28 + rng() * rng() * 110 : 14 + rng() * 26;
    const radius = tall * (0.5 + rng() * 0.45);
    add(z, offset, radius, tall);
    const around = 4 + Math.floor(rng() * 5);
    for (let j = 0; j < around; j++) {
      const a = rng() * Math.PI * 2;
      const d = radius * (1.1 + rng() * 2.2);
      const h = tall * (0.15 + rng() * 0.45);
      add(z + Math.sin(a) * d, Math.min(180, offset + Math.cos(a) * d), Math.max(5, h * (0.6 + rng() * 0.6)), h);
    }
  }
  // Loose stones in the shallows and along the tide line.
  for (let i = 0; i < 14; i++) {
    const h = 2.5 + rng() * 7;
    add(z0 + rng() * CHUNK_SIZE, -90 + rng() * 210, h * (0.8 + rng() * 0.8), h);
  }
  cache.set(cz, rocks);
  return rocks;
};
