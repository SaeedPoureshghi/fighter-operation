import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rocksInRow } from "./rockLayout";
import { SEA_LEVEL, coastX } from "./coast";

const noise = new ImprovedNoise();
const PER_VARIANT = 160;
const MAX_FOAM = 400;

// Unit rock: radius 1, height 1, with ledges, cracks and a weathered top.
const buildRock = (seed: number, taper: number) => {
  let g: THREE.BufferGeometry = new THREE.CylinderGeometry(taper, 1, 1, 18, 16, false).translate(0, 0.5, 0);
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  g = mergeVertices(g);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const dark = new THREE.Color(0x7a6452);
  const light = new THREE.Color(0xc4a888);
  const wet = new THREE.Color(0x3a3430);
  const moss = new THREE.Color(0x6d7a44);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const big = noise.noise(ca * 1.3 + seed, y * 1.5, sa * 1.3);
    const fine = noise.noise(ca * 4 + seed, y * 6, sa * 4);
    const crack = Math.abs(noise.noise(ca * 2.5 - seed, y * 0.6, sa * 2.5));
    const ledge = Math.sin(y * 22 + big * 3) * 0.04;
    const k = 1 + big * 0.45 + fine * 0.15 + ledge - Math.max(0, 0.12 - crack) * 1.5;
    // Flare at the base and round off the crown.
    const flare = 1 + 0.35 * Math.max(0, 1 - y * 4);
    const crown = y > 0.85 ? 1 - (y - 0.85) * 2.2 : 1;
    const s = r > 1e-3 ? k * flare * crown : 1;
    const lift = noise.noise(x * 1.5 + seed, 3.3, z * 1.5) * 0.12 * y;
    pos.setXYZ(i, x * s, y + lift, z * s);

    const band = Math.sin(y * 30 + big * 4) * 0.5 + 0.5;
    c.copy(dark).lerp(light, THREE.MathUtils.clamp(0.3 + band * 0.4 + fine * 0.8, 0, 1));
    if (crack < 0.08) c.multiplyScalar(0.7);
    c.lerp(wet, 1 - THREE.MathUtils.smoothstep(y, 0.12, 0.3));
    c.lerp(moss, THREE.MathUtils.smoothstep(y, 0.92, 1) * 0.35);
    c.toArray(colors, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
};

const foamTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.5, "rgba(255,255,255,0.7)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
};

const dummy = new THREE.Object3D();

const CoastRocks = ({ cz }: { cz: number }) => {
  const { meshes, foam, material, foamMaterial, map } = useMemo(() => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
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
      opacity: 0.55,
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
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(r.radius * 1.9);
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
