// Military airbase south of the combat zone, in open ground between the roads.
// The runway runs along +Z, toward the convoys. Local coordinates are relative to its center.
export const AIRBASE = { x: 1240, z: -8580, ground: 4 };
export const RUNWAY = { length: 1200, width: 64, surface: AIRBASE.ground + 0.4 };

// Footprint of the base in local coordinates.
export const BASE_BOUNDS = { minX: -90, maxX: 340, minZ: -660, maxZ: 660 };

// Distance outside the base footprint; 0 inside.
export const distanceToAirbase = (x: number, z: number) => {
  const lx = x - AIRBASE.x;
  const lz = z - AIRBASE.z;
  const dx = Math.max(BASE_BOUNDS.minX - lx, lx - BASE_BOUNDS.maxX, 0);
  const dz = Math.max(BASE_BOUNDS.minZ - lz, lz - BASE_BOUNDS.maxZ, 0);
  return Math.hypot(dx, dz);
};

export const nearAirbase = (x: number, z: number, margin: number) => distanceToAirbase(x, z) < margin;

// Ground kept free of buildings and enemies: a wide ring around the base and a
// funnel off each end of the runway covering the takeoff and landing paths.
const CLEAR_RING = 1000;
const CORRIDOR_LENGTH = 3600;
export const inAirbaseClearZone = (x: number, z: number, margin = 0) => {
  if (distanceToAirbase(x, z) < CLEAR_RING + margin) return true;
  const beyond = Math.abs(z - AIRBASE.z) - RUNWAY.length / 2;
  return beyond > 0 && beyond < CORRIDOR_LENGTH + margin && Math.abs(x - AIRBASE.x) < 500 + beyond * 0.25 + margin;
};

export const underFlightPath = (x: number, z: number) =>
  Math.abs(x - AIRBASE.x) < 250 && Math.abs(z - AIRBASE.z) < RUNWAY.length / 2 + 1500;

export const AIRBASE_GLSL = `
  float airbaseDist(vec2 p) {
    vec2 l = p - vec2(${AIRBASE.x.toFixed(1)}, ${AIRBASE.z.toFixed(1)});
    vec2 d = max(max(vec2(${BASE_BOUNDS.minX.toFixed(1)}, ${BASE_BOUNDS.minZ.toFixed(1)}) - l, l - vec2(${BASE_BOUNDS.maxX.toFixed(1)}, ${BASE_BOUNDS.maxZ.toFixed(1)})), 0.0);
    return length(d);
  }
`;

// Height of the jet's center above the ground when standing on its gear.
export const GEAR_HEIGHT = 4.2;

export const RUNWAY_START = {
  x: AIRBASE.x,
  y: RUNWAY.surface + GEAR_HEIGHT,
  z: AIRBASE.z - RUNWAY.length / 2 + 125,
  yaw: 0,
};
