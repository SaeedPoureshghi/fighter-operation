import { HELIBASE } from "./roads";
import { GROUND_HEIGHT } from "./desertWorld";
import type { Launcher } from "./airDefense";
import { combatState } from "./combatState";
import { banditsCleared } from "./bandits";
import { hunting, recordHelicopter } from "./mission";
import { worldScale } from "./worldScale";

export const PAD_HEIGHT = GROUND_HEIGHT + 0.8;
// Live position of the extraction helicopter, shared with the camera.
export const helicopterState = { x: HELIBASE.x, y: PAD_HEIGHT, z: HELIBASE.z };

// Shaped like a launcher so weapons treat it as a large fixed target.
const target: Launcher & { helicopter: true } = {
  id: "helicopter",
  launcher: true,
  helicopter: true,
  height: 10,
  radius: 16,
  heading: 0,
  speed: 0,
  run: 0,
  rest: 1,
  destroyed: false,
  wreckTime: 0,
  smokeTimer: 0,
  x: HELIBASE.x,
  y: PAD_HEIGHT,
  z: HELIBASE.z,
  scale: 1,
  yaw: 0,
  pitch: 0,
  cooldown: 0,
};
const ONE = [target];
const NONE: Launcher[] = [];

// Only targetable after the ground objectives are done and the enemy fighters are down.
export const getHelicopterTargets = (): Launcher[] => {
  if (!hunting() || !banditsCleared()) return NONE;
  const k = worldScale().helicopter;
  target.height = 3.5 * k;
  target.radius = 6 * k;
  return ONE;
};

export const isHelicopter = (item: object) => "helicopter" in item;

export const destroyHelicopter = () => {
  if (target.destroyed) return;
  target.destroyed = true;
  combatState.destroyed.add(target.id);
  recordHelicopter();
};
