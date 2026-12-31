// Mud-brick walls of the compounds that soldiers patrol between.
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { desertHeightAt } from "./desertWorld";
import { CAMP_HALF, Camp, getCamps } from "./soldiers";

const WALL_HEIGHT = 4.5;
const WALL_THICKNESS = 1.4;
const GATE = 14;
const MAX_PIECES = 600;

// Each wall as [across, out, length, runs sideways]. The gate is on the far side.
const side = CAMP_HALF - GATE / 2;
const WALLS: [number, number, number, boolean][] = [
  [0, -CAMP_HALF, CAMP_HALF * 2, true],
  [-CAMP_HALF, 0, CAMP_HALF * 2, false],
  [CAMP_HALF, 0, CAMP_HALF * 2, false],
  [-CAMP_HALF + side / 2, CAMP_HALF, side, true],
  [CAMP_HALF - side / 2, CAMP_HALF, side, true],
];

const dummy = new THREE.Object3D();

const Camps = () => {
  const drawn = useRef<Camp[]>();
  const mesh = useMemo(() => {
    const built = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial({ color: "#a9855c" }),
      MAX_PIECES
    );
    built.count = 0;
    built.frustumCulled = false;
    return built;
  }, []);

  useFrame(() => {
    const camps = getCamps();
    if (drawn.current === camps) return;
    drawn.current = camps;
    let count = 0;
    for (const camp of camps) {
      const sin = Math.sin(camp.heading);
      const cos = Math.cos(camp.heading);
      for (const [across, out, length, sideways] of WALLS) {
        if (count >= MAX_PIECES) break;
        const x = camp.x + cos * across + sin * out;
        const z = camp.z - sin * across + cos * out;
        dummy.position.set(x, desertHeightAt(x, z) + WALL_HEIGHT / 2 - 0.5, z);
        dummy.rotation.set(0, camp.heading, 0);
        dummy.scale.set(sideways ? length : WALL_THICKNESS, WALL_HEIGHT, sideways ? WALL_THICKNESS : length);
        dummy.updateMatrix();
        mesh.setMatrixAt(count++, dummy.matrix);
      }
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  });

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh]
  );

  return <primitive object={mesh} />;
};

export default Camps;
