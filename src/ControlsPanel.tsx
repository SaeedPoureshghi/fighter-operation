import { useEffect, useState, useSyncExternalStore } from "react";
import { CONTROLS, getControlFocus, subscribeControlFocus } from "./controls";
import { useViewMode } from "./viewMode";
import { useGamePhase } from "./gamePhase";
import KeyCaps from "./KeyCaps";

// Shortcut reference docked under the map.
const ControlsPanel = () => {
  const mode = useViewMode();
  const phase = useGamePhase();
  const focus = useSyncExternalStore(subscribeControlFocus, getControlFocus);
  const [open, setOpen] = useState(true);

  // Tuck the list away once the fight starts; H brings it back.
  useEffect(() => {
    if (phase === "combat") setOpen(false);
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyH" && !e.repeat && !e.ctrlKey && !e.metaKey) setOpen((o) => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <aside className={`controls-panel${open ? " open" : ""}`} aria-label="Controls">
      <button
        type="button"
        className="controls-head"
        data-hud-control
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          setOpen((o) => !o);
          e.currentTarget.blur();
        }}
      >
        <span>CONTROLS</span>
        <kbd>H</kbd>
      </button>
      {open &&
        CONTROLS[mode].map((group) => (
          <div key={group.title} className="controls-group">
            <h4>{group.title}</h4>
            {group.items.map((c) => (
              <div key={c.id} className={`controls-row${focus.includes(c.id) ? " focus" : ""}`}>
                <span>{c.label}</span>
                <KeyCaps keys={c.keys} />
              </div>
            ))}
          </div>
        ))}
      {open && (
        <div className="controls-group">
          <div className={`controls-row${focus.includes("view") ? " focus" : ""}`}>
            <span>Switch view</span>
            <KeyCaps keys={["V"]} />
          </div>
          <div className="controls-row">
            <span>World map</span>
            <KeyCaps keys={["TAB"]} />
          </div>
          <div className="controls-row">
            <span>Pause menu</span>
            <KeyCaps keys={["ESC", "P"]} />
          </div>
          <div className="controls-row">
            <span>Mute all</span>
            <KeyCaps keys={["M"]} />
          </div>
        </div>
      )}
    </aside>
  );
};

export default ControlsPanel;
