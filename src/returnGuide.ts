// On-screen guidance: into the combat zone, back to it, or home to the airbase.
export type GuideMode = "inbound" | "return" | "home" | "hunt" | "bandit" | "boat" | "site";

export const returnGuide = {
  active: false,
  // True while guiding the pilot in from the airbase.
  inbound: false,
  mode: "return" as GuideMode,
  x: 0,
  z: 0,
  distance: 0,
  // Direction relative to the nose, clockwise in radians.
  bearing: 0,
  marker: { x: 0, y: 0 },
  warnedAt: -Infinity,
};
