// A coastline running along Z. Land lies toward +X and open sea toward -X.

export const SEA_LEVEL = -6;
const COAST_BASE = -2300;

export const coastX = (z: number) =>
  COAST_BASE +
  Math.sin(z / 2900 + 0.9) * 240 +
  Math.sin(z / 1400) * 220 +
  Math.sin(z / 530 + 1.7) * 90 +
  Math.sin(z / 190 + 0.4) * 34 +
  Math.sin(z / 71 + 2.2) * 11;

// The island that carries the friendly airbase, well out to sea. The water between it
// and the mainland is left open.
export const ISLAND = { x: -8875, z: -8580, rx: 760, rz: 1400 };

// Ragged outline: the island's radius as a share of its ellipse, by bearing.
const islandEdge = (a: number) => 1 + 0.07 * Math.sin(3 * a + 1) + 0.05 * Math.sin(5 * a + 2.4) + 0.025 * Math.sin(11 * a);

// Distance inland from the island's shore; negative in the water around it.
export const islandInland = (x: number, z: number) => {
  const dx = x - ISLAND.x;
  const dz = z - ISLAND.z;
  const e = Math.hypot(dx / ISLAND.rx, dz / ISLAND.rz);
  if (e < 1e-4) return ISLAND.rx;
  return (islandEdge(Math.atan2(dz / ISLAND.rz, dx / ISLAND.rx)) - e) * (Math.hypot(dx, dz) / e);
};

export const islandOutline = (steps = 96) =>
  Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * Math.PI * 2;
    const r = islandEdge(a);
    return { x: ISLAND.x + Math.cos(a) * ISLAND.rx * r, z: ISLAND.z + Math.sin(a) * ISLAND.rz * r };
  });

export const mainlandInland = (x: number, z: number) => x - coastX(z);

// Distance inland from the nearest shore; negative out at sea.
export const inland = (x: number, z: number) => Math.max(mainlandInland(x, z), islandInland(x, z));

export const isSea = (x: number, z: number) => inland(x, z) < 0;

// Furthest inland the coast ever reaches.
export const COAST_MAX_X = COAST_BASE + 595;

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
    return ${COAST_BASE.toFixed(1)} + sin(z / 2900.0 + 0.9) * 240.0 + sin(z / 1400.0) * 220.0 + sin(z / 530.0 + 1.7) * 90.0
      + sin(z / 190.0 + 0.4) * 34.0 + sin(z / 71.0 + 2.2) * 11.0;
  }
  float mainlandInland(vec2 p) { return p.x - coastX(p.y); }
  float islandInland(vec2 p) {
    vec2 d = p - vec2(${ISLAND.x.toFixed(1)}, ${ISLAND.z.toFixed(1)});
    vec2 q = d / vec2(${ISLAND.rx.toFixed(1)}, ${ISLAND.rz.toFixed(1)});
    float e = length(q);
    if (e < 0.0001) return ${ISLAND.rx.toFixed(1)};
    float a = atan(q.y, q.x);
    float edge = 1.0 + 0.07 * sin(3.0 * a + 1.0) + 0.05 * sin(5.0 * a + 2.4) + 0.025 * sin(11.0 * a);
    return (edge - e) * length(d) / e;
  }
  float inland(vec2 p) { return max(mainlandInland(p), islandInland(p)); }
`;
