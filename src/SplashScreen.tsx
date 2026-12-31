import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import "./SplashScreen.css";
import { startIntroMusic } from "./introMusic";
import { getLoading, useLoadingActive } from "./loadingState";
import { getSoundSettings } from "./soundEffects";
import { AIRCRAFT, getAircraft, selectAircraft, useAircraft } from "./aircraft";
import { DEBUG_START } from "./missionConfig";
import { IS_TOUCH, enterFullscreen } from "./touch";

// The jet needs the 3D engine, so it arrives after the menu is already on screen.
const fighterModule = import("./SplashFighter");
const SplashFighter = lazy(() => fighterModule);

// Debug starts skip the aircraft picker.
const PICK = !DEBUG_START;

const MIN_VISIBLE_MS = 6000;
// Extra time on screen when the player unblocks audio late, so the music is heard.
const LATE_MUSIC_MS = 4000;
// Time the fighter stays on screen if the model arrives late.
const FIGHTER_VISIBLE_MS = 5000;
const MUSIC_FADE_SECONDS = 3;
const MAX_VISIBLE_MS = 45000;
const FADE_MS = 700;

const TIPS = [
  "Move the mouse to steer. Click to lock the cursor.",
  "Q and E roll. G loops. X reverses with an Immelmann.",
  "Hold left click to fire. Press 1 or 2 to switch weapons.",
  "Press A to toggle automatic gun fire.",
  "Press C to deploy flares against incoming missiles.",
  "Missiles destroy every target inside the blast.",
  "R and F change altitude. Hold SPACE for afterburner.",
];

const STAGES = [
  [0, "Establishing uplink"],
  [30, "Loading terrain data"],
  [60, "Calibrating targeting"],
  [85, "Arming weapons"],
  [100, "Systems online"],
] as const;

const contours = Array.from({ length: 9 }, (_, i) => {
  const points: string[] = [];
  for (let a = 0; a <= 64; a++) {
    const t = (a / 64) * Math.PI * 2;
    const r = 60 + i * 46 + Math.sin(t * 3 + i * 0.5) * (14 + i * 4) + Math.cos(t * 5 - i) * 8;
    points.push(`${(Math.cos(t) * r * 1.3).toFixed(1)},${(Math.sin(t) * r).toFixed(1)}`);
  }
  return `M${points.join("L")}Z`;
});


const Emblem = () => (
  <svg className="splash-emblem" viewBox="-100 -100 200 200" aria-hidden="true">
    <g className="splash-ring" fill="none" stroke="currentColor">
      <circle r="92" strokeWidth="1" strokeDasharray="2 8" opacity="0.6" />
      <path d="M0-92A92 92 0 0 1 92 0M0 92A92 92 0 0 1-92 0" strokeWidth="3" />
    </g>
    <g stroke="currentColor" strokeWidth="2">
      <path d="M0-100v16M0 84v16M-100 0h16M84 0h16" />
    </g>
    <path
      d="M0-72L9-48L14-24L58 14V24L24 30L40 50V62L14 56L8 62H-8L-14 56L-40 62V50L-24 30L-58 24V14L-14-24L-9-48Z"
      fill="currentColor"
    />
    <path d="M0-50L5-36L4-22H-4L-5-36Z" className="splash-accent-fill" />
    <path d="M-12-10V40M12-10V40M-20 6L-44 18M20 6L44 18" stroke="#0b0d0f" strokeWidth="3" />
    <path d="M-10 66H-3L-6.5 80ZM10 66H3L6.5 80Z" className="splash-accent-fill" />
  </svg>
);

interface SplashScreenProps {
  ready: boolean;
  onDone: () => void;
}

const SplashScreen = ({ ready, onDone }: SplashScreenProps) => {
  const [progress, setProgress] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // The layout makes room for the fighter up front so the title doesn't jump.
  const [fighter, setFighter] = useState<"loading" | "ready" | "failed">("loading");
  const dropFighter = useCallback(() => setFighter("failed"), []);
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const [musicBlocked, setMusicBlocked] = useState(false);
  const holdUntil = useRef(0);
  const showFighter = useCallback(() => {
    holdUntil.current = Math.max(holdUntil.current, performance.now() + FIGHTER_VISIBLE_MS);
    setFighter("ready");
  }, []);
  const aircraft = useAircraft();
  const [loaded, setLoaded] = useState(false);
  // Picking another jet downloads it, and the mission waits for that.
  const fetching = useLoadingActive();
  const canStart = loaded && !fetching;
  const keyHandler = useRef<((e: KeyboardEvent) => void) | null>(null);
  useEffect(() => {
    // Registered before the music unlock, which swallows key presses.
    const onKey = (e: KeyboardEvent) => keyHandler.current?.(e);
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const stopMusic = useRef<(fade: number) => void>(() => undefined);

  useEffect(() => {
    const { drone, effects, radio } = getSoundSettings();
    if (!drone && !effects && !radio) return;

    let wasBlocked = false;
    const music = startIntroMusic(() => {
      if (wasBlocked) holdUntil.current = Math.max(holdUntil.current, performance.now() + LATE_MUSIC_MS);
      wasBlocked = false;
      setMusicBlocked(false);
    });
    stopMusic.current = music.stop;
    const hintTimer = window.setTimeout(() => {
      wasBlocked = music.isBlocked();
      setMusicBlocked(wasBlocked);
    }, 800);

    const unlock = (event: Event) => {
      // Keep the key that starts the music from reaching the game.
      event.stopPropagation();
      music.resume();
    };
    const events = ["pointerdown", "pointerup", "keydown", "touchend"];
    events.forEach((name) => window.addEventListener(name, unlock, true));

    return () => {
      window.clearTimeout(hintTimer);
      events.forEach((name) => window.removeEventListener(name, unlock, true));
      music.stop(0);
    };
  }, []);

  useEffect(() => {
    const start = performance.now();
    let shown = 0;
    let frame = 0;
    let last = start;

    const tick = (now: number) => {
      const elapsed = now - start;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const done =
        (readyRef.current && (PICK || (elapsed >= MIN_VISIBLE_MS && now >= holdUntil.current))) ||
        elapsed >= MAX_VISIBLE_MS;

      // Creep forward while loading, then run to 100 once the game is ready.
      const { progress: loaded, active } = getLoading();
      const timed = Math.min(1, elapsed / MIN_VISIBLE_MS);
      const assets = active ? loaded / 100 : readyRef.current ? 1 : 0.5;
      const target = done ? 100 : Math.min(92, timed * 60 + assets * 25 + elapsed / 1000);

      shown = Math.max(shown, shown + (target - shown) * (1 - Math.exp(-(done ? 10 : 4) * dt)));
      if (done && shown > 99) {
        setProgress(100);
        if (PICK) setLoaded(true);
        else setLeaving(true);
        return;
      }
      setProgress(Math.floor(shown));
      frame = window.requestAnimationFrame(tick);
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!PICK || leaving) return;
    const onKey = (e: KeyboardEvent) => {
      const i = AIRCRAFT.indexOf(getAircraft());
      const n = AIRCRAFT.length;
      if (e.code === "ArrowRight" || e.code === "KeyD") selectAircraft(AIRCRAFT[(i + 1) % n].id);
      else if (e.code === "ArrowLeft" || e.code === "KeyA") selectAircraft(AIRCRAFT[(i + n - 1) % n].id);
      else if (/^Digit[1-3]$/.test(e.code)) selectAircraft(AIRCRAFT[Number(e.code[5]) - 1].id);
      else if ((e.code === "Enter" || e.code === "NumpadEnter") && canStart && !e.repeat) setLeaving(true);
      else return;
      e.preventDefault();
    };
    keyHandler.current = onKey;
    return () => {
      keyHandler.current = null;
    };
  }, [canStart, loaded, leaving]);

  useEffect(() => {
    if (!leaving) return;
    stopMusic.current(MUSIC_FADE_SECONDS);
    const timer = window.setTimeout(onDone, FADE_MS + 300);
    return () => window.clearTimeout(timer);
  }, [leaving, onDone]);

  const stage = [...STAGES].reverse().find(([at]) => progress >= at)?.[1];

  return (
    <div
      className={`splash${leaving ? " leaving" : ""}${fighter === "failed" ? "" : " with-fighter"}${
        fighter === "ready" ? " fighter-ready" : ""
      }`}
      data-hud-control
      role={PICK ? "dialog" : "status"}
      aria-label={PICK ? "Choose your fighter" : "Loading Fighter Operation"}
    >
      <svg className="splash-contours" viewBox="-600 -450 1200 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <g transform="translate(-320 120)">
          {contours.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g transform="translate(420 -220) scale(0.7) rotate(120)">
          {contours.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </svg>
      <div className="splash-grid" />
      <div className="splash-radar" />
      <div className="splash-vignette" />
      <Suspense fallback={null}>
        <SplashFighter onReady={showFighter} onError={dropFighter} />
      </Suspense>

      <div className="splash-frame" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>

      <div className="splash-meta top-left" aria-hidden="true">
        <span className="splash-live" /> AIR LINK
      </div>
      <div className="splash-meta top-right" aria-hidden="true">
        SECTOR 07 · DESERT OPS
      </div>

      <div className="splash-center">
        <Emblem />
        <h1 className="splash-title">
          FIGHTER <span>OPERATION</span>
        </h1>
        <div className="splash-tagline">
          <b />
          {aircraft.name} {aircraft.title} Mission
          <b />
        </div>
      </div>

      <div className={`splash-footer${PICK ? " picking" : ""}`}>
        {PICK && (
          <div className="splash-picker">
            <div className="splash-picker-label">Choose your fighter</div>
            <div className="splash-choices" role="radiogroup" aria-label="Fighter">
              {AIRCRAFT.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={a.id === aircraft.id}
                  className={a.id === aircraft.id ? "on" : ""}
                  onClick={() => selectAircraft(a.id)}
                >
                  <strong>{a.name}</strong>
                  <span>{a.title}</span>
                </button>
              ))}
            </div>
            <button type="button" className="splash-start" disabled={!canStart} onClick={() => {
                enterFullscreen();
                setLeaving(true);
              }}>
              {canStart ? (
                <>
                  Start <kbd>Enter</kbd>
                </>
              ) : (
                loaded ? "Loading jet…" : `Loading ${progress}%`
              )}
            </button>
          </div>
        )}
        {!loaded && (
          <>
            <div className="splash-status">
              <span>{stage}</span>
              <span>{String(progress).padStart(3, "0")}%</span>
            </div>
            <div className="splash-bar">
              <div style={{ transform: `scaleX(${progress / 100})` }} />
            </div>
          </>
        )}
        <div className="splash-tip">{IS_TOUCH ? "Tap a fighter, then Start · Play in landscape" : PICK ? "← → to choose · Enter to start" : tip}</div>
        {musicBlocked && !leaving && <div className="splash-sound">{IS_TOUCH ? "Tap for sound" : "Click or press a key for sound"}</div>}
      </div>
    </div>
  );
};

export default SplashScreen;
