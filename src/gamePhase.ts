import { useSyncExternalStore } from "react";
import { DEBUG_START } from "./missionConfig";

// "training" is the enemy-free practice stage; "combat" is the real fight.
export type GamePhase = "training" | "combat";

const skipTraining = new URLSearchParams(window.location.search).get("skip") === "training" || !!DEBUG_START;
let phase: GamePhase = skipTraining ? "combat" : "training";
// While a dialog is open the game ignores firing and steering.
let dialogOpen = false;
// The full-screen map pauses the game while it is open.
let mapOpen = false;
let mapOpenedAt = 0;
let pausedTotal = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// "ready": on the runway under the pilot's throttle. "rolling": automatic liftoff.
// "airborne": pilot in control. "landing": autopilot. "ended": mission over.
export type TakeoffStage = "ready" | "rolling" | "airborne" | "landing" | "ended";
let takeoff: TakeoffStage = DEBUG_START ? "airborne" : "ready";
let returning = false;
export const getTakeoffStage = () => takeoff;
export const isAirborne = () => takeoff === "airborne";
// True whenever the pilot isn't flying freely during the mission.
export const inTakeoff = () => phase === "combat" && takeoff !== "airborne";
export const isReturning = () => returning;
export const setReturning = () => {
  returning = true;
  notify();
};
// Dogfights are flown from the cockpit.
let dogfight = false;
export const isDogfight = () => dogfight;
export const setDogfight = (on: boolean) => {
  dogfight = on;
  notify();
};
// The view can only change while the fight is on.
export const viewLocked = () => inTakeoff() || returning || dogfight;

export const getGamePhase = () => phase;
export const inCombat = () => phase === "combat";
let menuOpen = false;
export const isDialogOpen = () => dialogOpen || mapOpen || menuOpen || inTakeoff();
export const isMapOpen = () => mapOpen;
export const isMenuOpen = () => menuOpen;
// The game is paused behind the map or the pause menu.
export const isPaused = () => mapOpen || menuOpen;
// Holds the jet at the beach until the player starts training.
let holding = phase === "training";
export const isHolding = () => holding;
export const releaseHold = () => {
  holding = false;
};

let releasedByGame = false;
const releasePointer = () => {
  if (!document.pointerLockElement) return;
  releasedByGame = true;
  document.exitPointerLock();
};
// True once after the game itself freed the pointer.
export const takePointerRelease = () => {
  const was = releasedByGame;
  releasedByGame = false;
  return was;
};

export const setDialogOpen = (open: boolean) => {
  dialogOpen = open;
  if (open) releasePointer();
};

const markPause = (open: boolean) => {
  if (open) {
    mapOpenedAt = performance.now();
    releasePointer();
  } else {
    pausedTotal += performance.now() - mapOpenedAt;
  }
};

export const setMapOpen = (open: boolean) => {
  if (open === mapOpen || (open && (dialogOpen || menuOpen || inTakeoff()))) return;
  markPause(open);
  mapOpen = open;
  notify();
};

export const setMenuOpen = (open: boolean) => {
  if (open === menuOpen || (open && (mapOpen || (phase === "combat" && takeoff === "ended")))) return;
  markPause(open);
  menuOpen = open;
  notify();
};

// Milliseconds spent paused so far, including the current pause.
export const pausedTime = () => pausedTotal + (isPaused() ? performance.now() - mapOpenedAt : 0);

// A fresh page load is the most reliable full reset.
export const quitToMenu = () => {
  window.location.href = window.location.pathname;
};
export const restartMission = () => {
  window.location.href = `${window.location.pathname}?skip=training`;
};

export const startCombat = () => {
  phase = "combat";
  dialogOpen = false;
  holding = false;
  releasePointer();
  notify();
};

export const setTakeoffStage = (stage: TakeoffStage) => {
  if (stage === takeoff) return;
  takeoff = stage;
  if (stage === "ended") releasePointer();
  notify();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useGamePhase = () => useSyncExternalStore(subscribe, getGamePhase);
export const useTakeoffStage = () => useSyncExternalStore(subscribe, getTakeoffStage);
export const useReturning = () => useSyncExternalStore(subscribe, isReturning);
export const useDogfight = () => useSyncExternalStore(subscribe, isDogfight);
export const useMapOpen = () => useSyncExternalStore(subscribe, isMapOpen);
export const useMenuOpen = () => useSyncExternalStore(subscribe, isMenuOpen);
export const usePaused = () => useSyncExternalStore(subscribe, isPaused);
