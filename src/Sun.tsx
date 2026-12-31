import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SUN_DIRECTION } from "./sunDirection";

// Width of the area around the view that gets shadows. Wider means softer, blockier ones.
const SHADOW_SPAN = 1400;
const MAP_SIZE = 2048;
const TEXEL = SHADOW_SPAN / MAP_SIZE;

const forward = new THREE.Vector3();

// Solid, lit meshes cast and take shadows. Glows, glass, clouds and water don't.
const solid = (mesh: THREE.Mesh) => {
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return (
    !!material &&
    !material.transparent &&
    ((material as THREE.MeshLambertMaterial).isMeshLambertMaterial ||
      (material as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
      (material as THREE.MeshPhongMaterial).isMeshPhongMaterial)
  );
};

// The sun, with a shadow area that travels with the camera.
const Sun = ({ intensity, shadows }: { intensity: number; shadows: boolean }) => {
  const light = useRef<THREE.DirectionalLight>(null);
  const scene = useThree((state) => state.scene);
  const wait = useRef(0);

  useEffect(() => {
    const target = light.current?.target;
    if (!target) return;
    scene.add(target);
    return () => {
      scene.remove(target);
    };
  }, [scene]);

  useFrame(({ camera }, delta) => {
    const sun = light.current;
    if (!sun || !shadows) return;
    // Models and map chunks appear over time, so look for new ones now and then.
    wait.current -= delta;
    if (wait.current <= 0) {
      wait.current = 0.5;
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh || !solid(mesh)) return;
        mesh.receiveShadow = true;
        mesh.castShadow = mesh.name !== "terrian";
      });
    }
    camera.getWorldDirection(forward).setY(0).normalize();
    const centre = sun.target.position.copy(camera.position).addScaledVector(forward, SHADOW_SPAN * 0.3);
    // Move in whole shadow pixels, so edges don't shimmer.
    centre.set(Math.round(centre.x / TEXEL) * TEXEL, 0, Math.round(centre.z / TEXEL) * TEXEL);
    sun.position.copy(centre).addScaledVector(SUN_DIRECTION, 2000);
  });

  return (
    <directionalLight
      ref={light}
      position={[180, 220, 80]}
      intensity={intensity}
      // Warm sun by day; the thermal view stays neutral.
      color={shadows ? "#ffe8c4" : "#ffffff"}
      castShadow={shadows}
      shadow-mapSize={[MAP_SIZE, MAP_SIZE]}
      shadow-camera-left={-SHADOW_SPAN / 2}
      shadow-camera-right={SHADOW_SPAN / 2}
      shadow-camera-top={SHADOW_SPAN / 2}
      shadow-camera-bottom={-SHADOW_SPAN / 2}
      shadow-camera-near={100}
      shadow-camera-far={4000}
      shadow-bias={-0.0004}
      shadow-normalBias={0.8}
    />
  );
};

export default Sun;
