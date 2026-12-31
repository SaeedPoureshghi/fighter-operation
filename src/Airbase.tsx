import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import FighterModel from "./FighterModel";
import { useAircraft } from "./aircraft";
import LandingGear from "./LandingGear";
import { AIRBASE, GEAR_HEIGHT, RUNWAY } from "./airbaseLayout";
import {
  APRON,
  PARKED_JETS,
  RADAR,
  TOWER,
  apronTexture,
  buildAirbaseGeometry,
  buildLightsGeometry,
  buildRadarGeometry,
} from "./airbaseModel";
import { createRunwayMaterial } from "./runwayMaterial";
import { FIGHTER_LENGTH } from "./fighterFrame";

// Lays a plane flat with the top of its texture toward +Z.
const flat = (w: number, l: number) => new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).rotateY(Math.PI);

const Airbase = ({ thermal }: { thermal: boolean }) => {
  const radar = useRef<THREE.Mesh>(null);
  const beacon = useRef<THREE.Mesh>(null);
  // Parked jets match the chosen one, so the other models are never downloaded.
  const aircraft = useAircraft();

  const kit = useMemo(() => {
    const decal = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 };
    const runwaySurface = createRunwayMaterial();
    const apronMap = apronTexture();
    return {
      body: buildAirbaseGeometry(),
      radar: buildRadarGeometry(),
      lights: buildLightsGeometry(),
      runway: flat(RUNWAY.width, RUNWAY.length),
      apron: flat(APRON.maxX - APRON.minX, APRON.maxZ - APRON.minZ),
      runwaySurface,
      apronMap,
      bodyMat: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
      lightMat: new THREE.MeshBasicMaterial({ vertexColors: true }),
      beaconMat: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
      apronMat: new THREE.MeshLambertMaterial({ map: apronMap, alphaTest: 0.5, ...decal }),
    };
  }, []);

  useEffect(() => () => Object.values(kit).forEach((item) => item.dispose()), [kit]);

  const root = useRef<THREE.Group>(null);
  useFrame(({ clock, camera }) => {
    // Skip drawing the base and its parked jets from far away.
    if (root.current) root.current.visible = thermal || Math.hypot(camera.position.x - AIRBASE.x, camera.position.z - AIRBASE.z) < 9000;
    if (radar.current) radar.current.rotation.y = clock.elapsedTime * 1.2;
    if (beacon.current) beacon.current.visible = clock.elapsedTime % 1.5 < 0.6;
  });

  const lift = RUNWAY.surface - AIRBASE.ground;
  return (
    <group ref={root} name="airbase" position={[AIRBASE.x, AIRBASE.ground, AIRBASE.z]}>
      <mesh geometry={kit.runway} material={kit.runwaySurface.material} position-y={lift} />
      <mesh
        geometry={kit.apron}
        material={kit.apronMat}
        position={[(APRON.minX + APRON.maxX) / 2, lift - 0.1, (APRON.minZ + APRON.maxZ) / 2]}
      />
      <mesh geometry={kit.body} material={kit.bodyMat} />
      <mesh ref={radar} geometry={kit.radar} material={kit.bodyMat} position={[RADAR.x, RADAR.height + 1.5, RADAR.z]} />
      {!thermal && <mesh geometry={kit.lights} material={kit.lightMat} />}
      <mesh ref={beacon} material={kit.beaconMat} position={[TOWER.x - 4, TOWER.height + 37, TOWER.z - 3]}>
        <sphereGeometry args={[1.6, 8, 6]} />
      </mesh>
      <Suspense fallback={null}>
        {PARKED_JETS.map((p) => (
          <group key={p.z} position={[p.x, lift + GEAR_HEIGHT, p.z]} rotation-y={-Math.PI / 2}>
            <FighterModel length={FIGHTER_LENGTH} aircraft={aircraft} />
            <LandingGear fixed aircraft={aircraft} />
          </group>
        ))}
      </Suspense>
    </group>
  );
};

export default Airbase;
