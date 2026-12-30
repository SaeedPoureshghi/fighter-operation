import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GEAR_HEIGHT } from "./airbaseLayout";
import { FIGHTER_LENGTH, fighterFrame } from "./fighterFrame";
import { Aircraft, useAircraft } from "./aircraft";


const paint = (g: THREE.BufferGeometry, hex: number) => {
  const flat = g.toNonIndexed();
  flat.deleteAttribute("uv");
  const c = new THREE.Color(hex);
  const colors = new Float32Array(flat.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
  flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return flat;
};

// One leg hanging down from its hinge.
const leg = (r: number, w: number, door: number, mountY: number) => {
  const len = GEAR_HEIGHT + mountY - r;
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.16, 0.13, len, 8).translate(0, -len / 2, 0), 0xd8d8d4),
    paint(new THREE.CylinderGeometry(0.08, 0.08, len * 0.8, 6).rotateX(0.6).translate(0, -len * 0.35, -0.45), 0x9a9a98),
    paint(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(0, -len, 0), 0x1a1a1a),
    paint(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.06, 10).rotateZ(Math.PI / 2).translate(0, -len, 0), 0xb0b0aa),
    paint(new THREE.BoxGeometry(0.06, len * 0.5, 1.1).translate(door, -len * 0.3, 0), 0x8c9094),
  ]) as THREE.BufferGeometry;
};

// Retractable landing gear. With `fixed`, it stays down.
const LandingGear = ({ fixed = false, aircraft }: { fixed?: boolean; aircraft?: Aircraft }) => {
  const selected = useAircraft();
  const { gear } = aircraft ?? selected;
  const L = FIGHTER_LENGTH;
  const mountY = gear.y * L;
  const LEGS = [
    { x: 0, z: gear.nose * L, nose: true },
    { x: gear.spread * L, z: gear.main * L, nose: false },
    { x: -gear.spread * L, z: gear.main * L, nose: false },
  ];
  const group = useRef<THREE.Group>(null);
  const kit = useMemo(
    () => ({
      nose: leg(0.5, 0.4, 0.5, mountY),
      main: leg(0.65, 0.55, 0.6, mountY),
      material: new THREE.MeshLambertMaterial({ vertexColors: true }),
    }),
    [mountY]
  );
  useEffect(
    () => () => {
      kit.nose.dispose();
      kit.main.dispose();
      kit.material.dispose();
    },
    [kit]
  );

  useFrame(() => {
    const g = group.current;
    if (!g) return;
    const down = fixed ? 1 : fighterFrame.gear;
    g.visible = down > 0.02;
    if (!g.visible) return;
    const fold = 1 - down;
    g.children.forEach((child, i) => {
      const l = LEGS[i];
      if (l.nose) child.rotation.x = -fold * 1.5;
      else child.rotation.z = -Math.sign(l.x) * fold * 1.5;
      child.scale.setScalar(0.4 + 0.6 * Math.min(1, down * 2));
    });
  });

  return (
    <group ref={group} visible={fixed}>
      {LEGS.map((l, i) => (
        <mesh
          key={i}
          geometry={l.nose ? kit.nose : kit.main}
          material={kit.material}
          position={[l.x, mountY, l.z]}
          scale-x={l.x < 0 ? -1 : 1}
        />
      ))}
    </group>
  );
};

export default LandingGear;
