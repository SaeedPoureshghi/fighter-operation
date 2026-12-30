// A coastline running along Z. Land lies toward +X and open sea toward -X.

export const SEA_LEVEL = -6;
const COAST_BASE = -2300;

export const coastX = (z: number) =>
  COAST_BASE + Math.sin(z / 1400) * 220 + Math.sin(z / 530 + 1.7) * 90 + Math.sin(z / 190 + 0.4) * 25;

// Distance inland from the waterline; negative out at sea.
export const inland = (x: number, z: number) => x - coastX(z);

export const isSea = (x: number, z: number) => inland(x, z) < 0;

// Furthest inland the coast ever reaches.
export const COAST_MAX_X = COAST_BASE + 335;

// Width of the sandy beach strip.
export const BEACH_WIDTH = 260;

// Ground units never come closer to the water than this.
export const LAND_LIMIT = BEACH_WIDTH + 100;
export const onDryLand = (x: number, z: number) => inland(x, z) > LAND_LIMIT;

// Height offset that slopes the beach down into the seabed.
export const shoreHeight = (d: number, land: number) => {
  if (d >= BEACH_WIDTH) return land;
  if (d >= 0) {
    const t = d / BEACH_WIDTH;
    return SEA_LEVEL + (land - SEA_LEVEL) * t * t * (3 - 2 * t);
  }
  // Drop away quickly at first so the seabed and the water surface stay clearly apart.
  return SEA_LEVEL - Math.min(60, -d * 0.12 + Math.min(4, -d * 0.2));
};

export const COAST_GLSL = `
  float coastX(float z) {
    return ${COAST_BASE.toFixed(1)} + sin(z / 1400.0) * 220.0 + sin(z / 530.0 + 1.7) * 90.0 + sin(z / 190.0 + 0.4) * 25.0;
  }
  float inland(vec2 p) { return p.x - coastX(p.y); }
`;
