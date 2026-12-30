import { useEffect, useState } from "react";
import { hostageProgress, hostageTimeLeft, mission } from "./mission";
import { MISSION, formatClock } from "./missionConfig";
import { useTakeoffStage } from "./gamePhase";
import { activeTip } from "./tips";
import { keyLabel } from "./touch";
import "./Mission.css";

const Goal = ({ label, value, goal, locked }: { label: string; value: number; goal: number; locked?: boolean }) => {
  const done = value >= goal;
  if (locked) {
    return (
      <div className="mission-goal locked">
        <div>
          <span>{label}</span>
          <b>LOCKED</b>
        </div>
        <small>Unlocks after the first two</small>
      </div>
    );
  }
  return (
    <div className={`mission-goal${done ? " done" : ""}`}>
      <div>
        <span>{done ? "✓ " : ""}{label}</span>
        <b>{Math.min(value, goal)}/{goal}</b>
      </div>
      <i><i style={{ transform: `scaleX(${Math.min(1, value / goal)})` }} /></i>
    </div>
  );
};

const MissionHud = () => {
  const stage = useTakeoffStage();
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 100);
    return () => window.clearInterval(t);
  }, []);
  if (stage !== "airborne") return null;

  const now = performance.now();
  const progress = hostageProgress();
  const sinceHit = now - mission.hitAt;
  const home = mission.stage === "returning";
  const hunt = mission.stage === "hunt";

  return (
    <>
      {sinceHit < 900 && <div className="mission-hit" style={{ opacity: 1 - sinceHit / 900 }} />}
      <aside className="mission-hud" aria-label="Mission objectives">
        <h4>{home ? "RETURN TO BASE" : "OBJECTIVES"}</h4>
        <Goal label="Soldiers" value={mission.soldiers} goal={MISSION.soldiers} />
        <Goal label="Vehicles" value={mission.vehicles} goal={MISSION.vehicles} />
        <Goal label="Helicopter" value={mission.helicopterDown ? 1 : 0} goal={1} locked={!home && !hunt} />
        {home ? (
          <p>Fly through the green gates to land.</p>
        ) : hunt ? (
          <p>Follow the path to the enemy helicopter base.</p>
        ) : (
          <div className={`mission-timer${progress > 0.75 ? " urgent" : ""}`}>
            <span>Hostages reach extraction</span>
            <b>{formatClock(hostageTimeLeft())}</b>
            <i><i style={{ transform: `scaleX(${1 - progress})` }} /></i>
          </div>
        )}
        <div className="mission-hull">
          <span>Hull</span>
          {Array.from({ length: MISSION.hull }, (_, i) => (
            <i key={i} className={i < mission.hull ? "on" : ""} />
          ))}
        </div>
      </aside>
      {now - mission.banner.at < 3500 && <div key={mission.banner.at} className="mission-banner">{mission.banner.text}</div>}
      {activeTip.id && (
        <div key={activeTip.id} className="mission-tip" data-tip={activeTip.id} role="status">
          <kbd>{keyLabel(activeTip.key)}</kbd>
          {activeTip.text}
        </div>
      )}
      {mission.pullUp && <div className="mission-pullup" role="alert">PULL UP</div>}
      {mission.abandon > 0 && (
        <div className="mission-abandon" role="alert">
          <strong>TURN AWAY</strong>
          <span>Landing abandons the mission in {Math.max(1, Math.ceil(MISSION.abandonHold - mission.abandon))}</span>
        </div>
      )}
    </>
  );
};

export default MissionHud;
