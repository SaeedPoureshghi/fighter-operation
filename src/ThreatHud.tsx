import { useEffect, useRef } from "react";
import { FLARE_KEY, ThreatPhase, threat } from "./airDefense";

const TITLES: Record<ThreatPhase, string> = {
  idle: "",
  lock: "RADAR LOCK",
  inbound: "MISSILE LAUNCH",
  evaded: "MISSILE DEFEATED",
  decoyed: "MISSILE DECOYED",
  broken: "SAM DESTROYED",
  hit: "MISSILE HIT",
};

const SUBTITLES: Record<ThreatPhase, string> = {
  idle: "",
  lock: "SAM TRACKING",
  inbound: "MISSILE INBOUND",
  evaded: "NEAR MISS · CLEAR",
  decoyed: "COUNTERMEASURES EFFECTIVE",
  broken: "LOCK BROKEN",
  hit: "ENGINE ON FIRE",
};

const SEGMENTS = 12;

const setText = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

const clock = (bearing: number) => {
  const hour = Math.round(((bearing / (Math.PI * 2)) * 12 + 12) % 12) % 12;
  return `${hour === 0 ? 12 : hour} O'CLOCK`;
};

// Warnings for enemy missile locks and incoming missiles.
const ThreatHud = () => {
  const rootRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<HTMLElement>(null);
  const clockRef = useRef<HTMLElement>(null);
  const timeRef = useRef<HTMLElement>(null);
  const timeLabelRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = window.requestAnimationFrame(tick);
      const root = rootRef.current;
      if (!root) return;
      const phase = threat.phase;
      const air = threat.source === "bandit";
      if (root.dataset.phase !== phase) {
        root.dataset.phase = phase;
        setText(titleRef.current, air && phase === "broken" ? "BANDIT DOWN" : TITLES[phase]);
        setText(subRef.current, air && phase === "lock" ? "ENEMY FIGHTER ON YOU" : SUBTITLES[phase]);
        setText(timeLabelRef.current, phase === "lock" ? "TRACK" : "TTI");
      }
      if (phase !== "lock" && phase !== "inbound") return;

      const range = `${Math.round(threat.distance / 10) * 10}`;
      setText(rangeRef.current, range);
      setText(clockRef.current, clock(threat.bearing));
      setText(
        timeRef.current,
        phase === "lock" ? `${Math.round(threat.progress * 100)}%` : `${threat.eta.toFixed(1)}S`
      );
      const level = phase === "lock" ? threat.progress : 1 - Math.min(1, threat.eta / 6);
      const lit = Math.ceil(level * SEGMENTS);
      const segments = barRef.current?.children;
      if (segments) {
        for (let i = 0; i < segments.length; i++) segments[i].classList.toggle("on", i < lit);
      }
      if (ringRef.current) ringRef.current.style.transform = `rotate(${threat.bearing}rad)`;

      const marker = markerRef.current;
      if (marker) {
        const m = threat.marker;
        const limit = 0.85;
        const visible = Math.max(Math.abs(m.x), Math.abs(m.y)) <= limit;
        marker.style.display = visible ? "block" : "none";
        if (visible) {
          const x = ((m.x + 1) / 2) * window.innerWidth;
          const y = ((1 - m.y) / 2) * window.innerHeight;
          marker.style.transform = `translate(${x}px, ${y}px)`;
          setText(labelRef.current, `${phase === "lock" ? (air ? "BANDIT" : "SAM") : "MSL"} ${range}`);
        }
      }
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={rootRef} className="threat-hud" data-phase="idle" aria-live="polite">
      <div className="threat-vignette" />
      <div className="threat-ring">
        <div ref={ringRef} className="threat-needle">
          <i />
        </div>
      </div>
      <div className="threat-panel">
        <div className="threat-head">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2L23 21H1Z" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M12 9V14M12 16.5V18" stroke="currentColor" strokeWidth="2.2" />
          </svg>
          <div>
            <div ref={titleRef} className="threat-title" />
            <div ref={subRef} className="threat-sub" />
          </div>
        </div>
        <div className="threat-data">
          <div>
            <small>BRG</small>
            <b ref={clockRef} />
          </div>
          <div>
            <small>RNG</small>
            <b ref={rangeRef} />
          </div>
          <div>
            <small ref={timeLabelRef} />
            <b ref={timeRef} />
          </div>
        </div>
        <div ref={barRef} className="threat-bar">
          {Array.from({ length: SEGMENTS }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="threat-prompt">
          <kbd>{FLARE_KEY}</kbd>
          <span>FLARES · OR BREAK HARD</span>
        </div>
      </div>
      <div ref={markerRef} className="threat-marker">
        <i />
        <span ref={labelRef} />
      </div>
    </div>
  );
};

export default ThreatHud;
