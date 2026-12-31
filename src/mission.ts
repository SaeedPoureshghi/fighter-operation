import { MISSION, DEBUG_START } from "./missionConfig";
import { inCombat, isAirborne, setReturning, setTakeoffStage } from "./gamePhase";
import { combatState } from "./combatState";
import { setViewMode } from "./viewMode";
import type { RadioCommandId } from "./radioVoice";

export type LossReason = "hostage" | "extracted" | "crash" | "shotdown" | "abandon";

export const LOSS_TEXT: Record<LossReason, { title: string; detail: string; radio: RadioCommandId; delay: number }> = {
  hostage: { title: "Hostages killed", detail: "You destroyed the vehicle carrying the hostages.", radio: "lost-hostage", delay: 3 },
  extracted: { title: "Hostages extracted", detail: "The convoy reached the helicopter base before you finished the mission.", radio: "lost-extracted", delay: 7 },
  crash: { title: "Aircraft lost", detail: "You crashed the fighter.", radio: "lost-crash", delay: 3.5 },
  shotdown: { title: "Shot down", detail: "Enemy missiles destroyed your fighter.", radio: "lost-crash", delay: 3.5 },
  abandon: { title: "Mission abandoned", detail: "You landed before completing your objectives.", radio: "lost-abandon", delay: 1 },
};

export const mission = {
  stage: "combat" as "combat" | "hunt" | "returning" | "won" | "lost",
  soldiers: 0,
  sites: 0,
  vehicles: 0,
  launchers: 0,
  hull: MISSION.hull,
  // Seconds since taking control.
  time: 0,
  // Seconds the hostage convoy has been driving.
  journey: 0,
  loss: null as LossReason | null,
  lossDetail: "",
  // Seconds since the mission ended.
  endTime: 0,
  // Where the jet went down.
  crashAt: { x: 0, y: 0, z: 0 },
  hitAt: -Infinity,
  pullUp: false,
  // Seconds held on the approach before objectives are done.
  abandon: 0,
  banner: { text: "", at: -Infinity },
  radio: [] as RadioCommandId[],
  helicopterDown: false,
};

const say = (id: RadioCommandId) => mission.radio.push(id);
export const announce = (text: string) => {
  mission.banner = { text, at: performance.now() };
};

export const missionLive = () => inCombat() && mission.stage === "combat";
export const jetDestroyed = () => mission.loss === "crash" || mission.loss === "shotdown";
export const hostageProgress = () => Math.min(1, mission.journey / MISSION.hostageJourney);
export const hostageTimeLeft = () => Math.max(0, MISSION.hostageJourney - mission.journey);

export const hunting = () => mission.stage === "hunt";

// Once the ground targets are down, the helicopter becomes the final target.
const startHunt = () => {
  mission.stage = "hunt";
  mission.abandon = 0;
  combatState.autoFire = false;
  setViewMode("chase");
  announce("FINAL TARGET · DESTROY THE HELICOPTER");
  say("heli-hunt");
};

const completeObjectives = () => {
  mission.helicopterDown = true;
  mission.stage = "returning";
  mission.abandon = 0;
  combatState.autoFire = false;
  setViewMode("chase");
  setReturning();
  announce("OBJECTIVES COMPLETE · RETURN TO BASE");
  say("rtb");
};

// Progress calls along the way to each objective.
const SITE_STEPS: Record<number, RadioCommandId> = { 2: "sites-2" };
const VEHICLE_STEPS: Record<number, RadioCommandId> = { 3: "vehicles-3", 5: "vehicles-5", 8: "vehicles-8" };

const checkObjectives = (kind: "sites" | "vehicles", done: boolean) => {
  const steps = kind === "sites" ? SITE_STEPS : VEHICLE_STEPS;
  const step = steps[mission[kind]];
  // A newer call replaces an older one still waiting for the same objective.
  if (step || done) mission.radio = mission.radio.filter((id) => !id.startsWith(`${kind}-`));
  if (mission.sites >= MISSION.sites && mission.vehicles >= MISSION.vehicles) {
    mission.radio = mission.radio.filter((id) => !/^(sites|vehicles|objective|hostage)-/.test(id));
    startHunt();
  } else if (done) {
    announce(kind === "sites" ? "ENEMY SITES DESTROYED" : "CONVOY OBJECTIVE COMPLETE");
    say(`objective-${kind}`);
  } else if (step) say(step);
};

// Soldiers are only counted for the result screen.
export const recordSoldier = (protectedTarget: boolean) => {
  if (missionLive() && !protectedTarget) mission.soldiers++;
};

export const recordSite = () => {
  if (!missionLive()) return;
  mission.sites++;
  if (mission.sites < MISSION.sites) announce(`SITE DESTROYED · ${MISSION.sites - mission.sites} LEFT`);
  checkObjectives("sites", mission.sites === MISSION.sites);
};

export const recordVehicle = (hostageConvoy: boolean, hostage: boolean) => {
  if (!missionLive()) return;
  if (hostage) return loseMission("hostage");
  if (hostageConvoy) return;
  mission.vehicles++;
  checkObjectives("vehicles", mission.vehicles === MISSION.vehicles);
};

export const recordHelicopter = () => {
  if (!hunting()) return;
  mission.radio = mission.radio.filter((id) => id !== "heli-hunt");
  completeObjectives();
};

export const recordLauncher = () => {
  if (missionLive()) mission.launchers++;
};

const end = () => {
  mission.endTime = 0;
  mission.pullUp = false;
  mission.abandon = 0;
  combatState.autoFire = false;
  setTakeoffStage("ended");
};

export const loseMission = (reason: LossReason, detail?: string) => {
  if (mission.stage === "won" || mission.stage === "lost") return;
  mission.stage = "lost";
  mission.loss = reason;
  mission.lossDetail = detail ?? LOSS_TEXT[reason].detail;
  mission.radio.length = 0;
  say(LOSS_TEXT[reason].radio);
  end();
};

export const winMission = () => {
  if (mission.stage !== "returning") return;
  mission.stage = "won";
  mission.radio.length = 0;
  say("won");
  end();
};

export const damageJet = (at: { x: number; y: number; z: number }) => {
  // Missiles can still hit during the fight for the helicopter base.
  if (!missionLive() && !hunting()) return;
  mission.hull--;
  mission.hitAt = performance.now();
  if (mission.hull <= 0) {
    mission.crashAt = { x: at.x, y: at.y, z: at.z };
    loseMission("shotdown");
  } else say(mission.hull === 1 ? "critical" : "damaged");
};

export const crashJet = (at: { x: number; y: number; z: number }, detail: string) => {
  mission.crashAt = { x: at.x, y: at.y, z: at.z };
  loseMission("crash", detail);
};

export const radioCall = say;

const WARNINGS: [number, RadioCommandId][] = [
  [0.5, "hostage-half"],
  [0.9, "hostage-final"],
];

export const updateMission = (dt: number) => {
  if (!inCombat()) return;
  if (mission.stage === "won" || mission.stage === "lost") {
    mission.endTime += dt;
    return;
  }
  if (!isAirborne()) return;
  mission.time += dt;
  if (mission.stage !== "combat" || mission.time < MISSION.briefingDelay) return;
  const before = hostageProgress();
  mission.journey = Math.min(MISSION.hostageJourney, mission.journey + dt);
  const after = hostageProgress();
  for (const [at, id] of WARNINGS) if (before < at && after >= at) say(id);
  if (after >= 1) {
    setViewMode("chase");
    loseMission("extracted");
  }
};

if (DEBUG_START === "returning" || DEBUG_START === "hunt") {
  mission.sites = MISSION.sites;
  mission.vehicles = MISSION.vehicles;
  if (DEBUG_START === "hunt") startHunt();
  else completeObjectives();
}
