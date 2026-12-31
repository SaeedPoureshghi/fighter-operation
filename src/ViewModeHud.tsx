import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getControlFocus, subscribeControlFocus } from "./controls";
import "./ViewToggle.css";
import { aerialTelemetry, toggleViewMode, useViewMode } from "./viewMode";
import { combatState } from "./combatState";
import { isDialogOpen, useDogfight, useReturning, viewLocked } from "./gamePhase";

const pad = (value: number, size: number) => String(Math.round(value)).padStart(size, "0");

const HostageMarker = () => {
  const ref = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      const el = ref.current;
      const m = combatState.hostageMarker;
      if (el && labelRef.current) {
        el.style.display = m.visible ? "block" : "none";
        // Pin the marker to the screen edge when the convoy is out of view.
        const limit = 0.88;
        const reach = Math.max(Math.abs(m.x), Math.abs(m.y));
        const k = reach > limit ? limit / reach : 1;
        const x = ((m.x * k + 1) / 2) * window.innerWidth;
        let y = ((1 - m.y * k) / 2) * window.innerHeight;
        const half = labelRef.current.offsetWidth / 2 + 8;
        // A pinned marker moves just above or below the objectives, whichever is nearer.
        const box = k < 1 ? document.querySelector(".mission-hud")?.getBoundingClientRect() : undefined;
        if (box && x - half < box.right && x + half > box.left && y - 44 < box.bottom && y + 18 > box.top) {
          const above = box.top - 18;
          const below = box.bottom + 44;
          y = y - above < below - y ? above : below;
        }
        el.style.transform = `translate(${x}px, ${y}px)`;
        // Keep the label fully on screen near the edges.
        const labelX = Math.min(window.innerWidth - half, Math.max(half, x));
        labelRef.current.style.left = `${labelX - x}px`;
        el.classList.toggle("offscreen", k < 1);
        el.classList.toggle("lost", m.lost);
        el.style.setProperty("--angle", `${Math.atan2(-m.y, m.x)}rad`);
        const label = m.lost ? "HOSTAGES LOST" : "HOSTAGES · HOLD FIRE";
        if (labelRef.current.textContent !== label) labelRef.current.textContent = label;
      }
      frame = window.requestAnimationFrame(update);
    };
    update();
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="hostage-marker" ref={ref}>
      <i />
      <span ref={labelRef} />
    </div>
  );
};

const AerialOverlay = () => {
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const etaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const update = () => {
      const t = aerialTelemetry;
      // One world unit is roughly a tenth of a meter at this scale.
      const heading = ((((-t.heading * 180) / Math.PI) % 360) + 360) % 360;
      if (leftRef.current) {
        leftRef.current.textContent = `ALT ${pad(t.altitude * 3, 5)} FT\nRNG ${pad(t.range / 5, 4)} M`;
      }
      if (rightRef.current) {
        rightRef.current.textContent = `HDG ${pad(heading, 3)}°\nZOOM ${t.zoom.toFixed(1)}X`;
      }
      if (etaRef.current) {
        const eta = combatState.missileEta;
        etaRef.current.textContent = eta > 0 ? `MISSILE INBOUND ${eta.toFixed(1)}S` : "";
      }
    };
    update();
    const timer = window.setInterval(update, 150);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="aerial-overlay" aria-hidden="true">
      <div className="aerial-reticle">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="aerial-mode">WHOT · IR</div>
      <div className="aerial-eta" ref={etaRef} />
      <div className="aerial-readout left" ref={leftRef} />
      <div className="aerial-readout right" ref={rightRef} />
    </div>
  );
};

const ViewModeHud = () => {
  const mode = useViewMode();
  const returning = useReturning();
  const dogfight = useDogfight();
  const focus = useSyncExternalStore(subscribeControlFocus, getControlFocus);
  // The button calls for attention until the player has tried drone view once.
  const [used, setUsed] = useState(false);
  useEffect(() => {
    if (mode === "aerial") setUsed(true);
  }, [mode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "KeyV" && !event.repeat && !event.ctrlKey && !event.metaKey && !isDialogOpen() && !viewLocked()) {
        toggleViewMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("aerial-view", mode === "aerial");
    return () => document.body.classList.remove("aerial-view");
  }, [mode]);

  return (
    <>
      <div className="aerial-overlay" aria-hidden="true">
        <HostageMarker />
      </div>
      {mode === "aerial" && <AerialOverlay />}
      <button
        type="button"
        className={`view-toggle${mode === "aerial" ? " to-fighter" : " to-drone"}${used ? "" : " fresh"}${focus.includes("view") ? " focus" : ""}`}
        data-hud-control
        title="Switch view (V)"
        aria-label={mode === "aerial" ? "Switch to fighter view" : "Switch to drone view"}
        hidden={returning || dogfight}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          if (!viewLocked()) toggleViewMode();
          event.currentTarget.blur();
        }}
      >
        <span className="view-toggle-panel">
          <small>{mode === "aerial" ? "BACK TO COCKPIT" : "THERMAL CAMERA"}</small>
          <strong>{mode === "aerial" ? "FIGHTER VIEW" : "DRONE VIEW"}</strong>
          <span className="view-toggle-modes" aria-hidden="true">
            <i className={mode === "chase" ? "on" : ""} />
            <i className={mode === "aerial" ? "on" : ""} />
          </span>
        </span>
        <span className="view-toggle-lens" aria-hidden="true">
          <svg viewBox="0 0 64 64">
            <circle className="ring" cx="32" cy="32" r="29" />
            <circle className="sweep" cx="32" cy="32" r="25" />
            {mode === "aerial" ? (
              <path className="icon" d="M32 14l3 9 2 9 13 9v3l-12-1 4 6v3l-8-2-2 3-2-3-8 2v-3l4-6-12 1v-3l13-9 2-9z" />
            ) : (
              <g className="drone">
                <path d="M22 22L42 42M42 22L22 42" />
                <circle cx="22" cy="22" r="6" />
                <circle cx="42" cy="22" r="6" />
                <circle cx="22" cy="42" r="6" />
                <circle cx="42" cy="42" r="6" />
                <rect x="27" y="27" width="10" height="10" rx="2" />
              </g>
            )}
          </svg>
          <kbd>V</kbd>
        </span>
      </button>
    </>
  );
};

export default ViewModeHud;
