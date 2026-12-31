import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

interface SpecGloss {
  diffuseFactor?: number[];
  diffuseTexture?: { index: number };
  glossinessFactor?: number;
}

// Older models store color in an extension three.js no longer reads.
// Returns null for materials that don't use it.
export const specGlossMaterial = (gltf: GLTF, source: THREE.Material) => {
  const assoc = gltf.parser.associations.get(source) as { materials?: number } | undefined;
  const def = assoc?.materials !== undefined ? gltf.parser.json.materials[assoc.materials] : undefined;
  const ext: SpecGloss | undefined = def?.extensions?.KHR_materials_pbrSpecularGlossiness;
  if (!ext) return null;

  const [r, g, b, a] = ext.diffuseFactor ?? [1, 1, 1, 1];
  const glass = /glass/i.test(def.name ?? "");
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(r, g, b),
    roughness: 1 - (ext.glossinessFactor ?? 0.5) * 0.6,
    metalness: 0.15,
    side: def.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
    transparent: glass || a < 1,
    opacity: glass ? Math.min(a, 0.6) : a,
    emissive: def.emissiveFactor ? new THREE.Color(...(def.emissiveFactor as [number, number, number])) : new THREE.Color(0),
  });
  if (ext.diffuseTexture) {
    gltf.parser.getDependency("texture", ext.diffuseTexture.index).then((t: THREE.Texture) => {
      t.colorSpace = THREE.SRGBColorSpace;
      material.map = t;
      material.needsUpdate = true;
    });
  }
  return material;
};
