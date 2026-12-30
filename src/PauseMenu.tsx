import { useEffect, useState } from "react";
import { isMapOpen, isMenuOpen, quitToMenu, restartMission, setMenuOpen, takePointerRelease, useGamePhase, useMenuOpen } from "./gamePhase";
import { setTilt, tiltSupported, useTilt } from "./touch";
import "./PauseMenu.css";

const resume = () => setMenuOpen(false);

const PauseMenu = () => {
  const open = useMenuOpen();
  const combat = useGamePhase() === "combat";
  const tilt = useTilt();
  const [confirm, setConfirm] = useState<"quit" | "restart" | null>(null);

  useEffect(() => {
    if (!open) setConfirm(null);
  }, [open]);

  useEffect(() => {
    let locked = false;
    let openedAt = 0;
    const toggle = () => {
      if (isMenuOpen()) {
        // Some browsers deliver both the unlock and the key press.
        if (performance.now() - openedAt > 300) resume();
      } else {
        setMenuOpen(true);
        openedAt = performance.now();
      }
    };
    // Browsers swallow Escape while the pointer is locked, so losing the lock opens the menu.
    const onLock = () => {
      const now = !!document.pointerLockElement;
      if (locked && !now && !takePointerRelease() && !isMenuOpen()) {
        setMenuOpen(true);
        openedAt = performance.now();
      }
      locked = now;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isMapOpen()) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) toggle();
      } else if (isMenuOpen()) {
        e.stopPropagation();
        if (e.code === "Tab") e.preventDefault();
      }
    };
    document.addEventListener("pointerlockchange", onLock);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerlockchange", onLock);
      window.removeEventListener("keydown", onKey, true);
      setMenuOpen(false);
    };
  }, []);

  if (!open) return null;

  const leave = (action: "quit" | "restart") => {
    if (action === "quit" && !combat) quitToMenu();
    else setConfirm(action);
  };

  return (
    <div className="training-modal pause-menu" data-hud-control role="dialog" aria-labelledby="pause-title">
      <div className="training-card">
        <div className="training-kicker">{combat ? "MISSION" : "TRAINING"}</div>
        {confirm ? (
          <>
            <h2 id="pause-title">{confirm === "quit" ? "Leave mission?" : "Restart mission?"}</h2>
            <p>Your progress in this mission will be lost.</p>
            <div className="pause-actions">
              <button type="button" className="danger" onClick={confirm === "quit" ? quitToMenu : restartMission}>
                {confirm === "quit" ? "Leave" : "Restart"}
              </button>
              <button type="button" onClick={() => setConfirm(null)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id="pause-title">Paused</h2>
            <div className="pause-actions">
              <button type="button" className="primary" onClick={resume}>
                Resume <kbd>ESC</kbd>
              </button>
              {tiltSupported() && (
                <button type="button" aria-pressed={tilt} onClick={() => setTilt(!tilt)}>
                  Steering <span>{tilt ? "Tilt" : "Stick"}</span>
                </button>
              )}
              {combat && (
                <button type="button" onClick={() => leave("restart")}>
                  Restart mission
                </button>
              )}
              <button type="button" onClick={() => leave("quit")}>
                Main menu
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PauseMenu;
