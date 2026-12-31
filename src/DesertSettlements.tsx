import { Suspense, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BuildingPlot, desertHeightAt } from "./desertWorld";
import { PreparedModel, prepareModel } from "./modelPrep";
import { applyRunAnimation } from "./soldierAnimation";
import { nearRoad } from "./roads";
import { Soldier, activateSoldiers, updateSoldiers } from "./soldiers";
import Camps from "./Camps";
import armyGeometry from "./assets/army.simplified.json";
import buildingGeometry from "./assets/building.simplified.json";
import { combatState } from "./combatState";
import { worldScale } from "./worldScale";
import { useGamePhase } from "./gamePhase";
import { activateLaunchers, findRoof } from "./airDefense";
import Yards from "./Yards";

const BUILDING_URL = `${import.meta.env.BASE_URL}models/building.glb`;
const ARMY_URL = `${import.meta.env.BASE_URL}models/army.glb`;

interface DesertSettlementsProps {
  plots: BuildingPlot[];
  escort?: boolean;
}

const dummy = new THREE.Object3D();

const MAX_SOLDIERS = 800;

const Buildings = ({ plots, size }: { plots: BuildingPlot[]; size: number }) => {
  const gltf = useGLTF(BUILDING_URL) as unknown as GLTF;
  const prepared = useMemo(() => prepareModel(gltf, buildingGeometry), [gltf]);
  const roof = useMemo(() => findRoof(prepared.geometry), [prepared]);

  // Width and depth of the house for one unit of its height.
  const footprint = useMemo(() => {
    prepared.geometry.computeBoundingBox();
    const box = prepared.geometry.boundingBox as THREE.Box3;
    return new THREE.Vector2(box.max.x - box.min.x, box.max.z - box.min.z).divideScalar(prepared.height);
  }, [prepared]);

  useEffect(() => {
    activateLaunchers(plots, roof, prepared.height, size);
  }, [plots, roof, prepared, size]);

  const mesh = useMemo(() => {
    const instanced = new THREE.InstancedMesh(
      prepared.geometry,
      prepared.material,
      Math.max(plots.length, 1)
    );
    instanced.count = plots.length;
    instanced.name = "building-instances";
    plots.forEach((plot, index) => {
      dummy.position.set(plot.x, desertHeightAt(plot.x, plot.z), plot.z);
      dummy.rotation.set(0, plot.rotation, 0);
      dummy.scale.setScalar((plot.height * size) / prepared.height);
      dummy.updateMatrix();
      instanced.setMatrixAt(index, dummy.matrix);
    });
    instanced.instanceMatrix.needsUpdate = true;
    instanced.computeBoundingSphere();
    return instanced;
  }, [plots, prepared, size]);

  useEffect(
    () => () => {
      mesh.dispose();
    },
    [mesh]
  );

  if (mesh.count === 0) return null;
  return (
    <>
      <primitive object={mesh} />
      <Yards plots={plots} footprint={footprint} size={size} />
    </>
  );
};

const pivot = new THREE.Vector3();

const writeSoldiers = (
  mesh: THREE.InstancedMesh,
  runState: THREE.InstancedBufferAttribute,
  blastState: THREE.InstancedBufferAttribute,
  items: Soldier[],
  prepared: PreparedModel
) => {
  mesh.count = Math.min(items.length, MAX_SOLDIERS);
  const size = worldScale().soldier;
  for (let i = 0; i < mesh.count; i++) {
    const s = items[i];
    const height = s.height * size;
    const b = s.blast;
    const flying = !!b && b.delay <= 0;
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.heading, 0, "YXZ");
    if (b && flying) {
      // Tumble around the body's center and rest flat on the ground.
      const half = height * 0.5;
      const upright = Math.abs(Math.cos(b.angle));
      pivot.set(0, half, 0);
      dummy.rotation.set(b.angle, s.heading, b.rollAngle, "YXZ");
      pivot.applyEuler(dummy.rotation);
      dummy.position.y += THREE.MathUtils.lerp(height * 0.1, half, upright);
      dummy.position.sub(pivot);
    }
    const removed = s.fall === 0 && combatState.destroyed.has(s.id);
    dummy.scale.setScalar(removed ? 0 : height / prepared.height);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    runState.setXYZW(i, s.phase, s.run, s.fall, s.fallDir);
    blastState.setXY(i, flying ? 1 : 0, flying && b ? b.air : 0);
  }
  mesh.instanceMatrix.needsUpdate = true;
  runState.needsUpdate = true;
  blastState.needsUpdate = true;
};

const Soldiers = ({
  plots,
  obstacles,
  escort,
}: {
  plots: BuildingPlot[];
  obstacles: BuildingPlot[];
  escort: boolean;
}) => {
  const gltf = useGLTF(ARMY_URL) as unknown as GLTF;
  const items = useRef<Soldier[]>([]);

  const { prepared, mesh, runState, blastState } = useMemo(() => {
    const model = prepareModel(gltf, armyGeometry);
    applyRunAnimation(model.material, model.height);
    const state = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SOLDIERS * 4), 4);
    state.setUsage(THREE.DynamicDrawUsage);
    model.geometry.setAttribute("runState", state);
    const blast = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SOLDIERS * 2), 2);
    blast.setUsage(THREE.DynamicDrawUsage);
    model.geometry.setAttribute("blastState", blast);
    const instanced = new THREE.InstancedMesh(model.geometry, model.material, MAX_SOLDIERS);
    instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instanced.count = 0;
    instanced.frustumCulled = false;
    instanced.name = "army-instances";
    instanced.userData.items = [];
    return { prepared: model, mesh: instanced, runState: state, blastState: blast };
  }, [gltf]);

  const phase = useGamePhase();
  useEffect(() => {
    items.current = activateSoldiers(plots, obstacles, escort);
    mesh.userData.items = items.current;
    writeSoldiers(mesh, runState, blastState, items.current, prepared);
  }, [plots, obstacles, escort, mesh, runState, blastState, prepared, phase]);

  useEffect(
    () => () => {
      mesh.dispose();
    },
    [mesh]
  );

  useFrame((_, delta) => {
    updateSoldiers(Math.min(delta, 0.05));
    writeSoldiers(mesh, runState, blastState, items.current, prepared);
  });

  return <primitive object={mesh} />;
};

const SettlementModels = ({ plots, escort = false }: DesertSettlementsProps) => {
  const buildings = useMemo(
    () =>
      plots.filter(
        // Keep the roads clear so convoys don't drive through buildings.
        (plot) => plot.kind === "building" && !nearRoad(plot.x, plot.z, plot.height + 120)
      ),
    [plots]
  );
  const army = useMemo(() => plots.filter((plot) => plot.kind === "army"), [plots]);
  return (
    <group name="settlements">
      <Buildings plots={buildings} size={worldScale().building} />
      <Soldiers plots={army} obstacles={buildings} escort={escort} />
      <Camps />
    </group>
  );
};

const DesertSettlements = ({ plots, escort }: DesertSettlementsProps) => (
  <Suspense fallback={null}>
    <SettlementModels plots={plots} escort={escort} />
  </Suspense>
);

useGLTF.preload(BUILDING_URL);
useGLTF.preload(ARMY_URL);

export default DesertSettlements;
