import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { specGlossMaterial } from "./gltfMaterial";

export interface PreparedModel {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  height: number;
}

// Geometry simplified ahead of time and stored as base64. Simplifying these
// models in the browser froze the page for many seconds on every load.
export interface SimplifiedGeometry {
  attributes: Record<string, { itemSize: number; data: string }>;
  index: string;
}

const decode = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer;

const extractMaterial = (gltf: GLTF) => {
  let sourceMesh: THREE.Mesh | undefined;
  gltf.scene.traverse((child) => {
    if (!sourceMesh && (child as THREE.Mesh).isMesh) sourceMesh = child as THREE.Mesh;
  });
  if (!sourceMesh) {
    throw new Error("Model is missing a mesh");
  }
  const material = Array.isArray(sourceMesh.material) ? sourceMesh.material[0] : sourceMesh.material;
  return specGlossMaterial(gltf, material) ?? material.clone();
};

export const prepareModel = (
  gltf: GLTF,
  simplified: SimplifiedGeometry
): PreparedModel => {
  const geometry = new THREE.BufferGeometry();
  Object.entries(simplified.attributes).forEach(([name, { itemSize, data }]) => {
    geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(decode(data)), itemSize));
  });
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(decode(simplified.index)), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const size = new THREE.Vector3();
  geometry.boundingBox?.getSize(size);

  return {
    geometry,
    material: extractMaterial(gltf),
    height: Math.max(size.y, 0.001),
  };
};
