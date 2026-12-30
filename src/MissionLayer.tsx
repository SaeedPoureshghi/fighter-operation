import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CombatEffects } from "./combatEffects";
import { jetDestroyed, mission, updateMission } from "./mission";
import { MISSION } from "./missionConfig";
import { Approach, approachPoint, nearestApproach } from "./landing";
import { isAirborne } from "./gamePhase";
import { isAerial } from "./viewMode";
import { FIGHTER_LENGTH, fighterFrame } from "./fighterFrame";
import { surfaceHeightAt } from "./desertWorld";
import { combatState } from "./combatState";
import { updateTips } from "./tips";
import { playBlastSound } from "./soundEffects";
import type { DronePose } from "./WorldMap";

const GATES = [2000, 1600, 1200, 800];
const gateFrame = () => {
  const w = 150, h = 90, t = 6;
  const s = new THREE.Shape();
  s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h); s.lineTo(-w, h); s.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-w + t, -h + t); hole.lineTo(-w + t, h - t); hole.lineTo(w - t, h - t); hole.lineTo(w - t, -h + t); hole.closePath();
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s);
};
const p = new THREE.Vector3();
const back = new THREE.Vector3();
const BURN_SPOTS = [new THREE.Vector3(0.07, -0.01, -0.28), new THREE.Vector3(-0.17, -0.03, -0.18)].map((v) =>
  v.multiplyScalar(FIGHTER_LENGTH)
);

// Drives the mission clock and draws approach gates and jet damage.
const MissionLayer = ({ poseRef }: { poseRef: React.MutableRefObject<DronePose> }) => {
  const state = useRef({ smoke: 0, boomed: false });
  const kit = useMemo(() => {
    const geometry = gateFrame();
    const material = new THREE.MeshBasicMaterial({ color: 0x7dffa8, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const gates = new THREE.Group();
    gates.name = "approach-gates";
    GATES.forEach((before, i) => {
      const m = new THREE.Mesh(geometry, material);
      m.userData.before = before;
      m.scale.setScalar(1.3 - i * 0.2);
      m.position.y = 260 - i * 45;
      gates.add(m);
    });
    gates.visible = false;
    return { geometry, material, gates, fx: new CombatEffects() };
  }, []);
  useEffect(
    () => () => {
      kit.geometry.dispose();
      kit.material.dispose();
      kit.fx.dispose();
    },
    [kit]
  );

  useFrame(({ camera, gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    updateMission(dt);
    updateTips(dt, poseRef.current);
    const st = state.current;
    const fighter = !isAerial();

    kit.gates.visible = fighter && mission.stage === "returning" && isAirborne();
    if (kit.gates.visible) {
      const dir: Approach = nearestApproach(poseRef.current.z);
      kit.gates.children.forEach((g) => {
        const at = approachPoint(dir, g.userData.before);
        g.position.x = at.x;
        g.position.z = at.z;
      });
      kit.material.opacity = 0.55 + Math.sin(performance.now() / 250) * 0.2;
    }

    st.smoke -= dt;
    if (jetDestroyed()) {
      const c = mission.crashAt;
      p.set(c.x, c.y, c.z);
      const ground = surfaceHeightAt(c.x, c.z);
      if (!st.boomed) {
        st.boomed = true;
        kit.fx.airburst(p.clone(), 3);
        if (c.y - ground < 60) kit.fx.blast(p.clone(), ground, 120);
        playBlastSound(0, 0);
        combatState.shake = 1.5;
      }
      if (st.smoke <= 0 && c.y - ground < 60) {
        st.smoke = 0.06;
        kit.fx.launcherFire(p.setY(ground + 4), mission.endTime, 2.5);
      }
    } else if (fighter && mission.hull < MISSION.hull && st.smoke <= 0 && mission.stage !== "won") {
      const heavy = mission.hull === 1;
      st.smoke = 0.016;
      back.set(0, 0.12, -1).transformDirection(fighterFrame.matrix);
      // The first hit sets one engine burning; the second spreads to the other wing.
      for (let i = 0; i < (heavy ? 2 : 1); i++) {
        kit.fx.jetFire(p.copy(BURN_SPOTS[i]).applyMatrix4(fighterFrame.matrix), fighterFrame.velocity, back, heavy);
      }
    }
    kit.fx.update(dt, camera, gl.domElement.height);
  });

  return (
    <>
      <primitive object={kit.gates} />
      <primitive object={kit.fx.group} />
    </>
  );
};

export default MissionLayer;
