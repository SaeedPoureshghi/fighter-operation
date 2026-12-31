import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import armyGeometry from "./assets/army.simplified.json";
import { BOAT_LENGTH, Boat, boats, boatsAlerted, updateBoats } from "./boats";
import { SEA_LEVEL } from "./coast";
import { CombatEffects } from "./combatEffects";
import { combatState } from "./combatState";
import { fighterFrame } from "./fighterFrame";
import { isAirborne } from "./gamePhase";
import { MISSION } from "./missionConfig";
import { mission } from "./mission";
import { prepareModel } from "./modelPrep";
import { applyRunAnimation } from "./soldierAnimation";
import { playBoatGunSound, playHullHitSound, playVehicleBlastSound } from "./soundEffects";
import type { DronePose } from "./WorldMap";

const BOAT_URL = `${import.meta.env.BASE_URL}models/patrol_boat.glb`;
const ARMY_URL = `${import.meta.env.BASE_URL}models/army.glb`;

const CREW_HEIGHT = 4.4;
// Where the crew stand, as shares of the boat's length: the gunner on the bow, the driver aft.
const GUNNER = new THREE.Vector3(0, 0.2, 0.3);
const DRIVER = new THREE.Vector3(0, 0.18, -0.3);
const WAKE_POINTS = 28;
const ROUND_SPEED = 1100;
const SHOT_INTERVAL = 0.1;

interface Round {
  position: THREE.Vector3;
  direction: THREE.Vector3;
  traveled: number;
  range: number;
  strikes: boolean;
}

const player = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const aim = new THREE.Vector3();
const spot = new THREE.Vector3();
const still = new THREE.Vector3();
const dummy = new THREE.Object3D();

const createWake = () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(WAKE_POINTS * 6), 3));
  const colors = new Float32Array(WAKE_POINTS * 8);
  for (let i = 0; i < WAKE_POINTS; i++) {
    const alpha = 0.5 * (1 - i / (WAKE_POINTS - 1));
    colors.set([1, 1, 1, alpha, 1, 1, 1, alpha], i * 8);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4));
  const index: number[] = [];
  for (let i = 0; i < WAKE_POINTS - 1; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geometry.setIndex(index);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, trail: [] as THREE.Vector2[], timer: 0 };
};

const Flotilla = ({ poseRef }: { poseRef: React.MutableRefObject<DronePose> }) => {
  const hull = useGLTF(BOAT_URL) as unknown as GLTF;
  const army = useGLTF(ARMY_URL) as unknown as GLTF;
  const groups = useRef<(THREE.Group | null)[]>([]);
  const rounds = useRef<Round[]>([]);
  const sunk = useRef(new Set<string>());
  const fx = useMemo(() => new CombatEffects(), []);
  const wakes = useMemo(() => boats.map(createWake), []);

  const crew = useMemo(() => {
    const model = prepareModel(army, armyGeometry);
    applyRunAnimation(model.material, model.height);
    const count = Math.max(1, boats.length * 2);
    // Standing still: the soldier shader needs a pose for every instance.
    const pose = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) pose[i * 4 + 3] = 1;
    model.geometry.setAttribute("runState", new THREE.InstancedBufferAttribute(pose, 4));
    model.geometry.setAttribute("blastState", new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2));
    const mesh = new THREE.InstancedMesh(model.geometry, model.material, count);
    mesh.frustumCulled = false;
    return { mesh, scale: CREW_HEIGHT / model.height };
  }, [army]);

  useEffect(
    () => () => {
      fx.dispose();
      crew.mesh.dispose();
      for (const wake of wakes) {
        wake.mesh.geometry.dispose();
        (wake.mesh.material as THREE.Material).dispose();
      }
    },
    [fx, crew, wakes]
  );

  const placeCrew = (index: number, group: THREE.Group, at: THREE.Vector3, yaw: number, visible: boolean) => {
    dummy.position.copy(at).multiplyScalar(BOAT_LENGTH);
    group.localToWorld(dummy.position);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.setScalar(visible ? crew.scale : 0);
    dummy.updateMatrix();
    crew.mesh.setMatrixAt(index, dummy.matrix);
  };

  const shoot = (b: Boat, dt: number, group: THREE.Group, distance: number) => {
    if (b.burst <= 0) {
      b.pause -= dt;
      if (b.pause > 0) return;
      b.burst = 0.7 + Math.random() * 0.8;
      b.pause = 0.8 + Math.random() * 1.6;
    }
    b.burst -= dt;
    b.nextShot -= dt;
    if (b.nextShot > 0) return;
    b.nextShot = SHOT_INTERVAL;
    muzzle.copy(GUNNER).multiplyScalar(BOAT_LENGTH);
    muzzle.y += CREW_HEIGHT * 0.8;
    group.localToWorld(muzzle);
    // Lead the jet; about a third of the rounds find the airframe.
    const strikes = Math.random() < 0.35;
    aim.copy(player).addScaledVector(fighterFrame.velocity, distance / ROUND_SPEED);
    if (!strikes) aim.add(spot.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(90));
    const direction = aim.clone().sub(muzzle);
    const range = direction.length();
    direction.divideScalar(range);
    rounds.current.push({ position: muzzle.clone(), direction, traveled: 0, range: strikes ? range : range + 500, strikes });
    fx.muzzleFlash(muzzle, direction, b.velocity);
    playBoatGunSound(distance);
  };

  useFrame(({ camera, gl, clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const pose = poseRef.current;
    player.set(pose.x, pose.y, pose.z);
    const airborne = isAirborne();
    if (airborne) updateBoats(dt, player);
    const time = clock.elapsedTime;

    boats.forEach((b, i) => {
      const group = groups.current[i];
      if (!group) return;
      // A sinking boat rolls over and slides under.
      const sinking = b.destroyed ? b.wreckTime : 0;
      group.visible = sinking < 6;
      group.position.set(b.x, SEA_LEVEL - 0.8 + Math.sin(time * 6 + i * 2) * 0.35 - sinking * 2.2, b.z);
      group.rotation.set(-0.06 - Math.sin(time * 4 + i) * 0.025 + sinking * 0.12, b.heading, -b.lean + sinking * 0.2, "YXZ");
      group.updateMatrixWorld();

      const distance = Math.hypot(player.x - b.x, player.y - b.y, player.z - b.z);
      const bearing = Math.atan2(player.x - b.x, player.z - b.z);
      const engaged = !b.destroyed && airborne && mission.stage === "returning" && boatsAlerted() && distance < MISSION.boatFireRange;
      placeCrew(i * 2, group, GUNNER, engaged ? bearing : b.heading, !b.destroyed);
      placeCrew(i * 2 + 1, group, DRIVER, b.heading, !b.destroyed);
      if (engaged) shoot(b, dt, group, distance);
      if (b.destroyed) {
        if (!sunk.current.has(b.id)) {
          sunk.current.add(b.id);
          fx.airburst(spot.copy(group.position).setY(SEA_LEVEL + 8).clone(), 1.6);
          fx.splash(spot.copy(group.position).setY(SEA_LEVEL).clone(), 5);
          playVehicleBlastSound(b.wreckTime + camera.position.distanceTo(group.position) * 0.3, 0);
        }
        b.smokeTimer -= dt;
        if (b.smokeTimer <= 0 && sinking < 6) {
          b.smokeTimer = 0.08;
          fx.launcherFire(spot.copy(group.position).setY(SEA_LEVEL + 4), b.wreckTime, 1);
        }
      }

      // Foam trail behind the stern.
      const wake = wakes[i];
      wake.timer -= dt;
      if (wake.timer <= 0) {
        wake.timer = 0.09;
        wake.trail.unshift(new THREE.Vector2(b.x, b.z));
        wake.trail.length = Math.min(wake.trail.length, WAKE_POINTS);
      }
      const positions = wake.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let p = 0; p < WAKE_POINTS; p++) {
        const at = wake.trail[Math.min(p, wake.trail.length - 1)];
        const next = wake.trail[Math.min(p + 1, wake.trail.length - 1)];
        const from = wake.trail[Math.max(0, Math.min(p, wake.trail.length - 1) - 1)];
        const dx = from.x - next.x;
        const dz = from.y - next.y;
        const length = Math.hypot(dx, dz) || 1;
        const half = 2.2 + p * 0.45;
        positions.setXYZ(p * 2, at.x - (dz / length) * half, SEA_LEVEL + 0.5, at.y + (dx / length) * half);
        positions.setXYZ(p * 2 + 1, at.x + (dz / length) * half, SEA_LEVEL + 0.5, at.y - (dx / length) * half);
      }
      positions.needsUpdate = true;
      wake.mesh.visible = b.speed > 6;
    });
    crew.mesh.instanceMatrix.needsUpdate = true;

    for (let i = rounds.current.length - 1; i >= 0; i--) {
      const round = rounds.current[i];
      const step = ROUND_SPEED * dt;
      round.position.addScaledVector(round.direction, step);
      round.traveled += step;
      if (round.traveled < round.range) {
        fx.tracer(round.position, round.direction, round.traveled, true);
        continue;
      }
      rounds.current.splice(i, 1);
      // Strikes only rattle the airframe: they do no damage.
      if (round.strikes && airborne) {
        spot.copy(player).add(still.set(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).multiplyScalar(12));
        fx.scaled(spot, 0.35, (sparks) => sparks.targetImpact(spot, round.direction, 0));
        playHullHitSound((Math.random() - 0.5) * 1.2);
        combatState.shake = Math.max(combatState.shake, 0.12);
      }
    }
    fx.update(dt, camera, gl.domElement.height);
  });

  return (
    <>
      <primitive object={fx.group} />
      <primitive object={crew.mesh} />
      {wakes.map((wake, i) => (
        <primitive key={i} object={wake.mesh} />
      ))}
      {boats.map((b, i) => (
        <group key={b.id} ref={(group) => (groups.current[i] = group)}>
          <primitive object={hull.scene.clone()} scale={BOAT_LENGTH} />
        </group>
      ))}
    </>
  );
};

// The model is only downloaded once the flight home begins.
const BoatLayer = ({ poseRef }: { poseRef: React.MutableRefObject<DronePose> }) => {
  const [needed, setNeeded] = useState(false);
  useFrame(() => {
    if (!needed && mission.stage === "returning" && boats.length) setNeeded(true);
  });
  return needed ? (
    <Suspense fallback={null}>
      <Flotilla poseRef={poseRef} />
    </Suspense>
  ) : null;
};

export default BoatLayer;
