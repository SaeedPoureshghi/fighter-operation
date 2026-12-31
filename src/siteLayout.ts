// Where the enemy sites stand. Kept apart from their state so the world generator can use it.
import { ZONE, nearRoad } from "./roads";

export type SiteKind = "radar" | "fuel" | "ammo" | "command";

// Ground each site keeps to itself: no houses or squads are placed on it.
export const SITE_CLEARANCE = 170;

// The nearest spot to the wanted one that is clear of the roads.
const clearSpot = (x: number, z: number) => {
  for (let r = 0; r <= 800; r += 80) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (!nearRoad(px, pz, SITE_CLEARANCE)) return { x: px, z: pz };
    }
  }
  return { x, z };
};

const PLAN: [SiteKind, number, number, number][] = [
  // kind, x and z as shares of the combat zone's radius, and height.
  ["radar", -0.45, 0.45, 46],
  ["fuel", 0.45, 0.45, 26],
  ["ammo", 0.45, -0.45, 20],
  ["command", -0.45, -0.45, 40],
];

export interface SiteSpot {
  kind: SiteKind;
  x: number;
  z: number;
  height: number;
}

let spots: SiteSpot[] | null = null;

// Worked out on first use, once the road network exists.
export const getSiteSpots = () =>
  (spots ??= PLAN.map(([kind, across, along, height]) => ({
    kind,
    height,
    ...clearSpot(ZONE.x + across * ZONE.rx, ZONE.z + along * ZONE.rz),
  })));
