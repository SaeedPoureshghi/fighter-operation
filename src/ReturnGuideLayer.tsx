import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getVehicles } from "./convoys";
import { returnGuide } from "./returnGuide";
import { HELIBASE, ZONE, outsideZone } from "./roads";
import { mission } from "./mission";
import { getSiteTargets } from "./sites";
import { boatsAlerted, getBoatTargets } from "./boats";
import { getBanditTargets } from "./bandits";
import { MISSION } from "./missionConfig";
import { APPROACH_ENTRY, approachPoint, nearestApproach } from "./landing";
import { AIRBASE, RUNWAY } from "./airbaseLayout";
import { fighterFrame } from "./fighterFrame";
import { DronePose } from "./WorldMap";

const CHEVRONS = 24;
const SPACING = 130;
// Wide, gentle turns that are comfortable to follow.
const TURN_RADIUS = 1300;
const MIN_TURN_RADIUS = 800;
// Distance over which the path eases into its turn.
const EASE_IN = 900;
const SUBSTEPS = 4;

const chevronGeometry = () => {
  const shape = new THREE.Shape();
  shape.moveTo(0, 14);
  shape.lineTo(16, -6);
  shape.lineTo(16, -14);
  shape.lineTo(0, 2);
  shape.lineTo(-16, -14);
  shape.lineTo(-16, -6);
  shape.closePath();
  // Lie flat with the tip pointing along +Z.
  // Tilted up a little so it stays readable from a low angle.
  return new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2 - 0.6);
};

const dummy = new THREE.Object3D();
const color = new THREE.Color();
const point = new THREE.Vector3();
const ahead = new THREE.Vector3();

// Draws a curving trail of chevrons from the fighter back toward the nearest convoy.
const ReturnGuideLayer = ({ poseRef }: { poseRef: React.MutableRefObject<DronePose> }) => {
  const side = useRef(0);
  const mesh = useMemo(() => {
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    const built = new THREE.InstancedMesh(chevronGeometry(), material, CHEVRONS);
    built.name = "return-guide";
    built.frustumCulled = false;
    built.renderOrder = 8;
    built.setColorAt(0, color.set(0x7dffa8));
    built.visible = false;
    return built;
  }, []);

  useEffect(
    () => () => {
      returnGuide.active = false;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh]
  );

  useFrame(({ camera, clock }) => {
    const pose = poseRef.current;
    let best = { x: ZONE.x, y: 20, z: ZONE.z };
    let bestDistance = Math.hypot(best.x - pose.x, best.z - pose.z);

    const fighters = getBanditTargets();
    if (mission.stage === "hunt" && fighters.length) {
      // The waypoint follows the nearest enemy fighter.
      bestDistance = Infinity;
      for (const b of fighters) {
        const d = Math.max(1, Math.hypot(b.x - pose.x, b.z - pose.z));
        if (d < bestDistance) {
          bestDistance = d;
          best = { x: b.x, y: b.position.y, z: b.z };
        }
      }
      returnGuide.mode = "bandit";
      returnGuide.inbound = false;
      returnGuide.active = true;
    } else if (mission.stage === "hunt") {
      best = { x: HELIBASE.x, y: 25, z: HELIBASE.z };
      bestDistance = Math.max(1, Math.hypot(best.x - pose.x, best.z - pose.z));
      returnGuide.mode = "hunt";
      returnGuide.inbound = false;
      returnGuide.active = true;
    } else if (mission.stage === "returning" && boatsAlerted()) {
      // The waypoint follows the nearest attack boat.
      bestDistance = Infinity;
      for (const b of getBoatTargets()) {
        const d = Math.max(1, Math.hypot(b.x - pose.x, b.z - pose.z));
        if (d < bestDistance) {
          bestDistance = d;
          best = { x: b.x, y: 10, z: b.z };
        }
      }
      returnGuide.mode = "boat";
      returnGuide.inbound = false;
      returnGuide.active = true;
    } else if (mission.stage === "returning") {
      // Lead to the start of the approach, then down the centerline.
      const dir = nearestApproach(pose.z);
      const before = Math.abs(pose.z - AIRBASE.z) - RUNWAY.length / 2;
      const lined = Math.abs(pose.x - AIRBASE.x) < 700 && before > 600 && Math.cos(pose.yaw) * dir > 0.3;
      const goal = approachPoint(dir, lined ? Math.max(0, before - 900) : APPROACH_ENTRY);
      best = { x: goal.x, y: 320, z: goal.z };
      bestDistance = Math.max(1, Math.hypot(best.x - pose.x, best.z - pose.z));
      returnGuide.mode = "home";
      returnGuide.inbound = false;
      returnGuide.active = true;
    } else {
      let nearest = Infinity;
      for (const v of getVehicles()) {
        if (v.wrecked || v.hostageConvoy || v.parked) continue;
        const d = Math.hypot(v.x - pose.x, v.z - pose.z);
        if (d < nearest) {
          nearest = d;
          best = { x: v.x, y: v.y + 20, z: v.z };
        }
      }
      if (nearest < Infinity) bestDistance = nearest;
      const outside = outsideZone(pose.x, pose.z);
      const sites = getSiteTargets();
      if (!returnGuide.inbound && outside === 0 && sites.length) {
        // Inside the combat zone the waypoint leads to the nearest enemy site.
        bestDistance = Infinity;
        for (const s of sites) {
          const d = Math.max(1, Math.hypot(s.x - pose.x, s.z - pose.z));
          if (d < bestDistance) {
            bestDistance = d;
            best = { x: s.x, y: 30, z: s.z };
          }
        }
        returnGuide.mode = "site";
        returnGuide.active = true;
      } else if (returnGuide.inbound) {
        returnGuide.mode = "inbound";
        returnGuide.inbound = outside > 0;
        returnGuide.active = returnGuide.inbound;
      } else {
        // Coming from site guidance, start the zone warning afresh.
        if (returnGuide.mode !== "return") returnGuide.active = false;
        returnGuide.mode = "return";
        if (!returnGuide.active && outside > MISSION.zoneWarn) {
          returnGuide.active = true;
          returnGuide.warnedAt = performance.now();
        } else if (returnGuide.active && outside < MISSION.zoneClear) {
          returnGuide.active = false;
        }
      }
    }
    // Up close the chevrons would only cover the target.
    mesh.visible = returnGuide.active && returnGuide.mode !== "bandit" && !(returnGuide.mode === "site" && bestDistance < 1200) && !(returnGuide.mode === "hunt" && bestDistance < 1200);
    if (!returnGuide.active) return;

    const fx = Math.sin(pose.yaw);
    const fz = Math.cos(pose.yaw);
    const tx = (best.x - pose.x) / bestDistance;
    const tz = (best.z - pose.z) / bestDistance;
    returnGuide.x = best.x;
    returnGuide.z = best.z;
    returnGuide.distance = bestDistance;
    returnGuide.bearing = Math.atan2(tx * -fz + tz * fx, tx * fx + tz * fz);

    // Trace the route the jet would fly: off the nose, easing into a wide arc onto course.
    const y = fighterFrame.altitude - 35;
    const flow = (clock.elapsedTime * 1.2) % 1;
    const radius = THREE.MathUtils.clamp(bestDistance * 0.45, MIN_TURN_RADIUS, TURN_RADIUS);
    const step = SPACING / SUBSTEPS;
    const maxStep = step / radius;
    // Hold one turning direction when the target is behind, so the arc doesn't flip.
    if (Math.abs(returnGuide.bearing) < 2.6 || !side.current) side.current = returnGuide.bearing > 0 ? -1 : 1;
    let px = pose.x;
    let pz = pose.z;
    let heading = pose.yaw;
    let travelled = 0;
    const advance = (length: number) => {
      const n = Math.max(1, Math.ceil(length / step));
      const d = length / n;
      for (let k = 0; k < n; k++) {
        const goal = Math.atan2(best.x - px, best.z - pz);
        let diff = Math.atan2(Math.sin(goal - heading), Math.cos(goal - heading));
        if (Math.abs(diff) > 2.6) diff = side.current * Math.abs(diff);
        const ease = 0.25 + 0.75 * THREE.MathUtils.smoothstep(travelled, 0, EASE_IN);
        const limit = maxStep * (d / step) * ease;
        // Ease out as the path comes onto course.
        heading += THREE.MathUtils.clamp(diff * (d / 350), -limit, limit);
        px += Math.sin(heading) * d;
        pz += Math.cos(heading) * d;
        travelled += d;
      }
    };
    advance(120 + SPACING * flow);
    for (let i = 0; i < CHEVRONS; i++) {
      const t = (i + flow) / CHEVRONS;
      dummy.position.set(px, y, pz);
      dummy.rotation.set(0, heading, 0);
      const fade = Math.min(1, t * 8) * Math.min(1, (1 - t) * 4);
      dummy.scale.setScalar(Math.max(0.01, fade * (1.1 + t * 1.8)));
      advance(SPACING);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const pulse = 0.6 + 0.4 * Math.sin(clock.elapsedTime * 6 - i * 0.6);
      mesh.setColorAt(i, color.setRGB(0.05, 0.5 + 0.5 * pulse, 0.15));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    point.set(best.x, best.y, best.z);
    const local = camera.worldToLocal(ahead.copy(point));
    if (local.z > -1) {
      returnGuide.marker.x = local.x < 0 ? -2 : 2;
      returnGuide.marker.y = 0;
    } else {
      point.project(camera);
      returnGuide.marker.x = point.x;
      returnGuide.marker.y = point.y;
    }
  });

  return <primitive object={mesh} />;
};

export default ReturnGuideLayer;
