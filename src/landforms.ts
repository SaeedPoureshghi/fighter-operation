// Features of the desert floor: big dunes, dry riverbeds and oases.
// The same formulas run in the ground shader, so colour and shape line up.

export interface Oasis {
  x: number;
  z: number;
  radius: number;
}

// Placed clear of the roads and bases.
export const OASES: Oasis[] = [
  { x: 2500, z: 900, radius: 170 },
  { x: 1200, z: -2900, radius: 140 },
  { x: 9300, z: 2500, radius: 190 },
];

// Distance from the edge of the nearest oasis; 0 inside.
export const oasisDistance = (x: number, z: number) =>
  Math.min(...OASES.map((o) => Math.max(0, Math.hypot(x - o.x, z - o.z) - o.radius)));

const wadiField = (x: number, z: number) =>
  Math.sin(x / 900 + 1.6 * Math.sin(z / 700)) + Math.sin(z / 1100 + 1.3 * Math.sin(x / 800));

// 1 in the middle of a dry riverbed, falling to 0 at its banks.
export const wadiAt = (x: number, z: number) => {
  const t = Math.min(1, Math.max(0, (Math.abs(wadiField(x, z)) - 0.03) / 0.09));
  return 1 - t * t * (3 - 2 * t);
};

export const LANDFORM_GLSL = `
  float wadiAt(vec2 p) {
    float v = sin(p.x / 900.0 + 1.6 * sin(p.y / 700.0)) + sin(p.y / 1100.0 + 1.3 * sin(p.x / 800.0));
    return 1.0 - smoothstep(0.03, 0.12, abs(v));
  }
  float oasisDist(vec2 p) {
    float d = 100000.0;
    ${OASES.map((o) => `d = min(d, max(length(p - vec2(${o.x.toFixed(1)}, ${o.z.toFixed(1)})) - ${o.radius.toFixed(1)}, 0.0));`).join("\n    ")}
    return d;
  }
`;
