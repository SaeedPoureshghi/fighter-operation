// Balance values for the mission. Distances are in world units (2000 = 1 km on the HUD).
const params = new URLSearchParams(window.location.search);

// Development shortcuts: ?mission=combat skips takeoff, ?mission=hunt skips to the
// helicopter, ?mission=returning starts with objectives complete, ?fast=1 shortens the hostage journey, ?attack=1 brings the first missile early.
export const DEBUG_START = params.get("mission");
const FAST = params.get("fast") === "1";

export const MISSION = {
  // Enemy sites to destroy, and the cannon hits each withstands; one missile does it.
  sites: 4,
  siteHits: 14,
  vehicles: 10,
  minEnemyVehicles: 32,
  // Seconds the hostage convoy takes to reach the helicopter base.
  hostageJourney: FAST ? 40 : 600,
  // Seconds after takeoff before the hostage convoy sets off.
  briefingDelay: FAST ? 2 : 12,
  // Gun hits the hostage vehicle withstands (about 3 s of cannon fire).
  hostageHits: 40,
  hull: 3,
  // "PULL UP" shows below this altitude, in the feet the HUD reads.
  pullUpAltitude: 200,
  // Attack boats on the flight home: distance from the base at which Overlord calls
  // them out, their firing range, and cannon hits needed to sink one.
  boatCallRange: 5200,
  boatFireRange: 1700,
  boatHits: 6,
  // It also shows this many seconds before a predicted impact, such as with a mountain.
  pullUpWarning: 2.5,
  // Missile evasion in the final seconds before impact.
  evadeWindow: 1.5,
  evadeG: 5,
  attackGap: [35, 50] as [number, number],
  firstAttack: params.get("attack") ? 1 : 20,
  // How far outside the combat zone before the return warning.
  zoneWarn: 2500,
  zoneClear: 300,
  // Gun hits needed to destroy the helicopter; one missile does it.
  helicopterHits: 20,
  // Contextual tips.
  tips: {
    seconds: 5,
    gap: 12,
    maxShows: 3,
    cooldown: 60,
    // Distance to the waypoint before suggesting the afterburner.
    boostDistance: 3000,
    // Seconds of gunfire before suggesting a missile.
    gunSeconds: 6,
  },
  // Enemy fighters guarding the helicopter base.
  bandits: 2,
  // Distance from the base at which they appear.
  banditRange: 4500,
  // How far in front of (or behind) the player the fighters fly.
  banditStandoff: 550,
  // Gun hits to shoot one down; one missile does it.
  banditHits: 12,
  // Evasion: seconds in the player's sights before breaking, the length and turn
  // rate (radians a second) of a break, and the pause before the next one.
  banditReaction: 0.7,
  banditBreakSeconds: 2.8,
  banditBreakTurn: 1.25,
  banditRecover: 2.2,
  // The first missile is decoyed, then any fired from outside this cone behind the fighter.
  banditFlares: 3,
  banditTailAngle: 0.6,
  banditTailRange: 900,
  banditLockSeconds: 3,
  banditAttackGap: [8, 14] as [number, number],
  abandonHold: 3,
  abandonGrace: 30,
};

export const formatClock = (seconds: number) => {
  const s = Math.ceil(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
