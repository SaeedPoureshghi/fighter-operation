import { PointerEvent, ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { buzz, holdKey, releaseAll, releaseKey, setFire, tapKey, touchInput, useTilt, zoomBy } from "./touch";
import { useViewMode } from "./viewMode";
import { useGamePhase, usePaused, useReturning, useTakeoffStage } from "./gamePhase";
import { getControlFocus, subscribeControlFocus } from "./controls";
import { ROCKET_COOLDOWN_MS, combatState } from "./combatState";
import { FLARE_COOLDOWN, threat } from "./airDefense";

const STICK_RADIUS = 52;
const DEAD = 0.12;
const shape = (v: number) => (Math.abs(v) < DEAD ? 0 : (Math.sign(v) * (Math.abs(v) - DEAD)) / (1 - DEAD));
const capture = (e: PointerEvent<HTMLElement>) => {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    // The pointer may already be gone.
  }
};

interface BtnProps {
  className?: string;
  label: string;
  focus?: boolean;
  on?: boolean;
  press: () => void;
  release?: () => void;
  children: ReactNode;
}

// Fires on touch-down so several buttons work at once.
const Btn = ({ className = "", label, focus, on, press, release, children }: BtnProps) => {
  const [down, setDown] = useState(false);
  const held = useRef(false);
  const releaseRef = useRef(release);
  releaseRef.current = release;
  const up = () => {
    if (!held.current) return;
    held.current = false;
    setDown(false);
    releaseRef.current?.();
  };
  useEffect(() => () => {
    if (held.current) releaseRef.current?.();
  }, []);
  return (
    <button
      type="button"
      aria-label={label}
      className={`tc-btn ${className}${down ? " down" : ""}${on ? " on" : ""}${focus ? " focus" : ""}`}
      onPointerDown={(e) => {
        e.preventDefault();
        capture(e);
        held.current = true;
        setDown(true);
        buzz(8);
        press();
      }}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
};

const Stick = ({ focus }: { focus: boolean }) => {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const st = useRef({ id: -1, x: 0, y: 0 });

  const move = (e: PointerEvent) => {
    const s = st.current;
    if (e.pointerId !== s.id) return;
    let dx = e.clientX - s.x;
    let dy = e.clientY - s.y;
    const d = Math.hypot(dx, dy);
    if (d > STICK_RADIUS) {
      dx *= STICK_RADIUS / d;
      dy *= STICK_RADIUS / d;
    }
    touchInput.x = shape(dx / STICK_RADIUS);
    touchInput.y = shape(dy / STICK_RADIUS);
    touchInput.steered += Math.hypot(touchInput.x, touchInput.y) * 12;
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId !== st.current.id) return;
    st.current.id = -1;
    touchInput.x = touchInput.y = 0;
    base.current?.classList.remove("active");
    base.current?.removeAttribute("style");
    if (knob.current) knob.current.style.transform = "";
  };
  useEffect(() => () => {
    touchInput.x = touchInput.y = 0;
  }, []);

  return (
    <div
      className="tc-stick-zone"
      onPointerDown={(e) => {
        if (st.current.id !== -1) return;
        capture(e);
        st.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        const b = base.current!;
        const r = e.currentTarget.getBoundingClientRect();
        b.classList.add("active");
        b.style.left = `${e.clientX - r.left}px`;
        b.style.top = `${e.clientY - r.top}px`;
        b.style.bottom = "auto";
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <div ref={base} className={`tc-stick${focus ? " focus" : ""}`}>
        <div ref={knob} />
      </div>
    </div>
  );
};

// One finger drags the drone camera, two fingers pinch to zoom.
const PanZone = () => {
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const end = (e: PointerEvent) => pts.current.delete(e.pointerId);
  return (
    <div
      className="tc-pan-zone"
      onPointerDown={(e) => {
        capture(e);
        pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }}
      onPointerMove={(e) => {
        const p = pts.current.get(e.pointerId);
        if (!p) return;
        if (pts.current.size === 1) {
          touchInput.panX += e.clientX - p.x;
          touchInput.panY += e.clientY - p.y;
          touchInput.steered += (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y)) * 3;
        } else {
          const o = [...pts.current.entries()].find(([id]) => id !== e.pointerId)![1];
          const a = Math.hypot(p.x - o.x, p.y - o.y);
          const b = Math.hypot(e.clientX - o.x, e.clientY - o.y);
          if (a > 10 && b > 10) zoomBy(b / a);
        }
        p.x = e.clientX;
        p.y = e.clientY;
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );
};

const useTiltSteering = (enabled: boolean) => {
  useEffect(() => {
    if (!enabled) return;
    let zero: number | null = null;
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      const angle = screen.orientation?.angle ?? (window.orientation as number) ?? 0;
      const b = (e.beta * Math.PI) / 180;
      const g = (e.gamma * Math.PI) / 180;
      // Gravity in device space, then rotated into screen space.
      const gx = Math.sin(g) * Math.cos(b);
      const gy = -Math.sin(b);
      const gz = -Math.cos(g) * Math.cos(b);
      const a = (angle * Math.PI) / 180;
      const right = gx * Math.cos(a) - gy * Math.sin(a);
      const up = gx * Math.sin(a) + gy * Math.cos(a);
      const roll = Math.atan2(right, Math.hypot(up, gz));
      const pitch = Math.atan2(up, -gz);
      if (zero === null) zero = pitch;
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      touchInput.x = shape(clamp(roll / 0.45));
      touchInput.y = shape(clamp((zero - pitch) / 0.4));
      touchInput.steered += Math.hypot(touchInput.x, touchInput.y) * 6;
    };
    window.addEventListener("deviceorientation", onTilt);
    return () => {
      window.removeEventListener("deviceorientation", onTilt);
      touchInput.x = touchInput.y = 0;
    };
  }, [enabled]);
};

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

const GUN_ICON = "M3 10.5h10.5l1.5-2.2h3v2.2h3v3h-3l-1.1 2.3h-5.6l-.8 3h-3l.8-3H3v-2.3h2.2v-.7H3z";
const MISSILE_ICON = "M11.2 2l3 5.3v8.2l2.3 3v2.3H7.5v-2.3l2.3-3V7.3z";

const TouchControls = () => {
  const aerial = useViewMode() === "aerial";
  const combat = useGamePhase() === "combat";
  const stage = useTakeoffStage();
  const paused = usePaused();
  const returning = useReturning();
  const tilt = useTilt();
  const focus = useSyncExternalStore(subscribeControlFocus, getControlFocus);
  const [moves, setMoves] = useState(false);
  const [hud, setHud] = useState({ missile: false, auto: false, alert: false, reload: 0, flare: 0 });

  const flying = !paused && (!combat || stage === "airborne");
  const onRunway = !paused && combat && stage === "ready";
  useTiltSteering(tilt && flying && !aerial);

  useEffect(() => {
    const t = window.setInterval(() => {
      const next = {
        missile: combatState.weapon === "rocket",
        auto: combatState.autoFire,
        alert: threat.phase === "inbound",
        reload: Math.ceil((1 - combatState.rocketFill) * (ROCKET_COOLDOWN_MS / 1000)),
        flare: Math.ceil((1 - threat.flareFill) * FLARE_COOLDOWN),
      };
      setHud((h) => ((Object.keys(next) as (keyof typeof next)[]).every((k) => h[k] === next[k]) ? h : next));
    }, 120);
    const hide = () => releaseAll();
    window.addEventListener("blur", hide);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("blur", hide);
      releaseAll();
    };
  }, []);
  useEffect(() => {
    if (paused) releaseAll();
  }, [paused]);

  const has = (...ids: string[]) => ids.some((id) => focus.includes(id));
  const showMoves = moves || has("roll", "loop");
  const move = (code: string) => {
    tapKey(code);
    setMoves(false);
  };

  if (onRunway) {
    return (
      <div className="touch-controls" data-hud-control>
        <Btn className="tc-throttle" label="Hold to throttle up" press={() => holdKey("Space")} release={() => releaseKey("Space")}>
          <Icon d="M12 3l7 9h-4v9H9v-9H5z" />
          <span>HOLD</span>
        </Btn>
      </div>
    );
  }
  if (!flying) return null;

  return (
    <div className={`touch-controls ${aerial ? "aerial" : "chase"}`} data-hud-control>
      {aerial ? <PanZone /> : !tilt && <Stick focus={has("steer")} />}

      {aerial && (
        <div className="tc-zoom">
          <Btn label="Zoom in" focus={has("zoom")} press={() => zoomBy(1.4)}>+</Btn>
          <Btn label="Zoom out" focus={has("zoom")} press={() => zoomBy(1 / 1.4)}>−</Btn>
        </div>
      )}

      <div className="tc-actions">
        {!returning && (
          <>
            <Btn className={`tc-fire${hud.missile ? " missile" : ""}${hud.missile && hud.reload ? " cooling" : ""}`} label="Fire" focus={has("fire")} press={() => setFire(true)} release={() => setFire(false)}>
              <Icon d="M12 2v5M12 17v5M2 12h5M17 12h5M12 7a5 5 0 100 10 5 5 0 000-10z" />
              <span>{!hud.missile ? "GUN FIRE" : hud.reload ? `WAIT ${hud.reload}` : "LAUNCH"}</span>
            </Btn>
            <Btn className="tc-weapon" label="Switch weapon" focus={has("weapon")} press={() => tapKey(combatState.weapon === "gun" ? "Digit2" : "Digit1")}>
              <Icon d={hud.missile ? GUN_ICON : MISSILE_ICON} />
              <span>{hud.missile ? "GUN" : hud.reload ? `${hud.reload}s` : "MISSILE"}</span>
            </Btn>
            <Btn className="tc-auto" label="Auto fire" on={hud.auto} press={() => tapKey("KeyA")}>AUTO</Btn>
          </>
        )}
        {!aerial && (
          <>
            <Btn className="tc-boost" label="Afterburner" focus={has("burner")} press={() => holdKey("Space")} release={() => releaseKey("Space")}>BOOST</Btn>
            <Btn className="tc-brake" label="Brake" focus={has("throttle")} press={() => (touchInput.brake = true)} release={() => (touchInput.brake = false)}>BRAKE</Btn>
            {!returning && (
              <Btn className={`tc-flares${hud.alert ? " alert" : ""}`} label="Flares" focus={has("flares")} press={() => tapKey("KeyC")}>{hud.flare ? `${hud.flare}s` : "FLARES"}</Btn>
            )}
            <Btn className="tc-moves" label="Maneuvers" on={showMoves} focus={has("roll", "loop")} press={() => setMoves((m) => !m)}>MOVES</Btn>
            {showMoves && (
              <div className="tc-move-list">
                <Btn label="Roll left" focus={has("roll")} press={() => move("KeyQ")}>⟲ ROLL</Btn>
                <Btn label="Roll right" focus={has("roll")} press={() => move("KeyE")}>ROLL ⟳</Btn>
                <Btn label="Loop" focus={has("loop")} press={() => move("KeyG")}>LOOP</Btn>
                <Btn label="Reverse" focus={has("immelmann")} press={() => move("KeyX")}>REVERSE</Btn>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default TouchControls;
