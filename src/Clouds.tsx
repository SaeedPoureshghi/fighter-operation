import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { createRng } from "./desertWorld";

const SPAN = 12000;
const CLOUDS = 70;
const PUFFS = 18;

const createCloudTexture = () => {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const rng = createRng(7);
    const dot = (x: number, y: number, r: number, a: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.6})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    };
    dot(64, 64, 50, 0.9);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const d = 18 + rng() * 10;
      dot(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 16 + rng() * 14, 0.7);
    }
  }
  return new THREE.CanvasTexture(canvas);
};

const vertexShader = `
  attribute vec3 center;
  attribute vec4 puff;
  uniform float time;
  uniform float span;
  varying vec2 vUv;
  varying float vShade;
  varying float vFade;
  void main() {
    vUv = uv;
    vShade = puff.w;
    // Clouds drift with the wind and wrap around the viewer.
    vec2 drift = vec2(18.0, 6.0) * time;
    vec2 rel = mod(center.xz + drift - cameraPosition.xz + span * 0.5, span) - span * 0.5;
    vFade = 1.0 - smoothstep(span * 0.32, span * 0.48, length(rel));
    vec3 world = vec3(cameraPosition.x + rel.x, center.y, cameraPosition.z + rel.y) + puff.xyz;
    vec4 mv = viewMatrix * vec4(world, 1.0);
    mv.xy += position.xy * vec2(1.5, 0.85) * (380.0 + 220.0 * fract(puff.x * 0.137 + puff.z * 0.071));
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = `
  uniform sampler2D map;
  varying vec2 vUv;
  varying float vShade;
  varying float vFade;
  void main() {
    float a = texture2D(map, vUv).a;
    float light = clamp(vShade * 0.7 + vUv.y * 0.45, 0.0, 1.0);
    vec3 color = mix(vec3(0.68, 0.74, 0.83), vec3(1.0, 0.99, 0.97), light);
    gl_FragColor = vec4(color, a * 0.85 * vFade);
  }
`;

const Clouds = () => {
  const mesh = useMemo(() => {
    const rng = createRng(2024);
    const centers: number[] = [];
    const puffs: number[] = [];
    for (let c = 0; c < CLOUDS; c++) {
      const cx = rng() * SPAN;
      const cz = rng() * SPAN;
      const cy = 1700 + rng() * 700;
      const size = 0.9 + rng() * 1.1;
      const turn = rng() * Math.PI;
      const list: number[][] = [];
      for (let i = 0; i < PUFFS; i++) {
        const along = (rng() - 0.5) * 2;
        const across = (rng() - 0.5) * 260 * size;
        const lift = (1 - along * along) * rng() * 130 * size;
        const l = along * 420 * size;
        list.push([
          Math.cos(turn) * l - Math.sin(turn) * across,
          lift,
          Math.sin(turn) * l + Math.cos(turn) * across,
          lift / (130 * size),
        ]);
      }
      list.sort((a, b) => a[1] - b[1]).forEach((p) => {
        centers.push(cx, cy, cz);
        puffs.push(...p);
      });
    }
    const quad = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.attributes.position);
    geometry.setAttribute("uv", quad.attributes.uv);
    geometry.setAttribute("center", new THREE.InstancedBufferAttribute(new Float32Array(centers), 3));
    geometry.setAttribute("puff", new THREE.InstancedBufferAttribute(new Float32Array(puffs), 4));
    geometry.instanceCount = CLOUDS * PUFFS;
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: createCloudTexture() }, time: { value: 0 }, span: { value: SPAN } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
    });
    const built = new THREE.Mesh(geometry, material);
    built.name = "clouds";
    built.frustumCulled = false;
    return built;
  }, []);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.uniforms.map.value.dispose();
      mesh.material.dispose();
    },
    [mesh]
  );

  useFrame(({ clock }) => {
    mesh.material.uniforms.time.value = clock.elapsedTime;
  });

  return <primitive object={mesh} />;
};

export default Clouds;
