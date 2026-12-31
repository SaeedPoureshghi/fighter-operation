import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rocksInRow } from "./rockLayout";
import { SEA_LEVEL, coastX } from "./coast";

const noise = new ImprovedNoise();
const PER_VARIANT = 160;
const MAX_FOAM = 400;

// Unit rock: radius 1, height 1. A broken, faceted boulder with a wide foot and a wet waterline.
const buildRock = (seed: number, taper: number) => {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 4);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const dark = new THREE.Color(0x665a4e);
  const light = new THREE.Color(0xae977a);
  const wet = new THREE.Color(0x342f2a);
  const moss = new THREE.Color(0x6d7446);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const big = noise.noise(p.x * 1.4 + seed, p.y * 1.4, p.z * 1.4);
    const mid = noise.noise(p.x * 3.1 - seed, p.y * 3.1, p.z * 3.1);
    const fine = noise.noise(p.x * 7 + seed, p.y * 7, p.z * 7);
    // Ridged noise cuts sharp gullies and flat faces.
    const crack = Math.abs(noise.noise(p.x * 2.2, p.y * 0.9 + seed, p.z * 2.2));
    const k = 1 + big * 0.55 + mid * 0.28 + fine * 0.1 - Math.max(0, 0.14 - crack) * 1.6;
    const y = THREE.MathUtils.clamp((p.y + 1) / 2, 0, 1);
    const width = k * (1.25 - y * (1.25 - taper) * 0.8);
    const top = Math.min(1.05, y * (1 + big * 0.5 + mid * 0.2));
    pos.setXYZ(i, p.x * width, top, p.z * width);

    const band = Math.sin(top * 22 + big * 5) * 0.5 + 0.5;
    c.copy(dark).lerp(light, THREE.MathUtils.clamp(0.2 + band * 0.4 + mid * 0.9 + top * 0.2, 0, 1));
    if (crack < 0.09) c.multiplyScalar(0.72);
    c.lerp(wet, 1 - THREE.MathUtils.smoothstep(top, 0.2, 0.4));
    c.lerp(moss, THREE.MathUtils.smoothstep(top, 0.8, 1) * 0.45);
    c.toArray(colors, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
};

// Broken surf around a rock: patchy, and empty in the middle.
const foamTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const image = ctx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const dx = (x - 128) / 128;
        const dy = (y - 128) / 128;
        const r = Math.hypot(dx, dy) + noise.noise(x / 26, y / 26, 0.3) * 0.22;
        const ring = THREE.MathUtils.smoothstep(r, 0.35, 0.52) * (1 - THREE.MathUtils.smoothstep(r, 0.55, 0.92));
        const patch = THREE.MathUtils.smoothstep(noise.noise(x / 11, y / 11, 1.7), -0.25, 0.35);
        const i = (y * 256 + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
        image.data[i + 3] = 255 * ring * patch;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  return new THREE.CanvasTexture(canvas);
};

const dummy = new THREE.Object3D();

const CoastRocks = ({ cz }: { cz: number }) => {
  const { meshes, foam, material, foamMaterial, map } = useMemo(() => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const built = [0.75, 0.55, 0.9, 0.4].map((taper, i) => {
      const mesh = new THREE.InstancedMesh(buildRock(i * 7.3 + 1, taper), mat, PER_VARIANT);
      mesh.count = 0;
      mesh.frustumCulled = false;
      return mesh;
    });
    const tex = foamTexture();
    const fm = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    const rings = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), fm, MAX_FOAM);
    rings.count = 0;
    rings.frustumCulled = false;
    return { meshes: built, foam: rings, material: mat, foamMaterial: fm, map: tex };
  }, []);

  useEffect(() => {
    meshes.forEach((m) => (m.count = 0));
    foam.count = 0;
    for (let row = cz - 5; row <= cz + 5; row++) {
      for (const r of rocksInRow(row)) {
        const mesh = meshes[r.variant];
        if (mesh.count >= PER_VARIANT) continue;
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(r.tilt, r.rotation, r.tilt * 0.7);
        dummy.scale.set(r.radius, r.height, r.radius);
        dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count++, dummy.matrix);

        // White water lapping around rocks that stand in the sea.
        if (r.x < coastX(r.z) + 10 && foam.count < MAX_FOAM) {
          dummy.position.set(r.x, SEA_LEVEL + 0.5, r.z);
          dummy.rotation.set(0, r.rotation, 0);
          dummy.scale.set(r.radius * 2.6, 1, r.radius * 2.2);
          dummy.updateMatrix();
          foam.setMatrixAt(foam.count++, dummy.matrix);
        }
      }
    }
    [...meshes, foam].forEach((m) => (m.instanceMatrix.needsUpdate = true));
  }, [cz, meshes, foam]);

  useEffect(
    () => () => {
      [...meshes, foam].forEach((m) => {
        m.geometry.dispose();
        m.dispose();
      });
      material.dispose();
      foamMaterial.dispose();
      map.dispose();
    },
    [meshes, foam, material, foamMaterial, map]
  );

  return (
    <group name="coast-rocks">
      {meshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
      <primitive object={foam} />
    </group>
  );
};

export default CoastRocks;
