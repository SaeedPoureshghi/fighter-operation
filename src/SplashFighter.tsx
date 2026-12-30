import { Component, ReactNode, Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import FighterModel from "./FighterModel";
import Afterburner from "./Afterburner";
import { FIGHTER_LENGTH } from "./fighterFrame";
import { AIRCRAFT, Aircraft, useAircraft } from "./aircraft";

const LENGTH = 2;
const BASE_YAW = -0.6;

// Keeps the whole jet in frame whatever the shape of its box.
const Framing = () => {
  useFrame(({ camera, size }) => {
    const lens = camera as THREE.PerspectiveCamera;
    const half = Math.tan(THREE.MathUtils.degToRad(lens.fov / 2));
    const aspect = size.width / Math.max(size.height, 1);
    const distance = Math.max(1.3 / (half * aspect), 0.9 / half);
    lens.position.set(0, 0.5, 1).normalize().multiplyScalar(distance);
    lens.lookAt(0, 0, 0);
  });
  return null;
};

const Jet = ({ onReady, aircraft }: { onReady: () => void; aircraft: Aircraft }) => {
  useGLTF(aircraft.url);
  const group = useRef<THREE.Group>(null);
  const time = useRef(0);
  const still = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  useEffect(() => onReady(), [onReady]);

  useFrame((_, delta) => {
    const g = group.current;
    if (!g || still) return;
    time.current += Math.min(delta, 0.05);
    const t = time.current;
    // Gentle banking turns with a little float.
    const sway = Math.sin(t * 0.8);
    const turn = Math.cos(t * 0.8);
    g.rotation.set(-0.06 + Math.sin(t * 1.1) * 0.05, BASE_YAW + sway * 0.25, -0.1 - turn * 0.25, "YXZ");
    g.position.set(sway * 0.06, Math.sin(t * 1.3) * 0.05, 0);
  });

  return (
    <group ref={group} rotation={[-0.06, BASE_YAW, -0.2, "YXZ"]}>
      <FighterModel length={LENGTH} aircraft={aircraft} />
      <group scale={LENGTH / FIGHTER_LENGTH} position-z={aircraft.flatNozzle ? -0.12 : 0}>
        <Afterburner power={0.4} />
      </group>
    </group>
  );
};

// The opening screen carries on without the jet if the model fails.
class Fallback extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const SplashFighter = ({ onReady, onError }: { onReady: () => void; onError: () => void }) => {
  const aircraft = useAircraft();
  useEffect(() => AIRCRAFT.forEach((a) => useGLTF.preload(a.url)), []);
  return (
  <div className="splash-fighter" aria-hidden="true">
    <Fallback key={aircraft.id} onError={onError}>
      <Canvas dpr={[1, 2]} gl={{ alpha: true, antialias: true }} camera={{ fov: 30, position: [0, 2, 5] }}>
        <Framing />
        <hemisphereLight args={["#d5e0ec", "#3a2c20", 1.2]} />
        <directionalLight position={[-2, 4, 3]} intensity={2.4} color="#fff1dc" />
        <directionalLight position={[3, 1.5, -3]} intensity={2.5} color="#e8a33d" />
        <directionalLight position={[-3, 1, -2]} intensity={2} color="#7fa8d8" />
        <Suspense fallback={null}>
          <Jet onReady={onReady} aircraft={aircraft} />
        </Suspense>
      </Canvas>
    </Fallback>
  </div>
  );
};

export default SplashFighter;
