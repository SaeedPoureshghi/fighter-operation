import { useEffect, useState } from "react";
import { LOSS_TEXT, mission } from "./mission";
import { formatClock } from "./missionConfig";
import { quitToMenu, restartMission as replay, useTakeoffStage } from "./gamePhase";
import "./Mission.css";

const MissionResult = () => {
  const stage = useTakeoffStage();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (stage !== "ended") return;
    const delay = mission.loss ? LOSS_TEXT[mission.loss].delay : 1;
    const t = window.setTimeout(() => setShown(true), delay * 1000);
    return () => window.clearTimeout(t);
  }, [stage]);

  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.code === "Enter" || e.code === "NumpadEnter") && !e.repeat) replay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown]);

  if (!shown) return null;
  const won = mission.stage === "won";
  const stats: [string, string | number][] = [
    ["Enemy sites destroyed", mission.sites],
    ["Soldiers killed", mission.soldiers],
    ["Vehicles destroyed", mission.vehicles],
    ["Helicopter", mission.helicopterDown ? "Destroyed" : "Intact"],
    ["Launchers destroyed", mission.launchers],
    ["Mission time", formatClock(Math.floor(mission.time))],
  ];
  return (
    <div className={`training-modal mission-result ${won ? "won" : "lost"}`} data-hud-control role="dialog" aria-labelledby="result-title">
      <div className="training-card">
        <div className="training-kicker">{won ? "VICTORY" : "DEFEAT"}</div>
        <h2 id="result-title">{won ? "Mission accomplished" : LOSS_TEXT[mission.loss!].title}</h2>
        <p>{won ? "Objectives complete, hostages safe, and you're home in one piece." : mission.lossDetail}</p>
        <dl>
          {stats.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div className="training-actions">
          <button type="button" className="primary" onClick={replay}>
            Play again <kbd>ENTER</kbd>
          </button>
          <button type="button" onClick={quitToMenu}>
            Main menu
          </button>
        </div>
      </div>
    </div>
  );
};

export default MissionResult;
