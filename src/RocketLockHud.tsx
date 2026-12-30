import { useEffect, useRef } from "react";
import { combatState } from "./combatState";

const MIN_SIZE = 64;
const MAX_SIZE = 200;
const ACQUIRE_MS = 350;

const setText = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

// Targeting box around the point a fired rocket is heading for.
const RocketLockHud = () => {
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const rectRef = useRef<SVGRectElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    let shownId = -1;
    let since = 0;

    const tick = () => {
      frame = window.requestAnimationFrame(tick);
      const root = rootRef.current;
      const box = boxRef.current;
      const svg = svgRef.current;
      const rect = rectRef.current;
      if (!root || !box || !svg || !rect) return;
      const lock = combatState.rocketLock;
      root.style.display = lock.visible ? "block" : "none";
      if (!lock.visible) return;

      const now = performance.now();
      if (lock.id !== shownId) {
        shownId = lock.id;
        since = now;
      }
      // Snap inward on acquisition, then tighten slowly until impact.
      const acquire = Math.min(1, (now - since) / ACQUIRE_MS);
      const settle = 1 + 0.8 * (1 - acquire) ** 3;
      const base = Math.min(MAX_SIZE, Math.max(MIN_SIZE, lock.size * window.innerHeight));
      const size = Math.round(base * settle * (1.15 - 0.15 * lock.progress));
      const width = Math.round(size * 1.25);
      const height = size;

      const x = ((lock.x + 1) / 2) * window.innerWidth;
      const y = ((1 - lock.y) / 2) * window.innerHeight;
      root.style.transform = `translate(${x}px, ${y}px)`;
      root.classList.toggle("terminal", lock.progress > 0.75);
      box.style.width = `${width}px`;
      box.style.height = `${height}px`;
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      rect.setAttribute("width", `${width - 2}`);
      rect.setAttribute("height", `${height - 2}`);
      rect.style.strokeDashoffset = `${-now * 0.03}`;

      setText(labelRef.current, lock.label);
      setText(statusRef.current, acquire < 1 ? "ACQ" : lock.progress > 0.75 ? "TERMINAL" : "LOCKED");
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${lock.progress})`;
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={rootRef} className="rocket-lock" aria-hidden="true">
      <div ref={boxRef} className="rocket-lock-box">
        <svg ref={svgRef} preserveAspectRatio="none">
          <rect ref={rectRef} x="1" y="1" />
        </svg>
        <i />
        <i />
        <i />
        <i />
        <b className="rocket-lock-pip" />
        <div className="rocket-lock-top">
          <span ref={statusRef} />
          <span>MSL</span>
        </div>
        <div className="rocket-lock-bottom">
          <div className="rocket-lock-bar">
            <div ref={fillRef} />
          </div>
          <span ref={labelRef} />
        </div>
      </div>
    </div>
  );
};

export default RocketLockHud;
