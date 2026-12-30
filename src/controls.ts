import { ViewMode } from "./viewMode";

export interface Control {
  id: string;
  keys: string[];
  label: string;
}

export const CONTROLS: Record<ViewMode, { title: string; items: Control[] }[]> = {
  chase: [
    {
      title: "FLIGHT",
      items: [
        { id: "steer", keys: ["MOUSE"], label: "Steer" },
        { id: "burner", keys: ["SPACE"], label: "Afterburner" },
        { id: "throttle", keys: ["W", "S"], label: "Faster / Brake" },
        { id: "climb", keys: ["R", "F"], label: "Climb / Dive" },
      ],
    },
    {
      title: "MANEUVERS",
      items: [
        { id: "roll", keys: ["Q", "E"], label: "Roll" },
        { id: "loop", keys: ["G"], label: "Loop" },
        { id: "immelmann", keys: ["X"], label: "Reverse (Immelmann)" },
      ],
    },
    {
      title: "WEAPONS",
      items: [
        { id: "fire", keys: ["LMB"], label: "Fire" },
        { id: "weapon", keys: ["1", "2"], label: "Cannon / Missile" },
        { id: "auto", keys: ["A"], label: "Auto fire" },
        { id: "flares", keys: ["C"], label: "Flares" },
      ],
    },
  ],
  aerial: [
    {
      title: "DRONE CAMERA",
      items: [
        { id: "steer", keys: ["MOUSE"], label: "Look around" },
        { id: "move", keys: ["W", "S", "←", "→"], label: "Move" },
        { id: "zoom", keys: ["WHEEL"], label: "Zoom" },
      ],
    },
    {
      title: "WEAPONS",
      items: [
        { id: "fire", keys: ["LMB"], label: "Fire" },
        { id: "weapon", keys: ["1", "2"], label: "Gun / Missile" },
        { id: "auto", keys: ["A"], label: "Auto fire" },
      ],
    },
  ],
};

// Which control the tutorial is currently teaching, highlighted in the panel.
let focus: string[] = [];
const listeners = new Set<() => void>();
export const getControlFocus = () => focus;
export const setControlFocus = (ids: string[]) => {
  focus = ids;
  listeners.forEach((l) => l());
};
export const subscribeControlFocus = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
