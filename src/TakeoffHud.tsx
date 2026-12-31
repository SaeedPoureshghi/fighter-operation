import { useEffect, useRef, useState } from "react";
import { useTakeoffStage } from "./gamePhase";
import { fighterFrame, FEET_PER_UNIT } from "./fighterFrame";
import { jetDestroyed, mission } from "./mission";
import { IS_TOUCH } from "./touch";
import "./Takeoff.css";

const HANDOVER_MS = 4000;
const setText = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

// Overlay for takeoff, automatic landing and the closing scene.
const TakeoffHud = () => {
  const stage = useTakeoffStage();
  const stepRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const altRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [handover, setHandover] = useState(false);
  const prev = useRef(stage);

  useEffect(() => {
    document.body.classList.toggle("takeoff", stage !== "airborne");
    return () => document.body.classList.remove("takeoff");
  }, [stage]);

  useEffect(() => {
    if (stage === "airborne" && prev.current === "rolling") setHandover(true);
    prev.current = stage;
    if (stage === "airborne") return;
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      setText(stepRef.current, fighterFrame.takeoffStep || "CLEARED FOR TAKEOFF");
      setText(speedRef.current, `${Math.round(fighterFrame.speed * 1.8)}`);
      setText(altRef.current, `${Math.round(fighterFrame.altitude * FEET_PER_UNIT)}`);
      if (barRef.current) barRef.current.style.transform = `scaleX(${fighterFrame.takeoffProgress})`;
      rootRef.current?.classList.toggle("throttling", fighterFrame.throttling);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [stage]);

  useEffect(() => {
    if (!handover) return;
    const timer = window.setTimeout(() => setHandover(false), HANDOVER_MS);
    return () => window.clearTimeout(timer);
  }, [handover]);

  if (stage === "airborne") {
    return handover ? (
      <div className="takeoff-handover" role="status">
        <small>TAKEOFF COMPLETE</small>
        <strong>The fighter is under your control</strong>
        <span>Follow the path to the enemy convoy</span>
      </div>
    ) : null;
  }

  if (stage === "ended") {
    const text = jetDestroyed() ? "RAPTOR DOWN" : mission.loss === "extracted" ? "HOSTAGES EXTRACTED" : mission.loss === "hostage" ? "HOSTAGES LOST" : "";
    return (
      <div className="takeoff-hud ended">
        <div className="takeoff-bar top" />
        {text && <div className="takeoff-end">{text}</div>}
        <div className="takeoff-bar bottom" />
      </div>
    );
  }

  const landing = stage === "landing";
  return (
    <div ref={rootRef} className={`takeoff-hud ${stage}`}>
      <div className="takeoff-bar top">
        <div>
          <small>AIRBASE</small>
          <h2>{landing ? "Automatic landing" : stage === "ready" ? "Ready for departure" : "Takeoff"}</h2>
        </div>
      </div>
      <div className="takeoff-bar bottom">
        {stage === "ready" && (
          <div className="takeoff-start">
            {!IS_TOUCH && <kbd>SPACE</kbd>}
            <span>
              <strong>{IS_TOUCH ? "Hold the button to throttle up" : "Hold to throttle up"}</strong>
              <div className="takeoff-meter">
                <div ref={barRef} />
              </div>
            </span>
          </div>
        )}
        <div className="takeoff-status" role="status">
          <div>
            <small>KTS</small>
            <span ref={speedRef}>0</span>
          </div>
          <div ref={stepRef} className="takeoff-step" />
          <div>
            <small>ALT FT</small>
            <span ref={altRef}>0</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TakeoffHud;
