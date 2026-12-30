import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { FIGHTER_LENGTH, fighterFrame } from "./fighterFrame";
import { useAircraft } from "./aircraft";

const vertexShader = `
  varying float vAlong;
  varying float vFacing;
  void main() {
    vAlong = uv.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFacing = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = `
  uniform float time;
  uniform float power;
  uniform float core;
  varying float vAlong;
  varying float vFacing;
  void main() {
    float t = vAlong;
    // Shock diamonds: bright bands spaced along the plume.
    float diamonds = pow(0.5 + 0.5 * cos(t * 34.0 - time * 3.0), 3.0) * (1.0 - t);
    float flicker = 0.85 + 0.15 * sin(time * 60.0 + t * 20.0) * sin(time * 37.0);
    vec3 hot = vec3(1.0, 0.95, 0.85);
    vec3 mid = mix(vec3(1.0, 0.55, 0.18), vec3(0.75, 0.8, 1.0), core);
    vec3 tail = vec3(0.95, 0.25, 0.08);
    vec3 color = mix(hot, mid, smoothstep(0.0, 0.3, t));
    color = mix(color, tail, smoothstep(0.35, 1.0, t));
    color += diamonds * vec3(0.6, 0.55, 0.7);
    float edge = 0.25 + 0.75 * pow(vFacing, 1.2);
    float a = edge * pow(1.0 - t, 0.9) * flicker * power * (0.9 + diamonds * 0.8);
    gl_FragColor = vec4(color, min(1.0, a * mix(0.85, 1.0, core)));
  }
`;

// Open tube running back along -Z from the nozzle, tapering toward the tail.
const plumeGeometry = (radius: number, length: number, flat: boolean) => {
  const points: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    points.push(new THREE.Vector2(radius * (1 - t * t * 0.85) * (1 + 0.15 * Math.sin(t * Math.PI)), t * length));
  }
  const geometry = new THREE.LatheGeometry(points, 16);
  const uv = geometry.attributes.uv;
  const pos = geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, pos.getY(i) / length);
  geometry.rotateX(-Math.PI / 2);
  // F-22 nozzles are wide and flat.
  if (flat) geometry.scale(1.15, 0.75, 1);
  else geometry.scale(0.75, 0.75, 1);
  return geometry;
};

const glowTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,240,220,1)");
    g.addColorStop(0.25, "rgba(255,170,80,0.8)");
    g.addColorStop(1, "rgba(255,80,20,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(canvas);
};

// Without `power`, the flames follow the player's afterburner.
const Afterburner = ({ power: fixed }: { power?: number }) => {
  const group = useRef<THREE.Group>(null);
  const { flatNozzle, nozzle } = useAircraft();
  const [nx, ny, nz] = nozzle.map((v) => v * FIGHTER_LENGTH);

  const fx = useMemo(() => {
    const r = FIGHTER_LENGTH * 0.036;
    const material = (core: number) =>
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, power: { value: 0 }, core: { value: core } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
    const map = glowTexture();
    return {
      outer: plumeGeometry(r * 1.2, FIGHTER_LENGTH * 0.6, flatNozzle),
      inner: plumeGeometry(r * 0.75, FIGHTER_LENGTH * 0.38, flatNozzle),
      outerMat: material(0),
      innerMat: material(1),
      map,
      glow: new THREE.SpriteMaterial({
        map,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    };
  }, [flatNozzle]);

  useEffect(
    () => () => {
      Object.values(fx).forEach((item) => item.dispose());
    },
    [fx]
  );

  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const power = fixed ?? fighterFrame.burner;
    g.visible = power > 0.02;
    if (!g.visible) return;
    const t = clock.elapsedTime;
    for (const m of [fx.outerMat, fx.innerMat]) {
      m.uniforms.time.value = t;
      m.uniforms.power.value = power;
    }
    fx.glow.opacity = power;
    g.children.forEach((nozzle, i) => {
      const flicker = 1 + Math.sin(t * 50 + i * 2) * 0.05 + Math.random() * 0.05;
      nozzle.scale.set(0.6 + 0.4 * power, 0.6 + 0.4 * power, (0.2 + 0.8 * power) * flicker);
    });
  });

  const glowSize = FIGHTER_LENGTH * 0.16;
  return (
    <group ref={group} visible={false}>
      {[1, -1].map((side) => (
        <group key={side} position={[nx * side, ny, nz]}>
          <mesh geometry={fx.outer} material={fx.outerMat} frustumCulled={false} renderOrder={3} />
          <mesh geometry={fx.inner} material={fx.innerMat} frustumCulled={false} renderOrder={3} />
          <sprite material={fx.glow} scale={[glowSize, glowSize, 1]} position={[0, 0, -FIGHTER_LENGTH * 0.02]} />
        </group>
      ))}
    </group>
  );
};

export default Afterburner;
