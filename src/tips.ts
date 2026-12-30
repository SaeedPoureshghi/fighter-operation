import { MISSION } from "./missionConfig";
import { mission } from "./mission";
import { combatState } from "./combatState";
import { fighterFrame } from "./fighterFrame";
import { returnGuide } from "./returnGuide";
import { threat } from "./airDefense";
import { isAerial } from "./viewMode";
import { isAirborne } from "./gamePhase";
import { outsideZone } from "./roads";

const CFG = MISSION.tips;

// Fed by the weapon system.
export const tipStats = { gunFiring: false, missiles: 0 };

interface Tip {
  id: string;
  key: string;
  text: string;
  // Whether the situation calls for this tip.
  due: () => boolean;
  // Whether the player has taken the advice.
  followed: () => boolean;
  max?: number;
}

const ctx = { gunTime: 0, missiles: 0, inZone: 0, usedDrone: false, far: 0, high: 0, sinceMissile: 0 };
const fighting = () => mission.stage === "combat" || mission.stage === "hunt";
const chase = () => !isAerial();

// In priority order.
const TIPS: Tip[] = [
  {
    id: "descend",
    key: "F",
    text: "Descend to line up for landing",
    due: () => ctx.high > 1,
    followed: () => fighterFrame.altitude < 360,
  },
  {
    id: "boost",
    key: "SPACE",
    text: "Hold for afterburner to get there faster",
    due: () => ctx.far > 2,
    followed: () => fighterFrame.burner > 0.3 || !returnGuide.active || returnGuide.distance < CFG.boostDistance * 0.7,
    max: 4,
  },
  {
    id: "heli-missile",
    key: "2",
    text: "One missile destroys the helicopter",
    due: () => mission.stage === "hunt" && combatState.weapon === "gun" && returnGuide.distance < 3500 && returnGuide.mode === "hunt",
    followed: () => combatState.weapon === "rocket",
    max: 2,
  },
  {
    id: "missile",
    key: "2",
    text: "Try a missile for a bigger hit",
    due: () => mission.stage === "combat" && ctx.gunTime > CFG.gunSeconds && combatState.weapon === "gun" && combatState.rocketFill >= 1,
    followed: () => combatState.weapon === "rocket",
  },
  {
    id: "gun",
    key: "1",
    text: "Switch to the gun while the missile reloads",
    due: () => fighting() && combatState.weapon === "rocket" && combatState.rocketFill < 0.6 && ctx.sinceMissile > 1 && ctx.sinceMissile < 3,
    followed: () => combatState.weapon === "gun" || combatState.rocketFill >= 1,
    max: 2,
  },
  {
    id: "drone",
    key: "V",
    text: "Infantry is easier to hit from drone view",
    due: () =>
      mission.stage === "combat" &&
      !ctx.usedDrone &&
      mission.soldiers < MISSION.soldiers &&
      ctx.inZone > 10 &&
      (mission.soldiers >= CFG.droneKills || ctx.inZone > CFG.droneAfter),
    followed: () => ctx.usedDrone,
    max: 1,
  },
  {
    id: "auto",
    key: "A",
    text: "Auto fire keeps the gun firing for you",
    due: () => mission.stage === "combat" && ctx.inZone > 60 && !combatState.autoFire && ctx.gunTime > 2,
    followed: () => combatState.autoFire,
    max: 1,
  },
  {
    id: "map",
    key: "TAB",
    text: "Open the map to find more targets",
    due: () => mission.stage === "combat" && ctx.inZone > 150,
    followed: () => false,
    max: 1,
  },
];

export const activeTip = { id: "", key: "", text: "" };
const history = new Map<string, { count: number; at: number }>();
let current: Tip | null = null;
let left = 0;
let quietUntil = 4;

const hide = () => {
  current = null;
  activeTip.id = "";
  quietUntil = mission.time + CFG.gap;
};

export const updateTips = (dt: number, pose: { x: number; z: number }) => {
  if (!isAirborne()) {
    if (current) hide();
    return;
  }
  if (isAerial()) ctx.usedDrone = true;
  if (mission.stage === "combat" && outsideZone(pose.x, pose.z) === 0) ctx.inZone += dt;
  if (tipStats.gunFiring) ctx.gunTime += dt;
  ctx.sinceMissile += dt;
  if (tipStats.missiles !== ctx.missiles) {
    ctx.missiles = tipStats.missiles;
    ctx.gunTime = 0;
    ctx.sinceMissile = 0;
  }
  const g = returnGuide;
  const far = chase() && g.active && g.distance > CFG.boostDistance && Math.abs(g.bearing) < 0.6 && fighterFrame.burner < 0.1;
  ctx.far = far ? ctx.far + dt : 0;
  const high = mission.stage === "returning" && g.distance < 3500 && fighterFrame.altitude > 380;
  ctx.high = high ? ctx.high + dt : 0;

  // Stay out of the way when something urgent is happening.
  const busy = threat.phase !== "idle" || mission.pullUp || mission.abandon > 0;
  if (current) {
    left -= dt;
    if (left <= 0 || busy || current.followed()) hide();
    return;
  }
  if (busy || mission.time < quietUntil) return;
  for (const tip of TIPS) {
    const h = history.get(tip.id) ?? { count: 0, at: -Infinity };
    if (h.count >= (tip.max ?? CFG.maxShows) || mission.time - h.at < CFG.cooldown || !tip.due()) continue;
    history.set(tip.id, { count: h.count + 1, at: mission.time });
    current = tip;
    left = CFG.seconds;
    Object.assign(activeTip, { id: tip.id, key: tip.key, text: tip.text });
    if (tip.id === "missile") ctx.gunTime = 0;
    return;
  }
};
