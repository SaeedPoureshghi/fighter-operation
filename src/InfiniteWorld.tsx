import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import DesertSettlements from "./DesertSettlements";
import DistantMountains from "./DistantMountains";
import Vegetation from "./Vegetation";
import Rocks from "./Rocks";
import Oases from "./Oases";
import Clouds from "./Clouds";
import Sea from "./Sea";
import CoastRocks from "./CoastRocks";
import { LAND_LIMIT, inland } from "./coast";
import {
  CHUNK_SEGMENTS,
  CHUNK_SIZE,
  VIEW_RADIUS,
  chunkKey,
  desertHeightAt,
  generateChunkPlots,
  terrainHeightAt,
  worldToChunk,
} from "./desertWorld";
import { DronePose } from "./WorldMap";
import { createThermalGroundMaterial } from "./thermalGround";
import { createGroundMaterial } from "./groundMaterial";
import { setupConvoys } from "./convoys";
import Airbase from "./Airbase";
import Helibase from "./Helibase";
import { IS_TOUCH } from "./touch";

const FIGHTER_VIEW_RADIUS = IS_TOUCH ? 4 : 5;

interface InfiniteWorldProps {
  poseRef: React.MutableRefObject<DronePose>;
  aerial?: boolean;
}

const TerrainChunk = ({
  cx,
  cz,
  material,
  coast,
}: {
  cx: number;
  cz: number;
  material: THREE.Material;
  coast: boolean;
}) => {
  const geometry = useMemo(() => {
    const nextGeometry = new THREE.PlaneGeometry(
      CHUNK_SIZE,
      CHUNK_SIZE,
      CHUNK_SEGMENTS,
      CHUNK_SEGMENTS
    );
    nextGeometry.rotateX(-Math.PI / 2);
    const positions = nextGeometry.attributes.position;
    const originX = cx * CHUNK_SIZE + CHUNK_SIZE / 2;
    const originZ = cz * CHUNK_SIZE + CHUNK_SIZE / 2;
    const heightAt = coast ? terrainHeightAt : desertHeightAt;

    for (let i = 0; i < positions.count; i++) {
      positions.setY(i, heightAt(originX + positions.getX(i), originZ + positions.getZ(i)));
    }

    positions.needsUpdate = true;
    const normals = nextGeometry.attributes.normal;
    const normal = new THREE.Vector3();
    const reach = 8;
    for (let i = 0; i < positions.count; i++) {
      const x = originX + positions.getX(i);
      const z = originZ + positions.getZ(i);
      normal
        .set(heightAt(x - reach, z) - heightAt(x + reach, z), 2 * reach, heightAt(x, z - reach) - heightAt(x, z + reach))
        .normalize();
      normals.setXYZ(i, normal.x, normal.y, normal.z);
    }
    nextGeometry.computeBoundingBox();
    nextGeometry.computeBoundingSphere();
    return nextGeometry;
  }, [cx, cz, coast]);

  return (
    <mesh
      name="terrian"
      geometry={geometry}
      material={material}
      position={[cx * CHUNK_SIZE + CHUNK_SIZE / 2, 0, cz * CHUNK_SIZE + CHUNK_SIZE / 2]}
      receiveShadow
    />
  );
};

const ThermalFloor = ({
  poseRef,
  material,
}: {
  poseRef: React.MutableRefObject<DronePose>;
  material: THREE.Material;
}) => {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    ref.current?.position.set(poseRef.current.x, -3, poseRef.current.z);
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} material={material} frustumCulled={false}>
      <planeGeometry args={[16000, 16000]} />
    </mesh>
  );
};

const InfiniteWorld = ({ poseRef, aerial = false }: InfiniteWorldProps) => {
  const [center, setCenter] = useState(() => ({
    cx: worldToChunk(poseRef.current.x),
    cz: worldToChunk(poseRef.current.z),
  }));
  const centerRef = useRef(center);

  const material = useMemo(() => createGroundMaterial(), []);
  const thermalMaterial = useMemo(createThermalGroundMaterial, []);
  // Escorts need their convoys before they can be placed.
  setupConvoys();

  useFrame(() => {
    const cx = worldToChunk(poseRef.current.x);
    const cz = worldToChunk(poseRef.current.z);
    if (cx !== centerRef.current.cx || cz !== centerRef.current.cz) {
      centerRef.current = { cx, cz };
      setCenter({ cx, cz });
    }
  });

  // The fast jet sees much farther, so the fighter view loads a wider stretch of land.
  const radius = aerial ? VIEW_RADIUS : FIGHTER_VIEW_RADIUS;
  const chunks = useMemo(() => {
    const nextChunks: { cx: number; cz: number }[] = [];
    for (let cx = center.cx - radius; cx <= center.cx + radius; cx++) {
      for (let cz = center.cz - radius; cz <= center.cz + radius; cz++) {
        nextChunks.push({ cx, cz });
      }
    }
    return nextChunks;
  }, [center, radius]);

  const plots = useMemo(() => {
    const all = chunks.flatMap((chunk) => generateChunkPlots(chunk.cx, chunk.cz));
    // In the fighter view, keep settlements and squads off the beach and out of the sea.
    return aerial ? all : all.filter((plot) => inland(plot.x, plot.z) > LAND_LIMIT + 100);
  }, [chunks, aerial]);

  return (
    <group name="infinite-world">
      {chunks.map((chunk) => (
        <TerrainChunk
          key={chunkKey(chunk.cx, chunk.cz)}
          cx={chunk.cx}
          cz={chunk.cz}
          material={aerial ? thermalMaterial : material}
          coast={!aerial}
        />
      ))}
      <DesertSettlements plots={plots} escort={aerial} />
      <Airbase thermal={aerial} />
      <Helibase thermal={aerial} />
      {aerial ? (
        <ThermalFloor poseRef={poseRef} material={thermalMaterial} />
      ) : (
        <>
          <DistantMountains poseRef={poseRef} />
          <Vegetation chunks={chunks} />
          <Rocks chunks={chunks} />
          <Oases />
          <Clouds />
          <Sea />
          <CoastRocks cz={center.cz} />
        </>
      )}
    </group>
  );
};

export default InfiniteWorld;
