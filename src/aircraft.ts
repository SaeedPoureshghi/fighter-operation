import { useSyncExternalStore } from "react";

export type AircraftId = "f22" | "f18" | "mig29";

// Every jet flies the same; only the model and its fitting points differ.
// Points are fractions of the jet's length: +Z forward, +X left.
export interface Aircraft {
  id: AircraftId | "mirage";
  name: string;
  title: string;
  url: string;
  // Turn that points the model's nose along +Z.
  yaw: number;
  nozzle: [number, number, number];
  // Flat nozzles, as on the F-22.
  flatNozzle: boolean;
  // Height of the gear mounts and the fore-aft positions of nose and main gear.
  gear: { y: number; nose: number; main: number; spread: number };
  tips: [number, number, number];
  // Parts to leave out, such as lowered landing gear.
  hide?: RegExp;
}

const url = (file: string) => `${import.meta.env.BASE_URL}models/${file}`;

export const AIRCRAFT: (Aircraft & { id: AircraftId })[] = [
  { id: "f22", name: "F-22", title: "Raptor", url: url("f-22.glb"), yaw: -Math.PI / 2, nozzle: [0.055, -0.05, -0.39], flatNozzle: true, gear: { y: -0.075, nose: 0.217, main: -0.092, spread: 0.096 }, tips: [0.35, -0.05, -0.2] },
  { id: "f18", name: "F/A-18", title: "Super Hornet", url: url("f-18.glb"), yaw: -Math.PI / 2, nozzle: [0.028, -0.052, -0.445], flatNozzle: false, gear: { y: -0.07, nose: 0.22, main: -0.1, spread: 0.07 }, tips: [0.37, -0.06, -0.15] },
  { id: "mig29", name: "MiG-29", title: "Fulcrum", url: url("mig_29.glb"), yaw: 0, nozzle: [0.058, -0.072, -0.41], flatNozzle: false, gear: { y: -0.06, nose: 0.17, main: -0.12, spread: 0.09 }, tips: [0.32, -0.05, -0.2] },
];

// The enemy fighter. It can't be picked, so it stays out of the list above.
export const MIRAGE: Aircraft = { id: "mirage", name: "Mirage", title: "2000", url: url("mirage-2000.glb"), yaw: -Math.PI / 2, nozzle: [0, -0.05, -0.45], flatNozzle: false, gear: { y: -0.07, nose: 0.2, main: -0.1, spread: 0.07 }, tips: [0.3, -0.05, -0.2], hide: /landingOn/i };

const KEY = "fighterops.aircraft";
const find = (id: string | null) => AIRCRAFT.find((a) => a.id === id);

const load = () => {
  try {
    return find(window.localStorage.getItem(KEY));
  } catch {
    return undefined;
  }
};

let selected = find(new URLSearchParams(window.location.search).get("jet")) ?? load() ?? AIRCRAFT[0];
const listeners = new Set<() => void>();

export const getAircraft = () => selected;
export const selectAircraft = (id: AircraftId) => {
  selected = find(id) ?? AIRCRAFT[0];
  try {
    window.localStorage.setItem(KEY, selected.id);
  } catch {
    // The choice still applies for this session.
  }
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useAircraft = () => useSyncExternalStore(subscribe, getAircraft);
