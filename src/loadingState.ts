// How far the 3D assets have downloaded, readable by the menu without loading the 3D engine.
import { useSyncExternalStore } from "react";

let state = { active: false, progress: 0 };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const getLoading = () => state;
export const setLoading = (active: boolean, progress: number) => {
  if (active === state.active && progress === state.progress) return;
  state = { active, progress };
  listeners.forEach((l) => l());
};
export const useLoadingActive = () => useSyncExternalStore(subscribe, () => state.active);
