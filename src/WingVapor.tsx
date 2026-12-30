import { useEffect, useMemo } from "react";
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { FIGHTER_LENGTH, fighterFrame } from "./fighterFrame";
import { getAircraft } from "./aircraft";

const SAMPLES = 40;
const SIDES = [-1, 1];

// Vapor trails streaming off the wingtips in hard turns.
const WingVapor = () => {
  const { scene } = useThree();
  const trails = useMemo(
    () =>
      SIDES.map(() => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SAMPLES * 6), 3));
        geometry.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(SAMPLES * 2), 1));
        const index: number[] = [];
        for (let i = 0; i < SAMPLES - 1; i++) {
          const a = i * 2;
          index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        geometry.setIndex(index);
        const material = new THREE.ShaderMaterial({
          vertexShader: `attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(1.0, 1.0, 1.0, vA); }`,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = 2;
        return { mesh, points: [] as { p: THREE.Vector3; side: THREE.Vector3; a: number }[] };
      }),
    []
  );

  useEffect(
    () => () =>
      trails.forEach(({ mesh }) => {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }),
    [trails]
  );

  useFrame(() => {
    const strength = THREE.MathUtils.clamp((fighterFrame.gForce - 3) / 4, 0, 1) * 0.6;
    trails.forEach((trail, k) => {
      const [tx, ty, tz] = getAircraft().tips;
      const p = new THREE.Vector3(tx * SIDES[k], ty, tz).multiplyScalar(FIGHTER_LENGTH).applyMatrix4(fighterFrame.matrix);
      const side = new THREE.Vector3(0.5, 0.5, 0).transformDirection(fighterFrame.matrix);
      trail.points.unshift({ p, side, a: strength });
      if (trail.points.length > SAMPLES) trail.points.pop();
      const pos = trail.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const alpha = trail.mesh.geometry.attributes.alpha as THREE.BufferAttribute;
      for (let i = 0; i < SAMPLES; i++) {
        const s = trail.points[Math.min(i, trail.points.length - 1)];
        const w = 0.15 + (i / SAMPLES) * 0.6;
        pos.setXYZ(i * 2, s.p.x + s.side.x * w, s.p.y + s.side.y * w, s.p.z + s.side.z * w);
        pos.setXYZ(i * 2 + 1, s.p.x - s.side.x * w, s.p.y - s.side.y * w, s.p.z - s.side.z * w);
        const a = s.a * (1 - i / SAMPLES);
        alpha.setX(i * 2, a);
        alpha.setX(i * 2 + 1, a);
      }
      pos.needsUpdate = true;
      alpha.needsUpdate = true;
    });
  });

  return createPortal(
    <group>
      {trails.map((t, i) => (
        <primitive key={i} object={t.mesh} />
      ))}
    </group>,
    scene
  );
};

export default WingVapor;
