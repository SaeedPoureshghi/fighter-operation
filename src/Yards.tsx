// Low mud-brick walls around village houses, each with a gate gap.
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { BuildingPlot, createRng, desertHeightAt } from "./desertWorld";

const WALL_HEIGHT = 4.5;
const WALL_THICKNESS = 1.4;
const GATE = 8;
const PIECES = 5;

const dummy = new THREE.Object3D();
const color = new THREE.Color();

interface Props {
  plots: BuildingPlot[];
  // Footprint of the house model for one unit of its height.
  footprint: THREE.Vector2;
  size: number;
}

const Yards = ({ plots, footprint, size }: Props) => {
  const mesh = useMemo(() => {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshLambertMaterial({ color: "#b8946a" });
    const built = new THREE.InstancedMesh(geometry, material, Math.max(plots.length * PIECES, 1));
    let count = 0;
    for (const plot of plots) {
      const rng = createRng(Math.floor(Math.abs(plot.x * 31 + plot.z)) || 1);
      const height = plot.height * size;
      const halfX = (footprint.x * height) / 2 + 7;
      const halfZ = (footprint.y * height) / 2 + 7;
      const cos = Math.cos(plot.rotation);
      const sin = Math.sin(plot.rotation);
      const tint = 0.85 + rng() * 0.3;
      const wall = (x: number, z: number, length: number, along: "x" | "z") => {
        const wx = plot.x + x * cos + z * sin;
        const wz = plot.z - x * sin + z * cos;
        dummy.position.set(wx, desertHeightAt(wx, wz) + WALL_HEIGHT / 2 - 0.5, wz);
        dummy.rotation.set(0, plot.rotation, 0);
        dummy.scale.set(along === "x" ? length : WALL_THICKNESS, WALL_HEIGHT, along === "z" ? length : WALL_THICKNESS);
        dummy.updateMatrix();
        built.setMatrixAt(count, dummy.matrix);
        built.setColorAt(count, color.setScalar(tint));
        count++;
      };
      wall(0, -halfZ, halfX * 2, "x");
      wall(-halfX, 0, halfZ * 2, "z");
      wall(halfX, 0, halfZ * 2, "z");
      const side = halfX - GATE / 2;
      wall(-halfX + side / 2, halfZ, side, "x");
      wall(halfX - side / 2, halfZ, side, "x");
    }
    built.count = count;
    built.computeBoundingSphere();
    return built;
  }, [plots, footprint, size]);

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

export default Yards;
