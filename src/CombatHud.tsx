import { useEffect, useRef } from "react";
import { combatState } from "./combatState";
import { FLARE_COOLDOWN, FLARE_KEY, threat } from "./airDefense";
import { useViewMode } from "./viewMode";
import FighterHud from "./FighterHud";

const FlareSlot = () => {
  const slotRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const availRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const fill = threat.flareFill;
      const ready = fill >= 1;
      slotRef.current?.classList.toggle("cooling", !ready);
      slotRef.current?.classList.toggle("alert", threat.phase === "inbound");
      if (fillRef.current) fillRef.current.style.height = `${Math.round(fill * 100)}%`;
      const label = ready ? "READY" : `${Math.ceil((1 - fill) * FLARE_COOLDOWN)}`;
      if (availRef.current && availRef.current.textContent !== label) availRef.current.textContent = label;
      frame = window.requestAnimationFrame(tick);
    };
    tick();
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={slotRef} className="weapon-slot flare-slot active">
      <div className="weapon-key">
        <kbd>{FLARE_KEY}</kbd> flares
      </div>
      <div className="weapon-frame">
        <div className="weapon-inner">
          <div ref={fillRef} className="weapon-cooldown" />
          <svg className="weapon-icon" viewBox="0 0 64 64" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              d="M32 10C22 10 12 18 10 40M32 10C42 10 52 18 54 40M32 10C26 14 22 26 22 48M32 10C38 14 42 26 42 48"
            />
            <g fill="currentColor">
              <circle cx="32" cy="10" r="4" />
              <circle cx="10" cy="42" r="5" />
              <circle cx="54" cy="42" r="5" />
              <circle cx="22" cy="51" r="5" />
              <circle cx="42" cy="51" r="5" />
            </g>
          </svg>
        </div>
      </div>
      <div ref={availRef} className="weapon-avail">
        READY
      </div>
    </div>
  );
};

// How long READY blinks above the crosshair once the rocket has reloaded.
const READY_BLINK_MS = 1600;

const CombatHud = () => {
  const mode = useViewMode();
  const crosshairRef = useRef<HTMLDivElement | null>(null);
  const reloadBarRef = useRef<HTMLDivElement | null>(null);
  const reloadFillRef = useRef<HTMLDivElement | null>(null);
  const readyRef = useRef<HTMLDivElement | null>(null);
  const gunSlotRef = useRef<HTMLDivElement | null>(null);
  const rocketSlotRef = useRef<HTMLDivElement | null>(null);
  const gunAvailRef = useRef<HTMLDivElement | null>(null);
  const rocketAvailRef = useRef<HTMLDivElement | null>(null);
  const rocketFillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let frame = 0;
    let reloading = false;
    let hideReadyAt = 0;

    const tick = () => {
      const fill = Math.min(1, Math.max(0, combatState.rocketFill));
      const now = performance.now();
      if (reloading && fill >= 1) hideReadyAt = now + READY_BLINK_MS;
      reloading = fill < 1;
      reloadBarRef.current?.classList.toggle("visible", reloading);
      readyRef.current?.classList.toggle("visible", !reloading && now < hideReadyAt);
      if (reloadFillRef.current) {
        // Red when empty, fading to white as the rocket reloads.
        const tint = Math.round(40 + 215 * fill);
        reloadFillRef.current.style.transform = `scaleX(${fill})`;
        reloadFillRef.current.style.backgroundColor = `rgb(255, ${tint}, ${tint})`;
      }

      if (crosshairRef.current) {
        crosshairRef.current.classList.toggle("locked", combatState.locked);
      }
      if (gunSlotRef.current) {
        gunSlotRef.current.classList.toggle("active", combatState.weapon === "gun");
        gunSlotRef.current.classList.toggle("auto", combatState.autoFire);
      }
      if (rocketSlotRef.current) {
        rocketSlotRef.current.classList.toggle("active", combatState.weapon === "rocket");
        rocketSlotRef.current.classList.toggle("cooling", combatState.rocketFill < 1);
      }
      if (gunAvailRef.current) {
        const label = combatState.autoFire ? "AUTO" : "∞";
        if (gunAvailRef.current.textContent !== label) gunAvailRef.current.textContent = label;
      }
      if (rocketAvailRef.current) {
        rocketAvailRef.current.textContent =
          combatState.rocketFill >= 1
            ? "READY"
            : `${Math.ceil((1 - combatState.rocketFill) * 5)}`;
      }
      if (rocketFillRef.current) {
        rocketFillRef.current.style.height = `${Math.round(combatState.rocketFill * 100)}%`;
      }
      frame = window.requestAnimationFrame(tick);
    };

    tick();
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <>
      {mode === "chase" && <FighterHud />}
      {mode === "aerial" && (
      <div ref={crosshairRef} className="crosshair" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <div ref={reloadBarRef} className="reload-bar">
          <div ref={reloadFillRef} className="reload-fill" />
        </div>
        <div ref={readyRef} className="reload-ready">
          READY
        </div>
      </div>
      )}
      <div className="weapon-hud">
        <div ref={gunSlotRef} className="weapon-slot active">
          <div className="weapon-key">1 · A auto</div>
          <div className="weapon-frame">
            <div className="weapon-inner">
              <svg className="weapon-icon" viewBox="0 0 64 64" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M8 28h28l4-6h8v6h8v8h-8l-3 6H30l-2 8h-8l2-8H8v-6h6v-2H8v-6zm34 2h6v4h-6v-4z"
                />
              </svg>
            </div>
          </div>
          <div ref={gunAvailRef} className="weapon-avail">
            ∞
          </div>
        </div>
        <div ref={rocketSlotRef} className="weapon-slot">
          <div className="weapon-key">2</div>
          <div className="weapon-frame">
            <div className="weapon-inner">
              <div ref={rocketFillRef} className="weapon-cooldown" />
              <svg className="weapon-icon" viewBox="0 0 64 64" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M30 6l8 14v22l6 8v6H20v-6l6-8V20L30 6zm-2 40h8v6h-8v-6z"
                />
              </svg>
            </div>
          </div>
          <div ref={rocketAvailRef} className="weapon-avail">
            READY
          </div>
        </div>
        {mode === "chase" && <FlareSlot />}
      </div>
    </>
  );
};

export default CombatHud;
