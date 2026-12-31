import { Suspense, useEffect, useRef } from "react";
import { isAerial } from "./viewMode";
import { boatsSunk } from "./boats";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useKeyboardControls } from "@react-three/drei";
import FighterModel from "./FighterModel";
import Afterburner from "./Afterburner";
import WingVapor from "./WingVapor";
import { playGearSound, playManeuverSound, playTouchdownSound, updateEngineSound } from "./soundEffects";
import { AFTERBURNER_SPEED, CRUISE_SPEED, FEET_PER_UNIT, FIGHTER_LENGTH, FIGHTER_NEAR, FIGHTER_SCALE, fighterFrame } from "./fighterFrame";
import { combatState } from "./combatState";
import { getTakeoffStage, inCombat, inTakeoff, isAirborne, isDialogOpen, isHolding, setTakeoffStage } from "./gamePhase";
import { createTakeoff, stepTakeoff, takeoffPosition, takeoffProgress } from "./takeoff";
import { LandingState, alignedApproach, createLanding, stepLanding } from "./landing";
import { collisionAhead, obstacleAt } from "./collision";
import { announce, crashJet, jetDestroyed, loseMission, mission, radioCall, winMission } from "./mission";
import { MISSION } from "./missionConfig";
import { RUNWAY_START } from "./airbaseLayout";
import { HELIBASE } from "./roads";
import { helicopterState } from "./helicopterState";
import { playMissileAlarm } from "./soundEffects";
import { returnGuide } from "./returnGuide";
import LandingGear from "./LandingGear";
import { IS_TOUCH, touchInput } from "./touch";
import { DronePose } from "./WorldMap";

interface Props {
  poseRef?: React.MutableRefObject<DronePose>;
}

// Speeds in world units per second, angles in radians.
const FAST_SPEED = 400;
const BRAKE_SPEED = 190;
const START_ALTITUDE = 320;
const MIN_ALTITUDE = 45;
const MAX_ALTITUDE = 1500;
const SOFT_ZONE = 60;

const MOUSE_SENSITIVITY = 0.0024;
const MAX_MOUSE_DELTA = 200;
const EDGE_ZONE = 0.85;
const KEY_TURN_SPEED = 1.3;
const MAX_AIM_LEAD = 2.5;
const MIN_AIM_PITCH = -0.75;
const MAX_AIM_PITCH = 0.85;

// How hard the jet can turn, and how quickly it rolls into a bank.
const MAX_TURN_RATE = 1.25;
const MAX_PITCH_RATE = 1.1;
const MAX_BANK = 1.2;
const ROLL_RATE = 5;
const AIM_DEAD_ZONE = 0.06;

const CAMERA_DISTANCE = 20 * FIGHTER_SCALE;
const CAMERA_HEIGHT = 7.3 * FIGHTER_SCALE;
const BURNER_PULL = 6 * FIGHTER_SCALE;
const BASE_FOV = 75;
const BURNER_FOV = 8;
const CAMERA_BASE_TILT = -0.16;

type ManeuverKind = "roll" | "loop" | "immelmann";
interface Maneuver {
  kind: ManeuverKind;
  dir: number;
  t: number;
  duration: number;
  radius: number;
  startYaw: number;
  start: THREE.Vector3;
}

const MANEUVERS: Record<string, { kind: ManeuverKind; dir: number }> = {
  KeyQ: { kind: "roll", dir: -1 },
  KeyE: { kind: "roll", dir: 1 },
  KeyG: { kind: "loop", dir: 1 },
  KeyX: { kind: "immelmann", dir: 1 },
};
const NAMES: Record<ManeuverKind, string> = { roll: "AILERON ROLL", loop: "LOOP", immelmann: "IMMELMANN" };

const damp = (current: number, target: number, rate: number, dt: number) =>
  THREE.MathUtils.lerp(current, target, 1 - Math.exp(-rate * dt));
const clamp = THREE.MathUtils.clamp;
const smooth = (t: number) => t * t * (3 - 2 * t);
const approach = (v: number, target: number, step: number) => v + clamp(target - v, -step, step);

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const qYaw = new THREE.Quaternion();
const qPitch = new THREE.Quaternion();
const qRoll = new THREE.Quaternion();
const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const scriptCam = new THREE.Vector3();
const scriptLook = new THREE.Vector3();
const scriptQuat = new THREE.Quaternion();
const lookMatrix = new THREE.Matrix4();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const prevPos = new THREE.Vector3();
const euler = new THREE.Euler();

// Orientation from heading, nose-up pitch and roll. Positive roll drops the left wing.
const orient = (out: THREE.Quaternion, yaw: number, pitch: number, roll: number) =>
  out
    .copy(qYaw.setFromAxisAngle(Y_AXIS, yaw))
    .multiply(qPitch.setFromAxisAngle(X_AXIS, -pitch))
    .multiply(qRoll.setFromAxisAngle(Z_AXIS, roll));

// Where the jet waits while the player is in the drone view.
let held: { x: number; y: number; z: number; yaw: number; speed: number } | null = null;

const FighterController = (props: Props) => {
  const jetRef = useRef<THREE.Group | null>(null);
  const { camera, gl } = useThree();
  const [, getKeys] = useKeyboardControls();

  // Resume where the player was when switching back from the drone view.
  const resume = isAirborne() ? held : null;
  const start = resume ?? props.poseRef?.current ?? { x: 200, z: 500, yaw: 0 };
  const flight = useRef({
    position: new THREE.Vector3(start.x, resume?.y ?? START_ALTITUDE, start.z),
    yaw: start.yaw,
    pitch: 0,
    roll: 0,
    turnRate: 0,
    pitchRate: 0,
    aimYaw: start.yaw,
    aimPitch: 0,
    camYaw: start.yaw,
    camPitch: 0,
    camRoll: 0,
    speed: resume?.speed ?? CRUISE_SPEED,
    burner: 0,
    pull: 0,
    burning: false,
    g: 1,
    maneuver: null as Maneuver | null,
    queued: null as { kind: ManeuverKind; dir: number } | null,
  });

  const mouse = useRef({ deltaX: 0, deltaY: 0, lastX: NaN, lastY: NaN, boost: false, throttle: false, alarm: 0, warned: -100 });
  const takeoff = useRef(
    inTakeoff() && getTakeoffStage() === "ready" ? { ...createTakeoff(), cam: 0, lit: false } : null
  );
  const landing = useRef<LandingState | null>(null);

  useEffect(() => {
    const canvas = gl.domElement;
    const input = mouse.current;
    camera.near = FIGHTER_NEAR;
    camera.updateProjectionMatrix();
    const addDelta = (dx: number, dy: number) => {
      if (isDialogOpen()) return;
      if (Math.abs(dx) > MAX_MOUSE_DELTA || Math.abs(dy) > MAX_MOUSE_DELTA) return;
      input.deltaX += dx;
      input.deltaY += dy;
    };
    const forget = () => {
      input.lastX = NaN;
      input.lastY = NaN;
    };
    const onMouseMove = (event: MouseEvent) => {
      if (IS_TOUCH) return;
      if (document.pointerLockElement === canvas) {
        addDelta(event.movementX, event.movementY);
        return;
      }
      if (event.target instanceof Element && event.target.closest("[data-hud-control]")) {
        forget();
        return;
      }
      if (Number.isFinite(input.lastX)) addDelta(event.clientX - input.lastX, event.clientY - input.lastY);
      input.lastX = event.clientX;
      input.lastY = event.clientY;
    };
    const onMouseDown = (event: MouseEvent) => {
      if (IS_TOUCH || event.button !== 0 || event.target !== canvas || isDialogOpen()) return;
      if (document.pointerLockElement !== canvas) {
        try {
          const request = canvas.requestPointerLock?.() as Promise<void> | undefined;
          request?.catch?.(() => undefined);
        } catch {
          // Pointer lock is unavailable; free mouse movement still steers.
        }
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") input.boost = input.throttle = false;
    };
    const onBlur = () => {
      input.boost = input.throttle = false;
      forget();
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0 || isDialogOpen()) return;
      flight.current.aimPitch += event.deltaY < 0 ? 0.08 : -0.08;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && takeoff.current) {
        event.preventDefault();
        input.throttle = true;
        return;
      }
      if (isDialogOpen()) return;
      if (event.code === "Space") {
        event.preventDefault();
        // A key still held from the takeoff roll doesn't light the afterburner.
        if (!event.repeat) input.boost = true;
      }
      const m = MANEUVERS[event.code];
      if (m && !event.repeat && !event.ctrlKey && !event.metaKey) flight.current.queued = m;
    };
    const onPointerLockChange = forget;

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    document.documentElement.addEventListener("mouseleave", forget);
    document.addEventListener("pointerlockchange", onPointerLockChange);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      document.documentElement.removeEventListener("mouseleave", forget);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      fighterFrame.burner = 0;
      fighterFrame.gear = 0;
      fighterFrame.maneuver = "";
      mission.pullUp = false;
      mission.abandon = 0;
      const lens = camera as THREE.PerspectiveCamera;
      lens.fov = BASE_FOV;
      lens.updateProjectionMatrix();
    };
  }, [gl, camera]);

  // Leaving for the drone view holds the jet where it is; it resumes from there, wings level.
  useEffect(() => {
    const state = flight.current;
    return () => {
      const { x, y, z } = state.position;
      held = isAerial() && isAirborne() ? { x, y, z, yaw: state.yaw, speed: state.speed } : null;
    };
  }, []);

  useFrame((_, delta) => {
    const jet = jetRef.current;
    if (!jet) return;
    const dt = Math.min(delta, 0.05);
    const keys = IS_TOUCH ? { ...getKeys(), backward: touchInput.brake } : getKeys();
    const input = mouse.current;
    const s = flight.current;

    // Places the jet and publishes its state during scripted flight.
    const publish = (yaw: number, pitch: number, roll: number, speed: number, burner: number, gear: number) => {
      if (dt > 0) fighterFrame.velocity.subVectors(s.position, prevPos).divideScalar(dt);
      orient(jet.quaternion, yaw, pitch, roll);
      jet.position.copy(s.position);
      jet.updateMatrixWorld();
      fighterFrame.matrix.copy(jet.matrixWorld);
      fighterFrame.speed = speed;
      fighterFrame.altitude = Math.max(0, s.position.y - RUNWAY_START.y);
      fighterFrame.heading = yaw;
      fighterFrame.burner = burner;
      fighterFrame.gForce = 1;
      fighterFrame.gear = gear;
      fighterFrame.maneuver = "";
      fighterFrame.aim.x = fighterFrame.aim.y = 0;
      if (props.poseRef) props.poseRef.current = { x: s.position.x, y: s.position.y, z: s.position.z, yaw };
    };
    // Blends between a cinematic offset and the chase camera.
    const scriptCamera = (yaw: number, orbit: number, reach: number, lift: number, blend: number, rumble: number) => {
      const a = yaw + orbit;
      scriptCam.set(-Math.sin(a) * reach, lift, -Math.cos(a) * reach).add(s.position);
      scriptCam.y = Math.max(scriptCam.y, RUNWAY_START.y + 1);
      scriptLook.set(s.position.x + Math.sin(yaw) * 8, s.position.y + 4, s.position.z + Math.cos(yaw) * 8);
      const se = Math.sin(CAMERA_BASE_TILT), ce = Math.cos(CAMERA_BASE_TILT);
      const sy = Math.sin(yaw), cy = Math.cos(yaw);
      forward.set(sy * ce, se, cy * ce);
      up.set(-sy * se, ce, -cy * se);
      camera.position.copy(s.position).addScaledVector(forward, -CAMERA_DISTANCE).addScaledVector(up, CAMERA_HEIGHT);
      scriptQuat.setFromEuler(euler.set(CAMERA_BASE_TILT, yaw + Math.PI, 0, "YXZ"));
      camera.position.lerpVectors(scriptCam, camera.position, blend);
      camera.quaternion.setFromRotationMatrix(lookMatrix.lookAt(camera.position, scriptLook, WORLD_UP));
      camera.quaternion.slerp(scriptQuat, blend);
      if (rumble > 0) {
        camera.rotateX((Math.random() - 0.5) * rumble);
        camera.rotateY((Math.random() - 0.5) * rumble);
      }
      camera.updateMatrixWorld();
    };

    const auto = takeoff.current;
    if (auto) {
      input.deltaX = input.deltaY = 0;
      input.boost = false;
      s.queued = null;
      prevPos.copy(s.position);
      stepTakeoff(auto, dt, input.throttle);
      if (auto.auto) setTakeoffStage("rolling");
      takeoffPosition(auto, s.position);
      publish(0, auto.pitch, 0, auto.speed, auto.burner, auto.gear);
      fighterFrame.gForce = 1 + auto.climb * 4;
      fighterFrame.takeoffStep = auto.step;
      fighterFrame.takeoffProgress = takeoffProgress(auto);
      fighterFrame.throttling = input.throttle;
      updateEngineSound(0.05 + auto.throttle * 0.95, auto.burner);
      // Stay behind the jet, easing out to the chase camera during the climb.
      auto.cam = damp(auto.cam, smooth(clamp(auto.speed / 150, 0, 1)), 2.5, dt);
      const blend = smooth(clamp(auto.airTime / 3.5, 0, 1));
      const rumble = auto.airTime > 0 ? 0.001 * (1 - blend) : auto.throttle * 0.001 + auto.speed * 0.000015;
      scriptCamera(0, 0, 40 + auto.cam * 10, 10 + auto.cam * 4, blend, rumble);

      if (auto.done) {
        takeoff.current = null;
        s.speed = auto.speed;
        s.burner = auto.burner;
        s.yaw = s.aimYaw = s.camYaw = 0;
        s.pitch = s.aimPitch = s.camPitch = 0;
        fighterFrame.gear = 0;
        returnGuide.inbound = true;
        setTakeoffStage("airborne");
      }
      return;
    }

    const land = landing.current;
    if (land) {
      input.deltaX = input.deltaY = 0;
      input.boost = false;
      s.queued = null;
      prevPos.copy(s.position);
      const wasAir = land.ground < 0;
      stepLanding(land, dt);
      if (wasAir && land.ground >= 0) {
        combatState.shake = 0.5;
        playTouchdownSound();
      }
      s.position.set(land.x, land.y, land.z);
      s.burner = damp(s.burner, 0, 4, dt);
      publish(land.yaw, land.pitch, land.roll, land.speed, s.burner, land.gear);
      fighterFrame.takeoffStep = land.step;
      // Power held on the approach, then the engines spool down through the roll-out.
      updateEngineSound(land.ground < 0 ? 0.6 : Math.max(0.05, 0.5 - land.ground * 0.08));
      const blend = 1 - smooth(clamp(land.t / 2.5, 0, 1));
      const orbit = land.dir * (land.ground < 0 ? 0.4 : 0.4 + smooth(clamp(land.ground / 5, 0, 1)) * 0.9);
      combatState.shake = damp(combatState.shake, 0, 4, dt);
      scriptCamera(land.yaw, orbit, 55, 9, blend, combatState.shake * 0.02);
      if (land.done && getTakeoffStage() === "landing") {
        if (mission.stage === "returning") winMission();
        else loseMission("abandon");
      }
      return;
    }

    if (getTakeoffStage() === "ended") {
      input.deltaX = input.deltaY = 0;
      s.queued = null;
      fighterFrame.burner = 0;
      fighterFrame.gForce = 1;
      updateEngineSound(0);
      const t = mission.endTime;
      if (jetDestroyed()) {
        jet.visible = false;
        const c = mission.crashAt;
        const a = s.yaw + 0.6 + t * 0.12;
        camera.position.set(c.x - Math.sin(a) * 220, Math.max(c.y, 0) + 70 + t * 6, c.z - Math.cos(a) * 220);
        camera.lookAt(c.x, c.y + 10, c.z);
      } else if (mission.loss === "extracted") {
        jet.visible = false;
        const h = helicopterState;
        const a = 2.6 + t * 0.06;
        camera.position.set(h.x + Math.sin(a) * 90, h.y + 18, h.z + Math.cos(a) * 90);
        camera.lookAt(h.x, h.y + 8, h.z);
        if (props.poseRef) props.poseRef.current = { x: HELIBASE.x, y: 100, z: HELIBASE.z, yaw: 0 };
      } else {
        // Glide on with no input while the scene plays out.
        s.position.addScaledVector(fighterFrame.velocity, dt);
        s.position.y = Math.max(s.position.y, 80);
        camera.position.addScaledVector(fighterFrame.velocity, dt);
        jet.position.copy(s.position);
        jet.updateMatrixWorld();
        fighterFrame.matrix.copy(jet.matrixWorld);
      }
      if (combatState.shake > 0.001) {
        camera.rotateX((Math.random() - 0.5) * combatState.shake * 0.03);
        combatState.shake = damp(combatState.shake, 0, 3, dt);
      }
      camera.updateMatrixWorld();
      return;
    }

    if (isDialogOpen()) {
      input.boost = false;
      input.lastX = NaN;
    }

    // Throttle.
    let targetSpeed = CRUISE_SPEED;
    if (keys.forward) targetSpeed = FAST_SPEED;
    if (input.boost) targetSpeed = AFTERBURNER_SPEED;
    if (keys.backward) targetSpeed = BRAKE_SPEED;
    const burning = input.boost && !keys.backward;
    if (burning && !s.burning) {
      combatState.shake = Math.max(combatState.shake, 0.25);
    }
    s.burning = burning;
    s.burner = damp(s.burner, burning ? 1 : 0, burning ? 6 : 3, dt);
    s.pull = damp(s.pull, burning ? 1 : 0, burning ? 2.2 : 1.6, dt);

    // Start a queued maneuver.
    const radius = clamp(s.speed * 0.45, 120, 180);
    // No room for another climb near the ceiling.
    if (s.queued && s.queued.kind !== "roll" && s.position.y + radius * 2 > MAX_ALTITUDE + 300) s.queued = null;
    if (s.queued && !s.maneuver) {
      const { kind, dir } = s.queued;
      const duration = kind === "roll" ? 0.9 : kind === "loop" ? (2 * Math.PI * radius) / s.speed : (Math.PI * radius) / s.speed + 0.7;
      s.maneuver = { kind, dir, t: 0, duration, radius, startYaw: s.yaw, start: s.position.clone() };
      playManeuverSound();
    }
    s.queued = null;
    const m = s.maneuver;
    const looping = !!m && m.kind !== "roll";

    // The mouse moves an aim point and the jet flies toward it.
    if (!looping) {
      s.aimYaw -= input.deltaX * MOUSE_SENSITIVITY;
      s.aimPitch -= input.deltaY * MOUSE_SENSITIVITY;
      if (!document.pointerLockElement && Number.isFinite(input.lastX)) {
        const offset = (input.lastX / window.innerWidth) * 2 - 1;
        const edge = clamp((Math.abs(offset) - EDGE_ZONE) / (1 - EDGE_ZONE), 0, 1);
        s.aimYaw -= Math.sign(offset) * edge * KEY_TURN_SPEED * dt;
      }
      const keyTurn = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      s.aimYaw += keyTurn * KEY_TURN_SPEED * 1.2 * dt;
      if (keys.up) s.aimPitch += 0.9 * dt;
      if (keys.down) s.aimPitch -= 0.9 * dt;
      if (IS_TOUCH) {
        // The stick commands a turn rate and a climb angle, and the jet levels off when released.
        const live = !isDialogOpen();
        const sx = live ? touchInput.x : 0;
        const sy = live ? touchInput.y : 0;
        const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 1.4);
        s.aimYaw = s.yaw - curve(sx) * 0.6;
        const want = sy < 0 ? -curve(sy) * 0.6 : -curve(sy) * 0.5;
        s.aimPitch = damp(s.aimPitch, want, 6, dt);
      }
      s.aimYaw = clamp(s.aimYaw, s.yaw - MAX_AIM_LEAD, s.yaw + MAX_AIM_LEAD);
      s.aimPitch = clamp(s.aimPitch, MIN_AIM_PITCH, MAX_AIM_PITCH);
    }
    input.deltaX = 0;
    input.deltaY = 0;

    let extraRoll = 0;
    let g = 1;
    const before = aimPoint.copy(s.position);
    const prevX = before.x, prevY = before.y, prevZ = before.z;

    if (m && looping) {
      m.t = Math.min(1, m.t + dt / m.duration);
      const arcShare = m.kind === "loop" ? 1 : 1 - 0.7 / m.duration;
      const arc = Math.min(1, m.t / arcShare) * (m.kind === "loop" ? Math.PI * 2 : Math.PI);
      const ahead = Math.sin(arc) * m.radius;
      const fx = Math.sin(m.startYaw);
      const fz = Math.cos(m.startYaw);
      s.position.set(m.start.x + fx * ahead, m.start.y + (1 - Math.cos(arc)) * m.radius, m.start.z + fz * ahead);
      s.roll = damp(s.roll, 0, 8, dt);
      let roll = s.roll;
      if (m.kind === "immelmann" && m.t > arcShare) {
        // Roll upright at the top while flying on in the new direction.
        const k = (m.t - arcShare) / (1 - arcShare);
        const run = k * 0.7 * s.speed;
        s.position.x -= fx * run;
        s.position.z -= fz * run;
        roll = Math.PI * smooth(k);
      } else {
        g = 6.5;
      }
      orient(jet.quaternion, m.startYaw, arc, roll);
      if (m.t >= 1) {
        s.yaw = m.kind === "immelmann" ? m.startYaw + Math.PI : m.startYaw;
        s.pitch = 0;
        s.roll = 0;
        s.turnRate = s.pitchRate = 0;
        s.aimYaw = s.camYaw = s.yaw;
        s.aimPitch = s.camPitch = 0;
        s.maneuver = null;
        orient(jet.quaternion, s.yaw, 0, 0);
      }
    } else {
      // Braking tightens the turn; afterburner widens it.
      const agility = keys.backward ? 1.35 : 1 - 0.25 * s.burner;
      const maxTurn = MAX_TURN_RATE * agility;
      const yawError = s.aimYaw - s.yaw;

      // The jet rolls into the turn first, and the bank is what turns it.
      const wantTurn = clamp(yawError * 2.6, -maxTurn, maxTurn);
      const wantRoll = -(wantTurn / MAX_TURN_RATE) * MAX_BANK;
      s.roll = approach(s.roll, clamp(wantRoll, -MAX_BANK, MAX_BANK), ROLL_RATE * dt);
      const bankTurn = (-s.roll / MAX_BANK) * MAX_TURN_RATE;
      // A little rudder authority for fine aiming.
      const rudder = clamp(wantTurn, -0.25, 0.25);
      s.turnRate = damp(s.turnRate, bankTurn * 0.85 + rudder * 0.6, 10, dt);
      s.yaw += s.turnRate * dt;

      // Climb or dive along the aim, leveling off near the floor and ceiling.
      const excess = Math.sign(s.aimPitch) * Math.max(0, Math.abs(s.aimPitch) - AIM_DEAD_ZONE);
      let wantPitch = excess * 1.1;
      const floor = clamp((s.position.y - MIN_ALTITUDE) / (SOFT_ZONE * 2), 0, 1);
      const ceiling = clamp((MAX_ALTITUDE - s.position.y) / (SOFT_ZONE * 2), 0, 1);
      // Only training keeps the jet off the ground automatically.
      if (wantPitch < 0 && !inCombat()) wantPitch *= floor;
      if (wantPitch > 0) wantPitch *= ceiling;
      const wantPitchRate = clamp((wantPitch - s.pitch) * 3.5, -MAX_PITCH_RATE * agility, MAX_PITCH_RATE * agility);
      s.pitchRate = damp(s.pitchRate, wantPitchRate, 8, dt);
      s.pitch += s.pitchRate * dt;

      g = 1 + (Math.abs(s.turnRate) + Math.max(0, s.pitchRate)) * (s.speed / 300) * 5;

      // Climbing bleeds speed, diving gains it, hard turns cost energy.
      const energy = targetSpeed * (1 - s.pitch * 0.25) * (1 - Math.min(0.2, Math.abs(s.turnRate) * 0.1));
      s.speed = damp(s.speed, energy, burning ? 1.6 : 1.2, dt);

      const flat = isHolding() ? 0 : Math.cos(s.pitch) * s.speed;
      s.position.x += Math.sin(s.yaw) * flat * dt;
      s.position.z += Math.cos(s.yaw) * flat * dt;
      s.position.y += Math.sin(s.pitch) * s.speed * dt;
      if (!inCombat()) s.position.y = Math.max(MIN_ALTITUDE, s.position.y);

      if (m) {
        m.t = Math.min(1, m.t + dt / m.duration);
        extraRoll = m.dir * Math.PI * 2 * smooth(m.t);
        // Drift sideways a little through the roll.
        const side = Math.sin(m.t * Math.PI) * 60 * dt * -m.dir;
        s.position.x += Math.cos(s.yaw) * side;
        s.position.z -= Math.sin(s.yaw) * side;
        g += 2;
        if (m.t >= 1) s.maneuver = null;
      }
      // Pull the nose slightly into the turn.
      const slip = clamp(s.turnRate * 0.06, -0.1, 0.1);
      orient(jet.quaternion, s.yaw + slip, s.pitch + clamp(s.aimPitch - s.pitch, -0.3, 0.3) * 0.4, s.roll + extraRoll);
    }

    s.g = damp(s.g, Math.min(9, g), 5, dt);
    fighterFrame.maneuver = s.maneuver ? NAMES[s.maneuver.kind] : "";
    fighterFrame.gForce = s.g;

    const power = clamp((s.speed - BRAKE_SPEED) / (FAST_SPEED - BRAKE_SPEED), 0, 1);
    updateEngineSound(0.3 + power * 0.3 + Math.min(1, s.g / 9) * 0.15, s.burner);

    jet.position.copy(s.position);
    jet.updateMatrixWorld();
    fighterFrame.matrix.copy(jet.matrixWorld);
    if (dt > 0) {
      fighterFrame.velocity.set(s.position.x - prevX, s.position.y - prevY, s.position.z - prevZ).divideScalar(dt);
    }
    forward.set(0, 0, 1).applyQuaternion(jet.quaternion);
    const heading = looping ? Math.atan2(forward.x, forward.z) : s.yaw;
    fighterFrame.speed = s.speed;
    fighterFrame.altitude = s.position.y;
    fighterFrame.heading = heading;
    fighterFrame.burner = s.burner;
    if (props.poseRef) props.poseRef.current = { x: s.position.x, y: s.position.y, z: s.position.z, yaw: s.yaw };

    if (inCombat()) {
      const p = s.position;
      const hit = obstacleAt(p.x, p.y, p.z);
      if (hit) {
        crashJet(p, hit);
        return;
      }
      const low = p.y * FEET_PER_UNIT < MISSION.pullUpAltitude;
      mission.pullUp = !looping && (low || collisionAhead(p, fighterFrame.velocity, MISSION.pullUpWarning));
      input.alarm -= dt;
      if (mission.pullUp && input.alarm <= 0) {
        playMissileAlarm();
        input.alarm = 0.6;
      }

      const approach = looping ? 0 : alignedApproach(p.x, p.y, p.z, s.yaw);
      let capture = false;
      if (mission.stage === "returning") {
        // Landing is only cleared once the attack boats are sunk.
        capture = approach !== 0 && boatsSunk();
        if (approach && !capture && mission.time - input.warned > 8) {
          input.warned = mission.time;
          announce("SINK THE ATTACK BOATS BEFORE LANDING");
        }
      }
      else if (approach && mission.time > MISSION.abandonGrace) {
        if (mission.time - input.warned > 10) {
          input.warned = mission.time;
          radioCall("abandon-warning");
        }
        mission.abandon += dt;
        capture = mission.abandon >= MISSION.abandonHold;
      } else mission.abandon = 0;
      if (capture && approach) {
        landing.current = createLanding(approach, p, s.yaw, s.pitch, s.roll, s.speed);
        s.maneuver = null;
        mission.pullUp = false;
        mission.abandon = 0;
        combatState.autoFire = false;
        if (mission.stage === "returning") radioCall("cleared-land");
        setTakeoffStage("landing");
        playGearSound();
      }
    }

    const distance = CAMERA_DISTANCE + BURNER_PULL * s.pull;
    const height = CAMERA_HEIGHT + FIGHTER_SCALE * s.pull;
    if (looping && s.maneuver) {
      // Ride along behind the jet through the loop.
      up.set(0, 1, 0).applyQuaternion(jet.quaternion);
      camera.position.copy(s.position).addScaledVector(forward, -distance * 1.2).addScaledVector(up, height);
      camera.quaternion.copy(jet.quaternion).multiply(qYaw.setFromAxisAngle(Y_AXIS, Math.PI));
      camera.rotateX(CAMERA_BASE_TILT);
    } else {
      // The camera looks between the nose and the aim point, and leans a little with the bank.
      const lead = clamp((s.aimYaw - s.yaw) * 0.5, -0.45, 0.45);
      s.camYaw = damp(s.camYaw, s.yaw + lead, 8, dt);
      s.camPitch = damp(s.camPitch, s.aimPitch, 8, dt);
      s.camRoll = damp(s.camRoll, s.roll * 0.22, 4, dt);
      const elevation = CAMERA_BASE_TILT + s.camPitch;
      const sy = Math.sin(s.camYaw), cy = Math.cos(s.camYaw);
      const se = Math.sin(elevation), ce = Math.cos(elevation);
      forward.set(sy * ce, se, cy * ce);
      up.set(-sy * se, ce, -cy * se);
      camera.position.copy(s.position).addScaledVector(forward, -distance).addScaledVector(up, height);
      camera.position.y = Math.max(camera.position.y, 12);
      camera.rotation.set(elevation, s.camYaw + Math.PI, -s.camRoll, "YXZ");
    }

    const lens = camera as THREE.PerspectiveCamera;
    // Keep enough width in view on portrait screens.
    const fov = (lens.aspect < 1 ? 90 : IS_TOUCH ? 68 : BASE_FOV) + BURNER_FOV * s.pull;
    if (Math.abs(lens.fov - fov) > 0.01) {
      lens.fov = fov;
      lens.updateProjectionMatrix();
    }
    const buffet = s.burner * 0.0025 + Math.max(0, s.g - 5) * 0.0008;
    if (buffet > 0.0002) {
      camera.rotation.x += (Math.random() - 0.5) * buffet;
      camera.rotation.y += (Math.random() - 0.5) * buffet;
    }
    if (combatState.shake > 0.001) {
      const amount = combatState.shake * 0.025;
      camera.rotation.x += (Math.random() - 0.5) * amount;
      camera.rotation.y += (Math.random() - 0.5) * amount;
      combatState.shake = damp(combatState.shake, 0, 4, dt);
    }
    camera.updateMatrixWorld();

    const aimEl = CAMERA_BASE_TILT + s.aimPitch;
    aimPoint
      .set(Math.sin(s.aimYaw) * Math.cos(aimEl), Math.sin(aimEl), Math.cos(s.aimYaw) * Math.cos(aimEl))
      .multiplyScalar(2000)
      .add(camera.position)
      .project(camera);
    fighterFrame.aim.x = looping ? 0 : clamp(aimPoint.x, -0.9, 0.9);
    fighterFrame.aim.y = looping ? 0 : clamp(aimPoint.y, -0.9, 0.9);
  });

  return (
    <group ref={jetRef}>
      <Suspense fallback={null}>
        <FighterModel length={FIGHTER_LENGTH} />
        <Afterburner />
      </Suspense>
      <LandingGear />
      <WingVapor />
    </group>
  );
};

export default FighterController;
