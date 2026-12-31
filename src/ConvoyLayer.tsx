import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { buildVehicleGeometry } from "./vehicleModels";
import { Vehicle, VehicleKind, getVehicles, setupConvoys, updateConvoys, vehicleSway } from "./convoys";
import { CombatEffects } from "./combatEffects";
import { DronePose } from "./WorldMap";
import { worldScale } from "./worldScale";

const MAX_PER_KIND = 120;

const KINDS: VehicleKind[] = ["truck", "apc", "jeep"];
const dummy = new THREE.Object3D();
const tint = new THREE.Color();
const point = new THREE.Vector3();

const Convoys = ({
  poseRef,
  thermal,
}: {
  poseRef: React.MutableRefObject<DronePose>;
  thermal: boolean;
}) => {
  const { meshes, material, effects } = useMemo(() => {
    const mat = thermal
      ? new THREE.MeshBasicMaterial({ vertexColors: true })
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    const built = {} as Record<VehicleKind, THREE.InstancedMesh>;
    KINDS.forEach((kind) => {
      const mesh = new THREE.InstancedMesh(buildVehicleGeometry(kind, thermal), mat, MAX_PER_KIND);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.setColorAt(0, tint.setScalar(1));
      built[kind] = mesh;
    });
    const fx = new CombatEffects();
    fx.group.name = "convoy-effects";
    return { meshes: built, material: mat, effects: fx };
  }, [thermal]);

  useEffect(() => {
    setupConvoys();
  }, []);

  useEffect(
    () => () => {
      KINDS.forEach((kind) => {
        meshes[kind].geometry.dispose();
        meshes[kind].dispose();
      });
      material.dispose();
      effects.dispose();
    },
    [meshes, material, effects]
  );

  const emit = (v: Vehicle, dt: number, size: number, fxSize: number) => {
    v.smokeTimer -= dt;
    if (v.smokeTimer > 0) return;
    if (v.wrecked) {
      v.smokeTimer = 0.12;
      if (v.wreckTime < 30) {
        point.set(v.x, v.y + v.height * 0.6 * size, v.z);
        effects.scaled(point, fxSize, (fx) => fx.wreckSmoke(point, v.wreckTime));
      }
    } else if (v.speed > 10) {
      v.smokeTimer = 0.15;
      const back = v.radius * size;
      point.set(v.x - Math.sin(v.heading) * back, v.y + 4 * size, v.z - Math.cos(v.heading) * back);
      effects.scaled(point, fxSize, (fx) => fx.vehicleDust(point));
    }
  };

  useFrame(({ camera, gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    updateConvoys(dt);
    const { vehicle: size, effects: fxSize } = worldScale();
    KINDS.forEach((kind) => (meshes[kind].count = 0));

    for (const v of getVehicles()) {
      const mesh = meshes[v.kind];
      if (mesh.count >= MAX_PER_KIND) continue;
      const i = mesh.count++;
      const sway = vehicleSway(v);
      // From high above the same motion needs to be a little larger to be seen.
      const gain = thermal ? 1.6 : 1;
      const shift = sway.shift * gain;
      dummy.position.set(v.x + Math.cos(v.heading) * shift, v.y, v.z - Math.sin(v.heading) * shift);
      dummy.rotation.set(sway.pitch * gain, v.heading + sway.yaw * gain, sway.roll * gain, "YXZ");
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      // Wrecks flare hot, then cool to a dark hulk.
      const heat = !v.wrecked ? 1 : thermal ? 0.25 + 1.4 * Math.exp(-v.wreckTime / 8) : 0.15;
      mesh.setColorAt(i, tint.setScalar(heat));
      if (Math.hypot(v.x - poseRef.current.x, v.z - poseRef.current.z) < (thermal ? 1800 : 3000)) {
        emit(v, dt, size, fxSize);
      }
    }

    KINDS.forEach((kind) => {
      meshes[kind].instanceMatrix.needsUpdate = true;
      const colors = meshes[kind].instanceColor;
      if (colors) colors.needsUpdate = true;
    });
    effects.update(dt, camera, gl.domElement.height);
  });

  return (
    <group name="convoys">
      {KINDS.map((kind) => (
        <primitive key={kind} object={meshes[kind]} />
      ))}
      <primitive object={effects.group} />
    </group>
  );
};

export default Convoys;
