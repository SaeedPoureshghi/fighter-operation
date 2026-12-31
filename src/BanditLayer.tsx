import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import FighterModel from "./FighterModel";
import { ENEMY } from "./aircraft";
import { BANDIT_LENGTH, bandits, updateBandits } from "./bandits";
import { CombatEffects } from "./combatEffects";
import { isAirborne } from "./gamePhase";
import { MISSION } from "./missionConfig";
import { hunting } from "./mission";
import { playVehicleBlastSound } from "./soundEffects";
import { fighterFrame } from "./fighterFrame";
import type { DronePose } from "./WorldMap";

const player = new THREE.Vector3();
const point = new THREE.Vector3();
const back = new THREE.Vector3();

// Flies and draws the enemy fighters.
const BanditLayer = ({ poseRef }: { poseRef: React.MutableRefObject<DronePose> }) => {
  const groups = useRef<(THREE.Group | null)[]>([]);
  const crashed = useRef(new Set<string>());
  const fx = useMemo(() => new CombatEffects(), []);
  const [needed, setNeeded] = useState(false);
  useEffect(() => () => fx.dispose(), [fx]);

  useFrame(({ camera, gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    // The model is only downloaded once the hunt is on.
    if (!needed && hunting()) setNeeded(true);
    if (isAirborne()) {
      const pose = poseRef.current;
      updateBandits(dt, player.set(pose.x, pose.y, pose.z), fighterFrame.velocity);
    }
    for (let i = 0; i < MISSION.bandits; i++) {
      const group = groups.current[i];
      const b = bandits[i];
      if (!group) continue;
      group.visible = !!b && !b.gone;
      if (!b) continue;
      group.position.copy(b.position);
      group.rotation.set(-b.pitchAngle, b.yaw, b.roll, "YXZ");
      if (b.gone) {
        if (!crashed.current.has(b.id)) {
          crashed.current.add(b.id);
          fx.airburst(b.position.clone(), 2.5);
          playVehicleBlastSound(b.position.distanceTo(camera.position) * 0.3, 0);
        }
        continue;
      }
      // Flares streaming out to both sides while a missile is being decoyed.
      if (b.dropping > 0 && !b.destroyed) {
        for (const side of [-1, 1]) {
          point.set(Math.cos(b.yaw) * side, -0.5, -Math.sin(b.yaw) * side).multiplyScalar((1.2 - b.dropping) * 130).add(b.position);
          point.y -= (1.2 - b.dropping) ** 2 * 60;
          fx.flare(point, back.set(0, -30, 0), b.dropping / 1.2, 4);
          fx.flareSmoke(point, back, b.dropping / 1.2, 4);
        }
      }
      b.smokeTimer -= dt;
      if (b.destroyed) {
        if (b.smokeTimer <= 0) {
          b.smokeTimer = 0.05;
          fx.launcherFire(point.copy(b.position), b.wreckTime, 1.4);
        }
      } else if (b.position.distanceTo(camera.position) > 700) {
        // A hot exhaust keeps a distant fighter visible. Up close it would hide the model.
        back.copy(b.velocity).normalize();
        fx.enemyGlow(point.copy(b.position).addScaledVector(back, -BANDIT_LENGTH * 0.45), back, b.position.distanceTo(camera.position));
      }
    }
    fx.update(dt, camera, gl.domElement.height);
  });

  return (
    <>
      {Array.from({ length: MISSION.bandits }, (_, i) => (
        <group key={i} ref={(g) => (groups.current[i] = g)} visible={false}>
          <Suspense fallback={null}>
            {needed && <FighterModel length={BANDIT_LENGTH} aircraft={ENEMY} />}
          </Suspense>
        </group>
      ))}
      <primitive object={fx.group} />
    </>
  );
};

export default BanditLayer;
