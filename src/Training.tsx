import { useCallback, useEffect, useRef, useState } from "react";
import KeyCaps from "./KeyCaps";
import { IS_TOUCH, tapKey, touchInput } from "./touch";
import { setControlFocus } from "./controls";
import { isPaused, releaseHold, setDialogOpen, startCombat, usePaused } from "./gamePhase";
import { ViewMode, getViewMode, setViewMode } from "./viewMode";
import { combatState } from "./combatState";
import { fighterFrame } from "./fighterFrame";
import { playSeekerSound } from "./soundEffects";

interface Input {
  mouse: number;
  wheel: number;
  fired: number;
  keys: Set<string>;
}

interface Step {
  mode: ViewMode;
  title: string;
  text: string;
  keys: string[];
  focus: string[];
  done: (input: Input) => boolean;
}

const pressed = (input: Input, ...codes: string[]) => codes.some((c) => input.keys.has(c));

const KEY_STEPS: Step[] = [
  { mode: "chase", title: "Steer the jet", text: "Move the mouse. The jet banks and follows your aim.", keys: ["MOUSE"], focus: ["steer"], done: (i) => i.mouse > 500 },
  { mode: "chase", title: "Afterburner", text: "Hold SPACE to light the afterburners.", keys: ["SPACE"], focus: ["burner"], done: () => fighterFrame.burner > 0.9 },
  { mode: "chase", title: "Throttle", text: "Press W to speed up or S to brake into a tighter turn.", keys: ["W", "S"], focus: ["throttle"], done: (i) => pressed(i, "KeyW", "KeyS") },
  { mode: "chase", title: "Roll", text: "Press Q or E to roll the jet.", keys: ["Q", "E"], focus: ["roll"], done: (i) => pressed(i, "KeyQ", "KeyE") },
  { mode: "chase", title: "Aerobatics", text: "Press G for a loop or X to reverse direction.", keys: ["G", "X"], focus: ["loop", "immelmann"], done: (i) => pressed(i, "KeyG", "KeyX") },
  { mode: "chase", title: "Cannon", text: "Hold left click to fire the cannon.", keys: ["LMB"], focus: ["fire"], done: (i) => i.fired > 0 && combatState.weapon === "gun" },
  { mode: "chase", title: "Missile", text: "Press 2 to select missiles, then left click to launch.", keys: ["2", "LMB"], focus: ["weapon", "fire"], done: () => combatState.rocketFill < 1 },
  { mode: "chase", title: "Flares", text: "Press C to drop flares. They decoy enemy missiles.", keys: ["C"], focus: ["flares"], done: (i) => pressed(i, "KeyC") },
  { mode: "chase", title: "Drone view", text: "Press V to switch to the high-altitude drone camera.", keys: ["V"], focus: ["view"], done: () => getViewMode() === "aerial" },
  { mode: "aerial", title: "Look around", text: "Move the mouse to scan the ground.", keys: ["MOUSE"], focus: ["steer"], done: (i) => i.mouse > 400 },
  { mode: "aerial", title: "Zoom", text: "Scroll the mouse wheel to zoom in and out.", keys: ["WHEEL"], focus: ["zoom"], done: (i) => i.wheel >= 2 },
  { mode: "aerial", title: "Drone weapons", text: "Left click to fire from the drone.", keys: ["LMB"], focus: ["fire"], done: (i) => i.fired > 0 },
  { mode: "aerial", title: "Back to the jet", text: "Press V to return to fighter view.", keys: ["V"], focus: ["view"], done: () => getViewMode() === "chase" },
];

// The same lessons worded for the on-screen controls.
const TOUCH_TEXT: Record<string, string> = {
  "Steer the jet": "Drag your thumb on the left side of the screen to steer.",
  Afterburner: "Hold BOOST to light the afterburners.",
  Throttle: "Hold BRAKE to slow down for a tighter turn.",
  Roll: "Tap a ROLL button to roll the jet.",
  Aerobatics: "Tap LOOP for a loop or REVERSE to turn around.",
  Cannon: "Hold FIRE to shoot the cannon.",
  Missile: "Tap MISSILE, then tap LAUNCH.",
  Flares: "Tap FLARES. They decoy enemy missiles.",
  "Drone view": "Tap the drone button to switch to the drone camera.",
  "Look around": "Drag one finger across the screen to scan the ground.",
  Zoom: "Pinch with two fingers, or tap + and −.",
  "Drone weapons": "Hold FIRE to shoot from the drone.",
  "Back to the jet": "Tap the jet button to return to fighter view.",
};
const STEPS = IS_TOUCH ? KEY_STEPS.map((s) => ({ ...s, text: TOUCH_TEXT[s.title] ?? s.text })) : KEY_STEPS;

const FREE_PRACTICE_MS = 12000;
const RETRY_MS = 30000;
const STEP_PAUSE_MS = 1300;

type Stage = "intro" | "steps" | "practice" | "ask";

const freshInput = (): Input => ({ mouse: 0, wheel: 0, fired: 0, keys: new Set() });

const Training = ({ onFight }: { onFight: () => void }) => {
  const [stage, setStage] = useState<Stage>("intro");
  const [index, setIndex] = useState(0);
  const [cleared, setCleared] = useState(false);
  const [practiceMs, setPracticeMs] = useState(FREE_PRACTICE_MS);
  const input = useRef<Input>(freshInput());

  useEffect(() => {
    setDialogOpen(stage === "intro" || stage === "ask");
  }, [stage]);
  useEffect(
    () => () => {
      setDialogOpen(false);
      setControlFocus([]);
    },
    []
  );

  const begin = useCallback(() => {
    releaseHold();
    setViewMode("chase");
    setIndex(0);
    setStage("steps");
  }, []);
  const ask = useCallback(() => setStage("ask"), []);
  const practice = useCallback((ms: number) => {
    releaseHold();
    setPracticeMs(ms);
    setStage("practice");
  }, []);
  const fight = useCallback(() => {
    combatState.autoFire = false;
    combatState.weapon = "gun";
    combatState.rocketReadyAt = 0;
    onFight();
    startCombat();
  }, [onFight]);

  // Track what the player tries.
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (isPaused()) return;
      input.current.mouse += Math.min(100, Math.abs(e.movementX) + Math.abs(e.movementY));
    };
    const onWheel = () => {
      if (!isPaused()) input.current.wheel++;
    };
    const onDown = (e: MouseEvent) => {
      if (!isPaused() && e.button === 0 && e.target instanceof HTMLCanvasElement) input.current.fired++;
    };
    const onKey = (e: KeyboardEvent) => input.current.keys.add(e.code);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // Keyboard answers for each stage.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const enter = e.code === "Enter" || e.code === "NumpadEnter";
      if (stage === "intro" && enter) begin();
      else if (stage === "intro" && e.code === "KeyK") ask();
      else if (stage === "steps" && e.code === "KeyN") {
        if (index + 1 < STEPS.length) setIndex(index + 1);
        else practice(FREE_PRACTICE_MS);
      } else if (stage === "steps" && e.code === "KeyK") ask();
      else if (stage === "practice" && enter) ask();
      else if (stage === "ask" && (enter || e.code === "KeyY")) fight();
      else if (stage === "ask" && e.code === "KeyN") practice(RETRY_MS);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stage, index, begin, ask, practice, fight]);

  useEffect(() => {
    if (stage !== "steps") {
      setControlFocus([]);
      return;
    }
    const step = STEPS[index];
    setViewMode(step.mode);
    setControlFocus(step.focus);
    setCleared(false);
    input.current = freshInput();
    touchInput.steered = touchInput.zoomed = touchInput.shots = 0;
    if (step.title === "Cannon" || step.title === "Drone weapons") combatState.weapon = "gun";
    if (step.title === "Missile") combatState.rocketReadyAt = 0;
    combatState.autoFire = false;

    let next = 0;
    const timer = window.setInterval(() => {
      if (IS_TOUCH) {
        const i = input.current;
        i.mouse += touchInput.steered;
        i.wheel += touchInput.zoomed;
        i.fired += touchInput.shots;
        touchInput.steered = touchInput.zoomed = touchInput.shots = 0;
        if (touchInput.brake) i.keys.add("KeyS");
        if (Math.hypot(touchInput.x, touchInput.y) > 0.3) i.mouse += 60;
      }
      if (next || !step.done(input.current)) return;
      setCleared(true);
      playSeekerSound();
      next = window.setTimeout(() => {
        if (index + 1 < STEPS.length) setIndex(index + 1);
        else practice(FREE_PRACTICE_MS);
      }, STEP_PAUSE_MS);
    }, 100);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(next);
    };
  }, [stage, index, practice]);

  const mapOpen = usePaused();
  useEffect(() => {
    if (stage !== "practice" || mapOpen) return;
    const timer = window.setTimeout(ask, practiceMs);
    return () => window.clearTimeout(timer);
  }, [stage, practiceMs, ask, mapOpen]);

  if (stage === "intro") {
    return (
      <div className="training-modal" data-hud-control role="dialog" aria-labelledby="training-title">
        <div className="training-card">
          <div className="training-kicker">FLIGHT SCHOOL</div>
          <h2 id="training-title">Let's learn how to play</h2>
          <p>
            We'll walk through the controls step by step, first in the fighter and then in drone view. There are no
            enemies here, so take your time.
          </p>
          <div className="training-actions">
            <button type="button" className="primary" onClick={begin}>
              Start training <kbd>ENTER</kbd>
            </button>
            <button type="button" onClick={ask}>
              Skip <kbd>K</kbd>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (stage === "ask") {
    return (
      <div className="training-modal" data-hud-control role="dialog" aria-labelledby="training-title">
        <div className="training-card">
          <div className="training-kicker">TRAINING COMPLETE</div>
          <h2 id="training-title">Are you ready to fight?</h2>
          <p>Enemy convoys, soldiers and missile launchers are waiting in the combat zone.</p>
          <div className="training-actions">
            <button type="button" className="primary danger" onClick={fight}>
              Yes, fight! <kbd>Y</kbd>
            </button>
            <button type="button" onClick={() => practice(RETRY_MS)}>
              Keep practicing <kbd>N</kbd>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (stage === "practice") {
    return (
      <div className="training-step" role="status">
        <div className="training-kicker">FREE PRACTICE</div>
        <h3>Try out everything you learned</h3>
        <p>Fly around and experiment with the controls.</p>
        <div className="training-foot">
          {IS_TOUCH ? (
            <button type="button" onClick={() => tapKey("Enter")}>I'm ready</button>
          ) : (
            <span>
              <kbd>ENTER</kbd> I'm ready
            </span>
          )}
        </div>
      </div>
    );
  }

  const step = STEPS[index];
  return (
    <div className={`training-step${cleared ? " cleared" : ""}`} role="status">
      <div className="training-kicker">
        {step.mode === "chase" ? "FIGHTER" : "DRONE"} TRAINING · {index + 1}/{STEPS.length}
      </div>
      <div className="training-progress">
        <div style={{ transform: `scaleX(${(index + (cleared ? 1 : 0)) / STEPS.length})` }} />
      </div>
      <h3>{cleared ? "✓ Nice work" : step.title}</h3>
      <p>{step.text}</p>
      {!IS_TOUCH && (
        <div className="training-keys">
          <KeyCaps keys={step.keys} />
        </div>
      )}
      {IS_TOUCH ? (
        <div className="training-foot">
          <button type="button" onClick={() => tapKey("KeyN")}>Next</button>
          <button type="button" onClick={() => tapKey("KeyK")}>Skip training</button>
        </div>
      ) : (
      <div className="training-foot">
        <span>
          <kbd>N</kbd> Next step
        </span>
        <span>
          <kbd>K</kbd> Skip training
        </span>
      </div>
      )}
    </div>
  );
};

export default Training;
