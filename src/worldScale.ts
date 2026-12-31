import { isAerial } from "./viewMode";

// The ground units were sized for a small drone. In the fighter view they are drawn
// at about one and a half times true size next to the jet, so they stay visible. The high drone camera
// keeps the original sizes, where anything smaller would be hard to see.
const FIGHTER_VIEW = { vehicle: 0.25, soldier: 0.17, building: 0.45, effects: 0.45, helicopter: 2.4 };
const DRONE_VIEW = { vehicle: 1, soldier: 1, building: 1, effects: 1, helicopter: 4 };

export const worldScale = () => (isAerial() ? DRONE_VIEW : FIGHTER_VIEW);
