import { useSyncExternalStore } from "react";

// "aerial" is the high-altitude thermal camera; "chase" is the original drone view.
export type ViewMode = "aerial" | "chase";

// Training starts in the fighter.
let mode: ViewMode =
  new URLSearchParams(window.location.search).get("view") === "aerial" ? "aerial" : "chase";
const listeners = new Set<() => void>();

export const getViewMode = () => mode;
export const isAerial = () => mode === "aerial";

export const setViewMode = (next: ViewMode) => {
  if (next === mode) return;
  mode = next;
  listeners.forEach((listener) => listener());
};

export const toggleViewMode = () => setViewMode(mode === "aerial" ? "chase" : "aerial");

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useViewMode = () => useSyncExternalStore(subscribe, getViewMode);

// Live readouts for the aerial overlay.
export const aerialTelemetry = { altitude: 0, range: 0, zoom: 1, heading: 0, x: 0, z: 0 };
