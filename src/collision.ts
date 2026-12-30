import { surfaceHeightAt, worldToChunk } from "./desertWorld";
import { isSea } from "./coast";
import { rocksInRow } from "./rockLayout";
import { AIRBASE, distanceToAirbase } from "./airbaseLayout";

// Tall airbase structures in local coordinates: [x, z, radius, height].
export const TOWER_SPOT = { x: 160, z: -375, height: 62 };
export const RADAR_SPOT = { x: 300, z: 260, height: 34 };
export const HANGAR_SPOTS = [-460, -290, -200, -110, 110];
const STRUCTURES: [number, number, number, number][] = [
  [TOWER_SPOT.x, TOWER_SPOT.z, 11, TOWER_SPOT.height + 16],
  [RADAR_SPOT.x, RADAR_SPOT.z, 6, RADAR_SPOT.height + 8],
  ...HANGAR_SPOTS.map((z): [number, number, number, number] => [265, z, 22, 22]),
];

const CLEARANCE = 3;

// Describes what the jet would hit at this point, or returns "".
export const obstacleAt = (x: number, y: number, z: number) => {
  if (y < surfaceHeightAt(x, z) + CLEARANCE) return isSea(x, z) ? "You crashed into the sea." : "You crashed into the ground.";

  if (x < -1500 && x > -4600 && y < 700) {
    const row = worldToChunk(z);
    for (let r = row - 1; r <= row + 1; r++) {
      for (const rock of rocksInRow(r)) {
        // Small boulders are ignored, and hit shapes are a little forgiving.
        if (rock.radius < 20) continue;
        const top = rock.y + rock.height * 0.92;
        if (y > top) continue;
        const taper = 1 - 0.35 * Math.max(0, (y - rock.y) / rock.height);
        if (Math.hypot(x - rock.x, z - rock.z) < rock.radius * 0.85 * taper) return "You crashed into the rocks.";
      }
    }
  }

  if (y < 120 && distanceToAirbase(x, z) === 0) {
    for (const [sx, sz, r, h] of STRUCTURES) {
      if (y < AIRBASE.ground + h && Math.hypot(x - AIRBASE.x - sx, z - AIRBASE.z - sz) < r) {
        return sx === TOWER_SPOT.x ? "You crashed into the control tower." : "You crashed into the airbase.";
      }
    }
  }
  return "";
};

// True if holding this course leads to a collision within `seconds`.
export const collisionAhead = (
  p: { x: number; y: number; z: number },
  v: { x: number; y: number; z: number },
  seconds: number
) => {
  for (let i = 1; i <= 10; i++) {
    const t = (seconds * i) / 10;
    if (obstacleAt(p.x + v.x * t, p.y + v.y * t, p.z + v.z * t)) return true;
  }
  return false;
};
