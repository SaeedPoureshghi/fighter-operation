import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useKeyboardControls } from "@react-three/drei";
import { combatState } from "./combatState";
import { isDialogOpen } from "./gamePhase";
import { FIGHTER_NEAR } from "./fighterFrame";
import { IS_TOUCH, touchInput } from "./touch";
import { updateEngineSound } from "./soundEffects";
import { GROUND_HEIGHT } from "./desertWorld";
import { aerialTelemetry } from "./viewMode";
import { DronePose } from "./WorldMap";

const ALTITUDE = 6000;
const ORBIT_RADIUS = 3200;
const ORBIT_SPEED = 0.02;
// Narrow lens keeps the ground readable from this height.
const BASE_FOV = 9;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 6;
const KEY_PAN_SPEED = 0.6;
const MAX_MOUSE_DELTA = 200;
const EDGE_ZONE = 0.9;

const damp = (current: number, target: number, rate: number, dt: number) =>
  THREE.MathUtils.lerp(current, target, 1 - Math.exp(-rate * dt));

// High-altitude gunship camera that slowly circles a point on the ground.
const AerialController = ({ poseRef }: { poseRef: React.MutableRefObject<DronePose> }) => {
  const { camera, gl } = useThree();
  const [, getKeys] = useKeyboardControls();
  const perspective = camera as THREE.PerspectiveCamera;

  const state = useRef({
    focus: new THREE.Vector3(poseRef.current.x, GROUND_HEIGHT, poseRef.current.z),
    target: new THREE.Vector3(poseRef.current.x, GROUND_HEIGHT, poseRef.current.z),
    orbit: poseRef.current.yaw,
    zoom: 1,
    targetZoom: 1,
    time: 0,
  });
  const mouse = useRef({ dx: 0, dy: 0, lastX: NaN, lastY: NaN });

  useEffect(() => {
    const canvas = gl.domElement;
    const input = mouse.current;
    perspective.near = 500;
    perspective.updateProjectionMatrix();

    const addDelta = (dx: number, dy: number) => {
      if (isDialogOpen()) return;
      if (Math.abs(dx) > MAX_MOUSE_DELTA || Math.abs(dy) > MAX_MOUSE_DELTA) return;
      input.dx += dx;
      input.dy += dy;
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
      if (IS_TOUCH || event.button !== 0 || event.target !== canvas || document.pointerLockElement === canvas) return;
      if (isDialogOpen()) return;
      try {
        const request = canvas.requestPointerLock?.() as Promise<void> | undefined;
        request?.catch?.(() => undefined);
      } catch {
        // Free mouse movement still pans.
      }
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY === 0 || isDialogOpen()) return;
      const s = state.current;
      s.targetZoom = THREE.MathUtils.clamp(s.targetZoom * (event.deltaY < 0 ? 1.2 : 1 / 1.2), MIN_ZOOM, MAX_ZOOM);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("wheel", onWheel, { passive: false });
    document.documentElement.addEventListener("mouseleave", forget);
    document.addEventListener("pointerlockchange", forget);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("wheel", onWheel);
      document.documentElement.removeEventListener("mouseleave", forget);
      document.removeEventListener("pointerlockchange", forget);
      perspective.fov = 75;
      perspective.near = FIGHTER_NEAR;
      perspective.updateProjectionMatrix();
    };
  }, [gl, perspective]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const keys = getKeys();
    const s = state.current;
    const input = mouse.current;

    if (IS_TOUCH) {
      // Dragging pulls the ground along under the finger.
      input.dx -= touchInput.panX;
      input.dy -= touchInput.panY;
      s.targetZoom = THREE.MathUtils.clamp(s.targetZoom * touchInput.zoom, MIN_ZOOM, MAX_ZOOM);
      touchInput.panX = touchInput.panY = 0;
      touchInput.zoom = 1;
    }
    if (keys.up) s.targetZoom = Math.min(MAX_ZOOM, s.targetZoom * (1 + dt * 1.5));
    if (keys.down) s.targetZoom = Math.max(MIN_ZOOM, s.targetZoom / (1 + dt * 1.5));
    s.zoom = damp(s.zoom, s.targetZoom, 8, dt);

    const fov = BASE_FOV / s.zoom;
    if (Math.abs(perspective.fov - fov) > 1e-4) {
      perspective.fov = fov;
      perspective.updateProjectionMatrix();
    }

    // Pan in screen space so the ground tracks the mouse at any zoom.
    const range = Math.hypot(ALTITUDE, ORBIT_RADIUS);
    const viewHeight = 2 * range * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const perPixel = viewHeight / window.innerHeight;
    let right = input.dx * perPixel;
    let forward = -input.dy * perPixel;
    input.dx = 0;
    input.dy = 0;

    const keyStep = viewHeight * KEY_PAN_SPEED * dt;
    forward -= touchInput.y * keyStep;
    right += touchInput.x * keyStep;
    if (keys.forward) forward += keyStep;
    if (keys.backward) forward -= keyStep;
    if (keys.left || keys.rotateLeft) right -= keyStep;
    if (keys.right || keys.rotateRight) right += keyStep;

    if (isDialogOpen()) input.lastX = NaN;
    if (!document.pointerLockElement && Number.isFinite(input.lastX)) {
      const edge = (v: number) =>
        Math.sign(v) * THREE.MathUtils.clamp((Math.abs(v) - EDGE_ZONE) / (1 - EDGE_ZONE), 0, 1);
      right += edge((input.lastX / window.innerWidth) * 2 - 1) * keyStep;
      forward -= edge((input.lastY / window.innerHeight) * 2 - 1) * keyStep;
    }

    s.orbit += ORBIT_SPEED * dt;
    s.time += dt;
    const sin = Math.sin(s.orbit);
    const cos = Math.cos(s.orbit);
    // Screen-vertical motion covers more ground because of the oblique view.
    forward /= ALTITUDE / range;
    s.target.x += sin * forward - cos * right;
    s.target.z += cos * forward + sin * right;
    s.focus.x = damp(s.focus.x, s.target.x, 10, dt);
    s.focus.z = damp(s.focus.z, s.target.z, 10, dt);

    camera.position.set(s.focus.x - sin * ORBIT_RADIUS, ALTITUDE, s.focus.z - cos * ORBIT_RADIUS);
    camera.lookAt(s.focus);

    // Faint sensor sway plus recoil and blast shake.
    const lens = fov / 24;
    const sway = 0.0006 * lens;
    camera.rotateX(Math.sin(s.time * 0.7) * sway);
    camera.rotateY(Math.sin(s.time * 0.53 + 1) * sway);
    if (combatState.shake > 0.001) {
      const amount = combatState.shake * 0.012 * lens;
      camera.rotateX((Math.random() - 0.5) * amount);
      camera.rotateY((Math.random() - 0.5) * amount);
      combatState.shake = damp(combatState.shake, 0, 4, dt);
    }
    camera.updateMatrixWorld();

    updateEngineSound(0.15);

    poseRef.current = { x: s.focus.x, y: ALTITUDE, z: s.focus.z, yaw: s.orbit };
    aerialTelemetry.altitude = ALTITUDE;
    aerialTelemetry.range = range;
    aerialTelemetry.zoom = s.zoom;
    aerialTelemetry.heading = s.orbit;
    aerialTelemetry.x = s.focus.x;
    aerialTelemetry.z = s.focus.z;
  });

  return null;
};

export default AerialController;
