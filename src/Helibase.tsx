import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import Helicopter from "./Helicopter";
import { Kit } from "./airbaseModel";
import { buildVehicleGeometry } from "./vehicleModels";
import { HELIBASE, HOSTAGE_ROAD } from "./roads";
import { GROUND_HEIGHT, createRng } from "./desertWorld";
import { PAD_HEIGHT, helicopterState } from "./helicopterState";
import { hostageProgress, mission } from "./mission";
import { inCombat } from "./gamePhase";
import { worldScale } from "./worldScale";
import { CombatEffects } from "./combatEffects";
import { updateRotorSound } from "./soundEffects";

const FENCE = 230;
const OLIVE = 0x5d6444, SAND = 0xb8a27a, BAG = 0xa89470, STEEL = 0x6d7276, DARK = 0x2a2c2e;

// Direction the hostage road arrives from.
const end = HOSTAGE_ROAD.pointAt(HOSTAGE_ROAD.length);
const GATE = Math.atan2(end.z - HELIBASE.z, end.x - HELIBASE.x);
const angleGap = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

const buildBase = () => {
  const k = new Kit();
  const rng = createRng(77);
  k.cyl(42, 2.8, 0x55565a, 0, -2, 0, 40);
  k.cyl(60, 2.4, 0x7d7464, 0, -2, 0, 40);

  // Perimeter fence with a gate on the road.
  const posts = 64;
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2;
    const b = ((i + 1) / posts) * Math.PI * 2;
    if (angleGap(a, GATE) < 0.2 || angleGap(b, GATE) < 0.2) continue;
    const [x0, z0, x1, z1] = [Math.cos(a) * FENCE, Math.sin(a) * FENCE, Math.cos(b) * FENCE, Math.sin(b) * FENCE];
    k.box(0.8, 8, 0.8, STEEL, x0, 0, z0);
    for (const y of [3, 5.5, 7.8]) k.rod([x0, y, z0], [x1, y, z1], 0.15, 0x8a8d8f);
  }
  for (const s of [-1, 1]) {
    const a = GATE + s * 0.2;
    const x = Math.cos(a) * FENCE, z = Math.sin(a) * FENCE;
    k.box(10, 12, 10, SAND, x, 0, z);
    k.box(10.4, 3, 10.4, 0x24363f, x, 7, z);
    k.box(12, 1.5, 12, OLIVE, x, 12, z);
  }

  const at = (off: number, r: number): [number, number] => [Math.cos(GATE + off) * r, Math.sin(GATE + off) * r];
  // Control hut with an antenna mast.
  const [hx, hz] = at(2.4, 150);
  k.box(40, 16, 26, SAND, hx, 0, hz);
  k.box(43, 2, 29, OLIVE, hx, 16, hz);
  k.box(40.6, 4, 14, 0x24363f, hx, 8, hz);
  k.box(8, 10, 26.6, DARK, hx - 10, 0, hz);
  k.cyl(0.6, 50, STEEL, hx + 26, 0, hz, 6);
  k.dome(5, 0xe6e3da, hx + 8, 18, hz);
  // Tents.
  for (const off of [3.1, 3.6]) {
    const [x, z] = at(off, 160);
    k.add(new THREE.CylinderGeometry(14, 14, 36, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), OLIVE, x, 0, z);
  }
  // Fuel drums.
  const [fx, fz] = at(1.5, 130);
  for (let i = 0; i < 14; i++) k.cyl(2.2, 6, i % 3 ? 0x8a3a2a : OLIVE, fx + (i % 5) * 5, 0, fz + Math.floor(i / 5) * 5, 10);
  k.add(new THREE.CylinderGeometry(7, 7, 26, 14).rotateZ(Math.PI / 2), 0x9a9a8a, fx + 10, 8, fz + 28);
  // Sandbag emplacements.
  for (const off of [0.7, 4.3, 5.3]) {
    const [x, z] = at(off, 190);
    for (let i = 0; i < 14; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (let row = 0; row < 3; row++) k.box(5, 2, 3, row % 2 ? BAG : SAND, x + Math.cos(a + row * 0.2) * 12, row * 2, z + Math.sin(a + row * 0.2) * 12, -a - row * 0.2 + Math.PI / 2);
    }
    k.cyl(1, 8, DARK, x, 0, z, 6);
  }
  // Windsock.
  const [wx, wz] = at(4.8, 110);
  k.cyl(0.4, 18, 0xe6e3da, wx, 0, wz, 6);
  for (let i = 0; i < 5; i++) k.add(new THREE.CylinderGeometry(1.6 - i * 0.2, 1.8 - i * 0.2, 2, 8).rotateZ(-Math.PI / 2), i % 2 ? 0xe6e3da : 0xe8641e, wx + 1 + i * 2, 17, wz);
  // Crates.
  const [cx, cz] = at(1.0, 170);
  for (let i = 0; i < 10; i++) {
    const s = 4 + rng() * 3;
    k.box(s, s * 0.8, s * 1.3, rng() < 0.5 ? OLIVE : 0x8a6a44, cx + rng() * 24, 0, cz + rng() * 24, rng());
  }
  const [tx, tz] = at(2.0, 190);
  k.parts.push(buildVehicleGeometry("truck", false).scale(0.25, 0.25, 0.25).rotateY(1).translate(tx, 0, tz));
  return k.build();
};

const buildLights = () => {
  const k = new Kit();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    k.box(1.8, 1.4, 1.8, 0x50ff80, Math.cos(a) * 44, 0.4, Math.sin(a) * 44);
  }
  return k.build();
};

const padTexture = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.strokeStyle = "#e8c040";
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.arc(256, 256, 220, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#f0f0ea";
  ctx.fillRect(170, 140, 40, 232);
  ctx.fillRect(302, 140, 40, 232);
  ctx.fillRect(170, 236, 172, 40);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

const HEADING = 1.2;
const puff = new THREE.Vector3();

const Helibase = ({ thermal }: { thermal: boolean }) => {
  const heli = useRef<THREE.Group>(null);
  const base = useRef<THREE.Group>(null);
  const power = useRef(0.7);
  const dust = useRef(0);
  const scale = worldScale().helicopter;

  const kit = useMemo(
    () => ({
      base: buildBase(),
      lights: buildLights(),
      pad: new THREE.CircleGeometry(40, 40).rotateX(-Math.PI / 2),
      map: padTexture(),
      mat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      lightMat: new THREE.MeshBasicMaterial({ vertexColors: true }),
    }),
    []
  );
  const padMat = useMemo(
    () => new THREE.MeshLambertMaterial({ map: kit.map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    [kit]
  );
  const fx = useMemo(() => new CombatEffects(), []);
  useEffect(
    () => () => {
      Object.values(kit).forEach((o) => o.dispose());
      padMat.dispose();
      fx.dispose();
      updateRotorSound(0);
    },
    [kit, padMat, fx]
  );

  useFrame(({ camera, gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    const g = heli.current;
    const leaving = mission.loss === "extracted";
    // Spin up as the convoy nears, and try to get away once hunted.
    const target = leaving || mission.stage === "hunt" ? 1 : mission.stage === "combat" ? 0.7 + hostageProgress() * 0.3 : 0;
    if (mission.helicopterDown) power.current = 0;
    power.current += (target - power.current) * Math.min(1, dt * (target > power.current ? 1.5 : 0.3));

    const dist = Math.hypot(camera.position.x - helicopterState.x, camera.position.z - helicopterState.z);
    if (base.current) base.current.visible = thermal || dist < 9000;
    if (g) {
      g.visible = inCombat() && (thermal || dist < 6000);
      const t = leaving ? Math.max(0, mission.endTime - 1.5) : 0;
      const climb = t * t * 2.2;
      const run = Math.max(0, t - 2) ** 2 * 4;
      helicopterState.x = HELIBASE.x + Math.sin(HEADING) * run;
      helicopterState.y = PAD_HEIGHT + Math.min(climb, 400);
      helicopterState.z = HELIBASE.z + Math.cos(HEADING) * run;
      g.position.set(helicopterState.x, helicopterState.y, helicopterState.z);
      g.rotation.set(Math.min(0.18, Math.max(0, t - 1.5) * 0.1), HEADING, 0, "YXZ");
    }

    updateRotorSound(inCombat() && !thermal ? Math.max(0, 1 - dist / 1200) ** 2 * power.current : 0);
    dust.current -= dt;
    if (mission.helicopterDown && dist < 6000 && dust.current <= 0) {
      dust.current = 0.08;
      fx.launcherFire(puff.set(HELIBASE.x, PAD_HEIGHT + 2, HELIBASE.z), 0, scale * 0.8);
    }
    if (inCombat() && dist < 4000 && dust.current <= 0 && power.current > 0.3 && helicopterState.y - PAD_HEIGHT < 60) {
      dust.current = 0.08;
      fx.rotorWash(puff.set(helicopterState.x, PAD_HEIGHT, helicopterState.z), 7 * scale);
    }
    fx.update(dt, camera, gl.domElement.height);
  });

  return (
    <group name="helibase">
      <group ref={base} position={[HELIBASE.x, GROUND_HEIGHT, HELIBASE.z]}>
        <mesh geometry={kit.base} material={kit.mat} />
        <mesh geometry={kit.pad} material={padMat} position-y={PAD_HEIGHT - GROUND_HEIGHT + 0.05} />
        {!thermal && <mesh geometry={kit.lights} material={kit.lightMat} />}
      </group>
      <group ref={heli}>
        <Suspense fallback={null}>
          <Helicopter scale={scale} thermal={thermal} power={power} />
        </Suspense>
      </group>
      <primitive object={fx.group} />
    </group>
  );
};

export default Helibase;
