import { useSyncExternalStore } from "react";

// Touch play is on for phones and tablets. ?touch=1 or ?touch=0 overrides detection.
const forced = new URLSearchParams(window.location.search).get("touch");
export const IS_TOUCH =
  forced !== null ? forced !== "0" : window.matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0;

if (IS_TOUCH) document.documentElement.classList.add("touch");

// Live state of the on-screen controls.
export const touchInput = {
  // Stick deflection, -1..1, right and down positive.
  x: 0,
  y: 0,
  // Accumulated drag in pixels for the drone camera.
  panX: 0,
  panY: 0,
  // Accumulated zoom factor for the drone camera.
  zoom: 1,
  fire: false,
  firePressed: false,
  brake: false,
  // Counters the training steps watch.
  steered: 0,
  zoomed: 0,
  shots: 0,
};

// On-screen buttons press the same keys the keyboard would.
const held = new Set<string>();
const send = (type: string, code: string) =>
  document.body.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));

export const holdKey = (code: string) => {
  if (held.has(code)) return;
  held.add(code);
  send("keydown", code);
};
export const releaseKey = (code: string) => {
  if (!held.delete(code)) return;
  send("keyup", code);
};
export const tapKey = (code: string) => {
  send("keydown", code);
  send("keyup", code);
};

export const setFire = (on: boolean) => {
  if (on && !touchInput.fire) {
    touchInput.firePressed = true;
    touchInput.shots++;
  }
  touchInput.fire = on;
};

export const zoomBy = (factor: number) => {
  touchInput.zoom *= factor;
  touchInput.zoomed++;
};

export const releaseAll = () => {
  [...held].forEach(releaseKey);
  touchInput.x = touchInput.y = touchInput.panX = touchInput.panY = 0;
  touchInput.zoom = 1;
  touchInput.fire = touchInput.firePressed = touchInput.brake = false;
};

export const buzz = (ms: number) => {
  if (IS_TOUCH) navigator.vibrate?.(ms);
};

// Names of the on-screen controls that stand in for keys.
const TOUCH_LABELS: Record<string, string> = {
  SPACE: "BOOST",
  "1": "GUN",
  "2": "MISSILE",
  V: "DRONE",
  A: "AUTO",
  TAB: "MAP",
  F: "STICK ▼",
  C: "FLARES",
};
export const keyLabel = (key: string) => (IS_TOUCH ? TOUCH_LABELS[key] ?? key : key);
export const touchText = (text: string) => (IS_TOUCH ? text.replace(/(Use|Press) C for flares/, "Tap FLARES") : text);

// Optional tilt steering.
let tilt = false;
const listeners = new Set<() => void>();
export const tiltSupported = () => IS_TOUCH && "DeviceOrientationEvent" in window;
export const isTilting = () => tilt;

export const setTilt = async (on: boolean) => {
  if (on) {
    const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } })
      .DeviceOrientationEvent;
    try {
      if (D?.requestPermission && (await D.requestPermission()) !== "granted") return;
    } catch {
      return;
    }
  }
  tilt = on;
  touchInput.x = touchInput.y = 0;
  listeners.forEach((l) => l());
};
export const useTilt = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    isTilting
  );

// Go fullscreen in landscape where the browser allows it.
export const enterFullscreen = () => {
  if (!IS_TOUCH) return;
  const el = document.documentElement;
  if (!el.requestFullscreen || document.fullscreenElement) return;
  el.requestFullscreen({ navigationUI: "hide" })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.("landscape"))
    .catch(() => undefined);
};
