import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Aircraft, getAircraft, useAircraft } from "./aircraft";
import { specGlossMaterial } from "./gltfMaterial";

// Materials converted once per model and shared by every copy.
const converted = new WeakMap<THREE.Material, THREE.Material>();

const fitMaterial = (gltf: GLTF, mesh: THREE.Mesh) => {
  const source = mesh.material as THREE.MeshPhysicalMaterial;
  const cached = converted.get(source);
  if (cached) return cached;

  let copy = specGlossMaterial(gltf, source);
  if (copy) {
    converted.set(source, copy);
    return copy;
  }
  if (source.transmission > 0) {
    // Transmission is costly and unnecessary for a canopy.
    copy = new THREE.MeshStandardMaterial({ color: 0x33404a, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.7 });
  } else {
    copy = source.clone();
    // Without an environment map, fully metallic surfaces render nearly black.
    copy.metalness = Math.min(copy.metalness, 0.25);
  }
  converted.set(source, copy);
  return copy;
};

// Repainted materials, kept apart so the player's jet keeps its own colours.
const painted = new Map<string, THREE.Material>();

// Camouflage patches are laid out on the airframe itself, `radius` being the mesh's size.
const paintMaterial = (base: THREE.Material, [light, dark]: [string, string], radius: number) => {
  // The canopy glass stays as it is.
  if (base.transparent) return base;
  const key = `${base.uuid}:${light}:${dark}:${radius}`;
  let copy = painted.get(key);
  if (!copy) {
    copy = base.clone();
    const uniforms = {
      paintLight: { value: new THREE.Color(light) },
      paintDark: { value: new THREE.Color(dark) },
      patchScale: { value: 1 / radius },
    };
    copy.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float patchScale;\nvarying vec3 vPatch;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPatch = position * patchScale;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 paintLight;\nuniform vec3 paintDark;\nvarying vec3 vPatch;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          // Overlapping waves make irregular blotches with crisp edges.
          vec3 q = vPatch * 7.0;
          q += 0.9 * sin(q.yzx * 1.7 + 1.3);
          float blotch = sin(q.x) + sin(q.y * 1.3 + 2.0) + sin(q.z * 0.9 + 4.0);
          vec3 camo = mix(paintLight, paintDark, smoothstep(-0.08, 0.08, blotch));
          // Only the brightness of the skin survives, so panel lines still show.
          diffuseColor.rgb = camo * (0.35 + 1.8 * dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)));`
        );
    };
    copy.customProgramCacheKey = () => key;
    painted.set(key, copy);
  }
  return copy;
};

const Model = ({ length, aircraft }: { length: number; aircraft: Aircraft }) => {
  const gltf = useGLTF(aircraft.url) as unknown as GLTF;

  const model = useMemo(() => {
    gltf.scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) fitMaterial(gltf, mesh);
    });
    const jet = gltf.scene.clone(true);
    jet.traverse((child) => {
      child.frustumCulled = false;
      if (aircraft.hide?.test(child.name)) child.visible = false;
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        const fitted = converted.get(mesh.material as THREE.Material) ?? (mesh.material as THREE.Material);
        if (aircraft.paint) {
          mesh.geometry.computeBoundingSphere();
          mesh.material = paintMaterial(fitted, aircraft.paint, mesh.geometry.boundingSphere!.radius);
        } else mesh.material = fitted;
      }
    });

    const turned = new THREE.Group();
    turned.rotation.y = aircraft.yaw;
    turned.add(jet);
    turned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(turned);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = length / size.z;
    turned.scale.setScalar(scale);
    turned.position.copy(center).multiplyScalar(-scale);
    return turned;
  }, [gltf, length, aircraft]);

  return <primitive object={model} />;
};

// The chosen fighter, centered on the origin with its nose pointing along +Z.
const FighterModel = ({ length, aircraft }: { length: number; aircraft?: Aircraft }) => {
  const selected = useAircraft();
  const a = aircraft ?? selected;
  return <Model key={a.id} length={length} aircraft={a} />;
};

useGLTF.preload(getAircraft().url);

export default FighterModel;
