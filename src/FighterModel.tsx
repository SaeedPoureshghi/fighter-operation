import { useMemo } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Aircraft, getAircraft, useAircraft } from "./aircraft";

interface SpecGloss {
  diffuseFactor?: number[];
  diffuseTexture?: { index: number };
  glossinessFactor?: number;
}

// Materials converted once per model and shared by every copy.
const converted = new WeakMap<THREE.Material, THREE.Material>();

const fitMaterial = (gltf: GLTF, mesh: THREE.Mesh) => {
  const source = mesh.material as THREE.MeshPhysicalMaterial;
  const cached = converted.get(source);
  if (cached) return cached;

  const assoc = gltf.parser.associations.get(source) as { materials?: number } | undefined;
  const def = assoc?.materials !== undefined ? gltf.parser.json.materials[assoc.materials] : undefined;
  const ext: SpecGloss | undefined = def?.extensions?.KHR_materials_pbrSpecularGlossiness;
  let copy: THREE.MeshStandardMaterial;
  if (ext) {
    // Older models store color in an extension three.js no longer reads.
    const [r, g, b, a] = ext.diffuseFactor ?? [1, 1, 1, 1];
    const glass = /glass/i.test(def.name ?? "");
    copy = new THREE.MeshStandardMaterial({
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
        copy.map = t;
        copy.needsUpdate = true;
      });
    }
  } else if (source.transmission > 0) {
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
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) mesh.material = converted.get(mesh.material as THREE.Material) ?? mesh.material;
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
