import { useEffect, useRef } from "react";
import { ROCKET_COOLDOWN_MS, combatState } from "./combatState";
import { AFTERBURNER_SPEED, fighterFrame, FEET_PER_UNIT } from "./fighterFrame";
import { returnGuide } from "./returnGuide";

const GUIDE_TITLES = { inbound: "PROCEED TO CONVOY", return: "RETURN TO COMBAT ZONE", home: "RETURN TO BASE", hunt: "DESTROY THE HELICOPTER", bandit: "SHOOT DOWN THE FIGHTERS", boat: "SINK THE ATTACK BOATS", site: "DESTROY THE ENEMY SITES" };
const GUIDE_LABELS = { inbound: "CONVOY", return: "CONVOY", home: "APPROACH", hunt: "HELICOPTER", bandit: "MIRAGE", boat: "BOAT", site: "SITE" };
const READY_MS = 1600;
const ARC = 2 * Math.PI * 40;

const setText = (el: Element | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

const targetName = (id: string) =>
  id === "helicopter" ? "HELI" : id.startsWith("bandit") ? "MIRAGE" : id.startsWith("vehicle") ? "VEH" : id.startsWith("launcher") ? "SAM" : id ? "INF" : "";

// Helmet-style reticle and flight readouts for the fighter view.
const FighterHud = () => {
  const rootRef = useRef<HTMLDivElement>(null);
  const arcRef = useRef<SVGCircleElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const altRef = useRef<HTMLSpanElement>(null);
  const hdgRef = useRef<HTMLSpanElement>(null);
  const throttleRef = useRef<HTMLDivElement>(null);
  const gRef = useRef<HTMLElement>(null);
  const maneuverRef = useRef<HTMLDivElement>(null);
  const aimRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const guideArrowRef = useRef<HTMLElement>(null);
  const guideTextRef = useRef<HTMLDivElement>(null);
  const guideTitleRef = useRef<HTMLElement>(null);
  const waypointRef = useRef<HTMLDivElement>(null);
  const waypointLabelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    let reloading = false;
    let readyUntil = 0;

    const tick = () => {
      frame = window.requestAnimationFrame(tick);
      const root = rootRef.current;
      if (!root) return;
      const now = performance.now();
      const fill = Math.min(1, Math.max(0, combatState.rocketFill));
      if (reloading && fill >= 1) readyUntil = now + READY_MS;
      reloading = fill < 1;
      const ready = !reloading && now < readyUntil;
      const missile = combatState.weapon === "rocket";
      const firing = combatState.autoFire || (!missile && combatState.firing);

      root.dataset.weapon = missile ? "missile" : "gun";
      root.classList.toggle("locked", combatState.locked);
      root.classList.toggle("firing", firing);
      root.classList.toggle("reloading", reloading);
      root.classList.toggle("ready", ready);
      root.classList.toggle("burner", fighterFrame.burner > 0.3);

      if (arcRef.current) {
        arcRef.current.style.strokeDashoffset = `${ARC * (1 - fill)}`;
        const tint = Math.round(60 + 195 * fill);
        arcRef.current.style.stroke = `rgb(255, ${tint}, ${tint})`;
      }
      setText(
        statusRef.current,
        reloading
          ? `MSL RELOAD ${(((1 - fill) * ROCKET_COOLDOWN_MS) / 1000).toFixed(1)}`
          : ready
            ? "MSL READY"
            : ""
      );
      setText(modeRef.current, missile ? "MSL" : combatState.autoFire ? "GUN AUTO" : "GUN 20MM");
      setText(
        targetRef.current,
        combatState.locked
          ? `${missile && !reloading ? "SHOOT" : "LOCK"} · ${targetName(combatState.lockedId)} ${Math.round(combatState.lockedRange)}`
          : ""
      );

      // Display-only conversions to knots and feet.
      setText(speedRef.current, `${Math.round(fighterFrame.speed * 1.8)}`);
      setText(altRef.current, `${Math.round(fighterFrame.altitude * FEET_PER_UNIT)}`);
      const heading = ((((-fighterFrame.heading * 180) / Math.PI) % 360) + 360) % 360;
      setText(hdgRef.current, String(Math.round(heading) % 360).padStart(3, "0"));
      if (throttleRef.current) {
        throttleRef.current.style.transform = `scaleY(${Math.min(1, fighterFrame.speed / AFTERBURNER_SPEED)})`;
      }
      setText(gRef.current, `${fighterFrame.gForce.toFixed(1)} G`);
      setText(maneuverRef.current, fighterFrame.maneuver);

      const w = window.innerWidth;
      const h = window.innerHeight;
      if (aimRef.current) {
        const { x, y } = fighterFrame.aim;
        aimRef.current.style.opacity = Math.hypot(x, y) > 0.04 ? "1" : "0";
        aimRef.current.style.transform = `translate(${((x + 1) / 2) * w}px, ${((1 - y) / 2) * h}px)`;
      }

      const guide = returnGuide;
      if (guideRef.current) guideRef.current.style.display = guide.active ? "block" : "none";
      if (guide.active) {
        guideRef.current?.classList.toggle("inbound", guide.mode !== "return");
        setText(guideTitleRef.current, GUIDE_TITLES[guide.mode]);
        const km = `${(guide.distance / 2000).toFixed(1)} KM`;
        const off = Math.abs(guide.bearing);
        const turn = off < 0.2 ? "ON COURSE" : off > 2.4 ? "TURN AROUND" : guide.bearing > 0 ? "TURN RIGHT" : "TURN LEFT";
        setText(guideTextRef.current, `${turn} · ${km}`);
        if (guideArrowRef.current) guideArrowRef.current.style.transform = `rotate(${guide.bearing}rad)`;
        const wp = waypointRef.current;
        if (wp) {
          const m = guide.marker;
          const reach = Math.max(Math.abs(m.x), Math.abs(m.y));
          const k = reach > 0.7 ? 0.7 / reach : 1;
          wp.style.transform = `translate(${((m.x * k + 1) / 2) * w}px, ${((1 - m.y * k) / 2) * h}px)`;
          wp.classList.toggle("offscreen", k < 1);
          wp.style.setProperty("--angle", `${Math.atan2(-m.y, m.x)}rad`);
          setText(waypointLabelRef.current, `${GUIDE_LABELS[guide.mode]} ${km}`);
        }
      }
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={rootRef} className="fhud" data-weapon="gun" aria-hidden="true">
      <div className="fhud-speedlines" />
      <div ref={aimRef} className="fhud-aim" />
      <div ref={guideRef} className="fhud-guide">
        <div className="fhud-guide-panel">
          <i ref={guideArrowRef} />
          <div>
            <strong ref={guideTitleRef}>RETURN TO COMBAT ZONE</strong>
            <div ref={guideTextRef} />
          </div>
        </div>
        <div ref={waypointRef} className="hostage-marker fhud-waypoint">
          <i />
          <span ref={waypointLabelRef} />
        </div>
      </div>
      <div className="fhud-reticle">
        <svg viewBox="-60 -60 120 120">
          <g className="fhud-gun">
            <circle r="22" className="fhud-thin" strokeDasharray="26 8.56" strokeDashoffset="13" />
            <path d="M0-30V-22M30 0H22M0 30V22M-30 0H-22" />
            <circle r="1.8" className="fhud-dot" />
          </g>
          <g className="fhud-msl">
            <circle r="30" className="fhud-thin" strokeDasharray="3 5" />
            <path className="fhud-diamond" d="M0-14L14 0L0 14L-14 0Z" />
            <path d="M0-36V-28M36 0H28M0 36V28M-36 0H-28" />
            <circle r="1.6" className="fhud-dot" />
          </g>
          <g className="fhud-brackets">
            <path d="M-34-24V-34H-24M24-34H34V-24M34 24V34H24M-24 34H-34V24" />
          </g>
          <circle r="40" className="fhud-arc-bg" />
          <circle
            ref={arcRef}
            r="40"
            className="fhud-arc"
            strokeDasharray={ARC}
            transform="rotate(-90)"
          />
        </svg>
        <div ref={statusRef} className="fhud-status" />
        <div ref={modeRef} className="fhud-mode" />
        <div ref={targetRef} className="fhud-target" />
      </div>

      <div className="fhud-tape left">
        <small>KTS</small>
        <span ref={speedRef} />
        <div className="fhud-throttle">
          <div ref={throttleRef} />
        </div>
        <b className="fhud-ab">A/B</b>
      </div>
      <div className="fhud-tape right">
        <small>ALT FT</small>
        <span ref={altRef} />
        <em ref={gRef} className="fhud-g" />
      </div>
      <div ref={maneuverRef} className="fhud-maneuver" />
      <div className="fhud-heading">
        <small>HDG</small>
        <span ref={hdgRef} />
      </div>
    </div>
  );
};

export default FighterHud;
