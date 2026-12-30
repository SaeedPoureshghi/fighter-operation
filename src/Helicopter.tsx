import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { mission } from "./mission";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

const URL = `${import.meta.env.BASE_URL}models/helicopter.glb`;
// Hubs in the model's own Z-up coordinates. The nose points toward -X.
const MAIN_HUB = new THREE.Vector3(-4.76, 0, 1.5);
const TAIL_HUB = new THREE.Vector3(4.27, -0.47, 1.555);
const SKID = -2;

interface SpecGloss {
  diffuseFactor?: number[];
  diffuseTexture?: { index: number };
}

const blurTexture = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  for (let i = 0; i < 2; i++) {
    for (let k = 0; k < 24; k++) {
      const a = i * Math.PI + k * 0.06;
      ctx.fillStyle = `rgba(40,40,40,${0.16 * (1 - k / 24)})`;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.arc(128, 128, 126, a, a + 0.07);
      ctx.fill();
    }
  }
  ctx.strokeStyle = "rgba(230,200,80,0.25)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.stroke();
  return new THREE.CanvasTexture(c);
};

// UH-1 with spinning rotors. Origin is under the mast at skid level, nose along +Z.
const WRECK = new THREE.MeshLambertMaterial({ color: 0x1c1a18, side: THREE.DoubleSide });

const Helicopter = ({ scale, thermal, power }: { scale: number; thermal: boolean; power: React.MutableRefObject<number> }) => {
  const gltf = useGLTF(URL) as unknown as GLTF;
  const body = useRef<THREE.Group>(null);

  const kit = useMemo(() => {
    const owned: { dispose: () => void }[] = [];
    const root = new THREE.Group();
    const model = new THREE.Group();
    // Z-up to Y-up, then turn the nose from -X to +Z.
    model.rotation.set(-Math.PI / 2, 0, Math.PI / 2, "XYZ");
    model.position.y = -SKID;
    root.add(model);
    const main = new THREE.Group();
    main.position.copy(MAIN_HUB);
    const tail = new THREE.Group();
    tail.position.copy(TAIL_HUB);
    model.add(main, tail);

    const cache = new Map<number, THREE.Material>();
    const materialFor = (index: number) => {
      const m = cache.get(index);
      if (m) return m;
      const def = gltf.parser.json.materials[index];
      const ext: SpecGloss = def.extensions?.KHR_materials_pbrSpecularGlossiness ?? {};
      const name: string = def.name ?? "";
      const [r, g, b, a] = ext.diffuseFactor ?? [1, 1, 1, 1];
      let mat: THREE.Material;
      if (name === "beacon") mat = new THREE.MeshBasicMaterial({ color: 0xff3020 });
      else if (thermal) mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.75, 0.75), side: THREE.DoubleSide });
      else {
        const std = new THREE.MeshStandardMaterial({
          color: new THREE.Color(r, g, b),
          roughness: 0.7,
          metalness: 0.1,
          side: THREE.DoubleSide,
          transparent: name === "transparent",
          opacity: name === "transparent" ? Math.min(a, 0.5) : 1,
        });
        // This model stores textures in an extension three.js no longer reads.
        if (ext.diffuseTexture) {
          gltf.parser.getDependency("texture", ext.diffuseTexture.index).then((t: THREE.Texture) => {
            t.colorSpace = THREE.SRGBColorSpace;
            std.map = t;
            std.needsUpdate = true;
          });
        }
        mat = std;
      }
      cache.set(index, mat);
      owned.push(mat);
      return mat;
    };

    let beacon: THREE.Object3D | null = null;
    gltf.scene.traverse((o) => {
      const src = o as THREE.Mesh;
      if (!src.isMesh) return;
      const assoc = gltf.parser.associations.get(src) as { meshes?: number; primitives?: number } | undefined;
      const index = gltf.parser.json.meshes[assoc?.meshes ?? 0].primitives[assoc?.primitives ?? 0].material ?? 0;
      const name: string = gltf.parser.json.materials[index].name ?? "";
      const mesh = new THREE.Mesh(src.geometry, materialFor(index));
      if (name.includes("mainrotor")) {
        mesh.position.copy(MAIN_HUB).negate();
        main.add(mesh);
      } else if (name === "DefaultWhite") {
        mesh.position.copy(TAIL_HUB).negate();
        tail.add(mesh);
      } else {
        model.add(mesh);
        if (name === "beacon") beacon = mesh;
      }
    });

    const map = blurTexture();
    const blur = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0 });
    const disc = new THREE.CircleGeometry(6.3, 40);
    const small = new THREE.CircleGeometry(1.3, 20).rotateX(Math.PI / 2);
    owned.push(map, blur, disc, small);
    const mainBlur = new THREE.Mesh(disc, blur);
    mainBlur.position.copy(MAIN_HUB);
    const tailBlur = new THREE.Mesh(small, blur);
    tailBlur.position.copy(TAIL_HUB);
    model.add(mainBlur, tailBlur);
    return { root, main, tail, mainBlur, tailBlur, blur, owned, beacon: beacon as THREE.Object3D | null };
  }, [gltf, thermal]);

  useEffect(() => () => kit.owned.forEach((o) => o.dispose()), [kit]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    const p = power.current;
    if (mission.helicopterDown) {
      // Charred hulk without rotors.
      kit.main.visible = kit.tail.visible = kit.mainBlur.visible = kit.tailBlur.visible = false;
      kit.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = WRECK;
      });
      if (body.current) body.current.rotation.z = 0.25;
      return;
    }
    const spin = 6 + p * 16;
    kit.main.rotation.z += spin * dt;
    kit.tail.rotation.y += spin * 2.3 * dt;
    kit.mainBlur.rotation.z += spin * 0.37 * dt;
    kit.tailBlur.rotation.y += spin * dt;
    kit.blur.opacity = THREE.MathUtils.smoothstep(p, 0.3, 1);
    if (kit.beacon) kit.beacon.visible = t % 1 < 0.3;
    if (body.current) {
      body.current.position.y = Math.sin(t * 45) * 0.012 * p * scale;
      body.current.rotation.z = Math.sin(t * 31) * 0.003 * p;
    }
  });

  return (
    <group ref={body}>
      <primitive object={kit.root} scale={scale} />
    </group>
  );
};

useGLTF.preload(URL);
export default Helicopter;
