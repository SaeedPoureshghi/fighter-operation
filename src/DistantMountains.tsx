import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DronePose } from "./WorldMap";
import { COAST_GLSL, SEA_LEVEL } from "./coast";
import { HELIBASE } from "./roads";
import { AIRBASE, RUNWAY_START } from "./airbaseLayout";

interface DistantMountainsProps {
  poseRef: React.MutableRefObject<DronePose>;
}

const noise = new ImprovedNoise();
const { clamp, smoothstep, degToRad } = THREE.MathUtils;

const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);

// Matches the average color of the sand texture.
const SAND_COLOR = srgb(194, 160, 108);
// Sits just below the lowest dunes of the chunked terrain.
const FLOOR_HEIGHT = -2;
const FLOOR_RADIUS = 60000;
// The ranges stay fixed while the pilot is within this distance of their anchor.
// Beyond it the anchor is towed along, so the mountains can never be reached.
const FREE_RADIUS = 14000;
// Midway between the airbase and the helicopter base, so the whole play area sits inside the ranges.
const HOME = { x: (HELIBASE.x + AIRBASE.x) / 2, z: (HELIBASE.z + AIRBASE.z) / 2 };

const ROCK_DARK = srgb(96, 72, 58);
const ROCK_MID = srgb(138, 106, 84);
const ROCK_LIGHT = srgb(180, 148, 118);
const SCREE = srgb(166, 136, 104);
const SUN = new THREE.Vector3(180, 220, 80).normalize();
// Raw output color of the sky dome at the horizon.
const HORIZON = new THREE.Color("#d7e7f4");

// Sharp crests separated by smooth valleys.
const ridged = (x: number, z: number, seed: number, octaves: number) => {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(noise.noise(x * freq + seed, z * freq - seed, seed + i * 3.1));
    n *= n * weight;
    weight = clamp(n * 1.6, 0, 1);
    sum += n * amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum;
};

interface RangeSpec {
  // Compass bearings in degrees covered by the range, as seen from the anchor.
  from: number;
  to: number;
  distance: number;
  depth: number;
  height: number;
  seed: number;
}

// Separate ranges at different depths, with open gaps between them.
// Bearings follow the HUD: 0 is ahead at spawn, 270 is inland.
const RANGES: RangeSpec[] = [
  // Nearer, lower ranges and isolated massifs.
  { from: 318, to: 352, distance: 17000, depth: 5000, height: 1300, seed: 1.3 },
  { from: 262, to: 300, distance: 18500, depth: 5500, height: 1500, seed: 2.7 },
  { from: 205, to: 232, distance: 16500, depth: 4500, height: 1100, seed: 3.9 },
  { from: 345, to: 365, distance: 21000, depth: 4500, height: 1200, seed: 5.1 },
  { from: 175, to: 195, distance: 20500, depth: 4500, height: 1100, seed: 6.4 },
  { from: 40, to: 140, distance: 18000, depth: 5000, height: 1300, seed: 7.2 },
  // Middle ranges.
  { from: 285, to: 335, distance: 25000, depth: 7000, height: 2300, seed: 8.8 },
  { from: 220, to: 275, distance: 24000, depth: 7000, height: 2100, seed: 9.6 },
  { from: 170, to: 215, distance: 26000, depth: 7000, height: 2000, seed: 10.3 },
  { from: 340, to: 385, distance: 25500, depth: 7000, height: 2100, seed: 11.7 },
  { from: 40, to: 140, distance: 25000, depth: 7000, height: 2100, seed: 12.9 },
  // Tallest ranges at the back.
  { from: 240, to: 310, distance: 33000, depth: 9000, height: 3300, seed: 14.2 },
  { from: 300, to: 370, distance: 34000, depth: 9000, height: 3100, seed: 15.5 },
  { from: 165, to: 245, distance: 33000, depth: 9000, height: 3000, seed: 16.1 },
  { from: 10, to: 170, distance: 33500, depth: 9000, height: 3000, seed: 17.4 },
];

const createRange = ({ from, to, distance: base, depth, height, seed }: RangeSpec) => {
  const distance = base + 6000;
  const span = degToRad(to - from);
  const length = span * distance;
  const along = Math.max(40, Math.round(length / 220));
  const across = 28;
  const stride = along + 1;
  const count = stride * (across + 1);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const detail = new Float32Array(count);
  const rise = new Float32Array(count);
  const scale = height / 700;

  for (let a = 0; a <= along; a++) {
    const u = a / along;
    const bearing = degToRad(from) + span * u;
    // The spine wanders in and out so the range doesn't read as a ring.
    const wander = noise.noise(u * length / 9000 + seed, seed, 0.5) * depth * 1.1;
    const taper = smoothstep(u, 0, 0.22) * smoothstep(1 - u, 0, 0.22);
    const broad = noise.noise(u * length / 7000 + seed, 3.1, seed) * 0.7 + noise.noise(u * length / 2500, seed, 7.7) * 0.3;
    const massif = clamp(0.75 + broad * 1.1, 0.3, 1.25);
    const halfDepth = depth * 0.5 * (0.55 + 0.45 * taper);
    for (let r = 0; r <= across; r++) {
      const t = r / across;
      const radius = distance + wander + (t - 0.5) * 2 * halfDepth;
      // Bearing 90 points toward -X.
      const x = -Math.sin(bearing) * radius;
      const z = Math.cos(bearing) * radius;
      const ridge = Math.pow(Math.max(0, Math.sin(t * Math.PI)), 1.4);
      const crest = ridged(x / (1100 * scale), z / (1100 * scale), seed, 5);
      const gully = noise.noise(u * length / (180 * scale) + seed, t * 2.5, seed);
      const h = height * massif * (0.35 + crest * 1.15) * ridge * taper + gully * height * 0.05 * ridge * taper;
      const i = r * stride + a;
      positions[i * 3] = x;
      positions[i * 3 + 1] = FLOOR_HEIGHT - 15 + Math.max(0, h);
      positions[i * 3 + 2] = z;
      detail[i] = crest + gully * 0.5;
      rise[i] = ridge * taper;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < across; r++) {
    for (let a = 0; a < along; a++) {
      const i = r * stride + a;
      const j = i + stride;
      indices.push(i, j, i + 1, j, j + 1, i + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;

  const n = new THREE.Vector3();
  const color = new THREE.Color();
  const floor = SAND_COLOR.clone().multiplyScalar(0.6);
  for (let i = 0; i < count; i++) {
    n.fromBufferAttribute(normals, i);
    if (n.y < 0) n.negate();
    const x = positions[i * 3];
    const h = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const altitude = clamp(h / height, 0, 1);
    const steep = 1 - smoothstep(n.y, 0.55, 0.92);
    const warp = noise.noise(x / (700 * scale), z / (700 * scale), seed) * 120 * scale;
    const band = Math.sin((h + warp) / (45 * scale)) * 0.5 + Math.sin((h + warp) / (17 * scale)) * 0.25;
    color.copy(ROCK_MID).lerp(band > 0 ? ROCK_LIGHT : ROCK_DARK, Math.abs(band) * 0.9);
    color.lerp(SCREE, (1 - steep) * 0.55);
    color.lerp(ROCK_LIGHT, altitude * 0.35);
    const cavity = clamp(0.75 + detail[i] * 0.6, 0.6, 1.25);
    const light = 0.22 + Math.max(0, n.dot(SUN)) * 0.75 + n.y * 0.06;
    color.multiplyScalar(light * cavity);
    color.lerp(floor, 1 - smoothstep(rise[i], 0.02, 0.3));
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute("normal");
  return geometry;
};

const HAZE_GLSL = `
  uniform vec3 horizon;
  // Air thickens with distance and pools near the ground.
  float hazeAt(float dist, float height) {
    float air = 1.0 - exp(-max(dist - 2000.0, 0.0) / 26000.0);
    float low = exp(-max(height, 0.0) / 400.0);
    return clamp(air * 0.8 + low * smoothstep(5000.0, 16000.0, dist) * 0.15, 0.0, 0.9);
  }
  // Dusty warm haze near the ground, turning to sky color higher up.
  vec3 hazeColor(float height) {
    return mix(vec3(0.70, 0.72, 0.75), horizon * vec3(0.92, 0.95, 1.02), smoothstep(0.0, 1000.0, height));
  }
`;

const createRockMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { horizon: { value: HORIZON } },
    side: THREE.DoubleSide,
    vertexColors: true,
    vertexShader: `
      varying vec3 vColor;
      varying vec3 vWorld;
      varying vec3 vLocal;
      ${COAST_GLSL}
      void main() {
        vColor = color;
        vLocal = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        // The ranges sink away toward the coast, leaving the sea horizon open.
        float keep = smoothstep(800.0, 6000.0, inland(world.xz));
        world.y = mix(${(SEA_LEVEL - 150).toFixed(1)}, world.y, keep);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying vec3 vWorld;
      varying vec3 vLocal;
      ${HAZE_GLSL}
      float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vnoise(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        if (vWorld.y < ${(FLOOR_HEIGHT - 1).toFixed(1)}) discard;
        float grain = vnoise(vLocal / vec3(260.0, 420.0, 260.0)) * 0.6 + vnoise(vLocal / 110.0) * 0.4;
        vec3 c = vColor * mix(1.0, 0.75 + grain * 0.5, smoothstep(50.0, 400.0, vLocal.y));
        c = pow(c, vec3(1.0 / 2.2));
        float dist = length(vWorld - cameraPosition);
        gl_FragColor = vec4(mix(c, hazeColor(vWorld.y), hazeAt(dist, vWorld.y)), 1.0);
      }
    `,
  });

// Sand beyond the loaded terrain, fading into the same haze as the mountains.
const createFloorMaterial = () => {
  // Pushed back in depth so it never fights with the terrain above it.
  const material = new THREE.MeshLambertMaterial({
    color: SAND_COLOR,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 8,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.horizon = { value: HORIZON };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFloor;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFloor = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vFloor;\n${COAST_GLSL}\n${HAZE_GLSL}`)
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        float floorDist = length(vFloor - cameraPosition);
        if (inland(vFloor.xz) < mix(150.0, 0.0, smoothstep(4000.0, 6000.0, floorDist))) discard;`
      )
      .replace(
        "#include <fog_fragment>",
        `#include <fog_fragment>
        // Matches the scene fog nearby, then eases off so the plain reaches the ranges.
        float nearFog = 1.0 - exp(-pow(0.00012 * floorDist, 2.0));
        float farFog = mix(0.3, 0.75, smoothstep(5000.0, 18000.0, floorDist));
        float toSky = smoothstep(12000.0, 36000.0, floorDist);
        vec3 floorHaze = mix(vec3(0.718, 0.831, 0.918), hazeColor(0.0), smoothstep(5000.0, 14000.0, floorDist));
        floorHaze = mix(floorHaze, horizon, toSky);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, floorHaze, max(min(nearFog, farFog), toSky));`
      );
  };
  material.customProgramCacheKey = () => "coast-floor-far";
  return material;
};

let cache: THREE.BufferGeometry | null = null;
// Kept outside the component so the ranges stay put across view switches.
const anchor = { ...HOME };

const DistantMountains = ({ poseRef }: DistantMountainsProps) => {
  const floorRef = useRef<THREE.Group>(null);
  const rangeRef = useRef<THREE.Mesh>(null);

  const geometry = useMemo(() => {
    if (!cache) {
      const parts = RANGES.map(createRange);
      cache = mergeGeometries(parts) as THREE.BufferGeometry;
      parts.forEach((p) => p.dispose());
    }
    return cache;
  }, []);
  const material = useMemo(createRockMaterial, []);
  const floorMaterial = useMemo(createFloorMaterial, []);
  useEffect(
    () => () => {
      material.dispose();
      floorMaterial.dispose();
    },
    [material, floorMaterial]
  );

  useFrame(() => {
    const { x, z } = poseRef.current;
    floorRef.current?.position.set(x, 0, z);
    // Starting on the runway after a long training flight brings the ranges home too.
    if (Math.hypot(x - RUNWAY_START.x, z - RUNWAY_START.z) < 50) Object.assign(anchor, HOME);
    const dx = x - anchor.x;
    const dz = z - anchor.z;
    const d = Math.hypot(dx, dz);
    if (d > FREE_RADIUS) {
      const pull = (d - FREE_RADIUS) / d;
      anchor.x += dx * pull;
      anchor.z += dz * pull;
    }
    rangeRef.current?.position.set(anchor.x, 0, anchor.z);
  });

  return (
    <group name="distant-mountains">
      <group ref={floorRef}>
        <mesh rotation-x={-Math.PI / 2} position-y={FLOOR_HEIGHT} frustumCulled={false} material={floorMaterial}>
          <circleGeometry args={[FLOOR_RADIUS, 64]} />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={SEA_LEVEL - 70} frustumCulled={false}>
          <circleGeometry args={[12000, 48]} />
          <meshBasicMaterial color="#8a7a5c" />
        </mesh>
      </group>
      <mesh ref={rangeRef} geometry={geometry} material={material} frustumCulled={false} position={[anchor.x, 0, anchor.z]} />
    </group>
  );
};

export default DistantMountains;
