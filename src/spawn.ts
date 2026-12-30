import { coastX } from "./coast";

// The fight starts here, and the convoys are laid out around it.
export const COMBAT_SPAWN = { x: 200, y: 96, z: 500, yaw: 0 };

// Training starts over the beach, flying along the coast with the sea in view.
const TRAINING_Z = -3200;
export const TRAINING_SPAWN = { x: coastX(TRAINING_Z) + 350, y: 140, z: TRAINING_Z, yaw: -0.1 };
