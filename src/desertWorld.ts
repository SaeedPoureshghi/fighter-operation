import * as THREE from "three";
import { ImprovedNoise } from "three/examples/jsm/math/ImprovedNoise.js";
import { HELIBASE, ROAD_GLSL, ZONE, nearRoad, outsideZone, roadTexture } from "./roads";
import { AIRBASE_GLSL, distanceToAirbase, inAirbaseClearZone } from "./airbaseLayout";
import { BEACH_WIDTH, COAST_GLSL, SEA_LEVEL, inland, shoreHeight } from "./coast";

export const CHUNK_SIZE = 800;
export const CHUNK_SEGMENTS = 16;
export const VIEW_RADIUS = 3;
export const GROUND_HEIGHT = 4;
export const MAP_RANGE = 2400;

export type PlotKind = "building" | "army";

export interface BuildingPlot {
  id: string;
  x: number;
  z: number;
  height: number;
  rotation: number;
  kind: PlotKind;
}

const noise = new ImprovedNoise();

export const createRng = (seed: number) => {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const hashChunk = (cx: number, cz: number) =>
  (Math.imul(cx, 374761393) + Math.imul(cz, 668265263)) >>> 0;

// Distance from the airbase or the helicopter base.
export const distanceToBase = (x: number, z: number) =>
  Math.min(distanceToAirbase(x, z), Math.max(0, Math.hypot(x - HELIBASE.x, z - HELIBASE.z) - HELIBASE.radius));
export const nearBase = (x: number, z: number, margin: number) => distanceToBase(x, z) < margin;

export const desertHeightAt = (x: number, z: number) => {
  const dunes =
    noise.noise(x / 280, z / 280, 0.4) * 3.2 +
    noise.noise(x / 90, z / 90, 1.7) * 1.1;
  // The airbase sits on levelled ground.
  const flat = THREE.MathUtils.smoothstep(distanceToBase(x, z), 60, 260);
  return GROUND_HEIGHT + dunes * flat;
};

// Ground shape in the fighter view, where the land slopes down into the sea.
export const terrainHeightAt = (x: number, z: number) => shoreHeight(inland(x, z), desertHeightAt(x, z));

// Where shots land in the fighter view: ground or water surface.
export const surfaceHeightAt = (x: number, z: number) => {
  const d = inland(x, z);
  return d < 0 ? SEA_LEVEL : shoreHeight(d, desertHeightAt(x, z));
};

export const chunkKey = (cx: number, cz: number) => `${cx}:${cz}`;

export const worldToChunk = (value: number) => Math.floor(value / CHUNK_SIZE);

// Share of generated buildings that actually appear in the world.
const SPAWN_DENSITY = 1 / 3;

export const generateChunkPlots = (cx: number, cz: number): BuildingPlot[] => {
  const rng = createRng(hashChunk(cx, cz) || 1);
  const keepRng = createRng((hashChunk(cx, cz) ^ 0x9e3779b9) || 1);
  const keep = () => keepRng() < SPAWN_DENSITY;
  const plots: BuildingPlot[] = [];
  const originX = cx * CHUNK_SIZE;
  const originZ = cz * CHUNK_SIZE;
  const nearSpawn =
    Math.abs(originX + CHUNK_SIZE / 2 - 200) < 900 &&
    Math.abs(originZ + CHUNK_SIZE / 2 - 500) < 900;

  if (nearSpawn || rng() <= 0.42) {
    const centerX = originX + 180 + rng() * (CHUNK_SIZE - 360);
    const centerZ = originZ + 180 + rng() * (CHUNK_SIZE - 360);
    const houseCount = 4 + Math.floor(rng() * 3);

    for (let i = 0; i < houseCount; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = 50 + rng() * 160;
      const plot: BuildingPlot = {
        id: `${cx}:${cz}:building:${i}`,
        x: centerX + Math.cos(angle) * radius,
        z: centerZ + Math.sin(angle) * radius,
        height: 28 + rng() * 16,
        rotation: rng() * Math.PI * 2,
        kind: "building",
      };
      if (keep() && !nearBase(plot.x, plot.z, 250) && !inAirbaseClearZone(plot.x, plot.z)) plots.push(plot);
    }
  }

  // The combat zone is packed with squads so there are always enough targets.
  if (outsideZone(originX + CHUNK_SIZE / 2, originZ + CHUNK_SIZE / 2) === 0) {
    const squadRng = createRng((hashChunk(cx, cz) ^ 0x51ed270b) || 1);
    for (let q = 0; q < 1; q++) {
      let sx = 0, sz = 0, found = false;
      for (let attempt = 0; attempt < 12 && !found; attempt++) {
        sx = originX + 80 + squadRng() * (CHUNK_SIZE - 160);
        sz = originZ + 80 + squadRng() * (CHUNK_SIZE - 160);
        found =
          Math.hypot((sx - ZONE.x) / (ZONE.rx + 400), (sz - ZONE.z) / (ZONE.rz + 400)) < 1 &&
          !nearRoad(sx, sz, 200) &&
          !plots.some((p) => Math.hypot(p.x - sx, p.z - sz) < 160);
      }
      if (!found) continue;
      const heading = squadRng() * Math.PI * 2;
      for (let i = 0; i < 6; i++) {
        plots.push({
          id: `${cx}:${cz}:army${q}:${i}`,
          x: sx + ((i % 2) - 0.5) * 26,
          z: sz + Math.floor(i / 2) * 30,
          height: 18 + squadRng() * 4,
          rotation: heading,
          kind: "army",
        });
      }
    }
    return plots;
  }

  // Soldiers move in squads; about one chunk in three holds a squad.
  const spawnAhead = cx === 0 && cz === 1;
  if (keepRng() < 0.36 || spawnAhead) {
    const squadX = originX + 150 + keepRng() * (CHUNK_SIZE - 300);
    const squadZ = originZ + 150 + keepRng() * (CHUNK_SIZE - 300);
    const squadSize = 4 + Math.floor(keepRng() * 3);
    const heading = keepRng() * Math.PI * 2;
    // Keep squads well clear, since they roam around their spawn.
    if (nearBase(squadX, squadZ, 600) || inAirbaseClearZone(squadX, squadZ, 600)) return plots;
    for (let i = 0; i < squadSize; i++) {
      plots.push({
        id: `${cx}:${cz}:army:${i}`,
        x: squadX + ((i % 2) - 0.5) * 26,
        z: squadZ + Math.floor(i / 2) * 30,
        height: 18 + keepRng() * 4,
        rotation: heading,
        kind: "army",
      });
    }
  }

  return plots;
};

export const getPlotsAround = (x: number, z: number, radius: number) => {
  const minCX = worldToChunk(x - radius);
  const maxCX = worldToChunk(x + radius);
  const minCZ = worldToChunk(z - radius);
  const maxCZ = worldToChunk(z + radius);
  const plots: BuildingPlot[] = [];

  for (let cx = minCX; cx <= maxCX; cx++) {
    for (let cz = minCZ; cz <= maxCZ; cz++) {
      plots.push(...generateChunkPlots(cx, cz));
    }
  }

  return plots;
};

export const generateSandTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return canvas;

  const image = context.createImageData(canvas.width, canvas.height);

  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4;
      const n =
        noise.noise(x / 48, y / 48, 0.2) * 18 +
        noise.noise(x / 16, y / 16, 1.4) * 8;
      image.data[i] = 194 + n;
      image.data[i + 1] = 160 + n * 0.85;
      image.data[i + 2] = 108 + n * 0.55;
      image.data[i + 3] = 255;
    }
  }

  context.putImageData(image, 0, 0);
  return canvas;
};

// Patches of greenery scattered over the desert. The same formula runs in the ground shader.
export const GREEN_GLSL = `
  float greenField(vec2 p) {
    return sin(p.x / 310.0 + sin(p.y / 270.0) * 1.7) * sin(p.y / 350.0 + sin(p.x / 230.0) * 1.3)
      + 0.35 * sin(p.x / 97.0 + p.y / 131.0) + 0.2 * sin(p.y / 71.0 - p.x / 113.0);
  }
`;
export const greenField = (x: number, z: number) =>
  Math.sin(x / 310 + Math.sin(z / 270) * 1.7) * Math.sin(z / 350 + Math.sin(x / 230) * 1.3) +
  0.35 * Math.sin(x / 97 + z / 131) +
  0.2 * Math.sin(z / 71 - x / 113);
export const GREEN_THRESHOLD = 0.45;

export const createSandMaterial = (canvas: HTMLCanvasElement) => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(CHUNK_SIZE / 80, CHUNK_SIZE / 80);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshLambertMaterial({ map: texture });
  // Paint packed-dirt roads with tire ruts over the sand.
  material.onBeforeCompile = (shader) => {
    shader.uniforms.roadMap = { value: roadTexture() };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vRoadPos;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvRoadPos = (modelMatrix * vec4(transformed, 1.0)).xz;"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vRoadPos;\n${ROAD_GLSL}\n${GREEN_GLSL}\n${COAST_GLSL}\n${AIRBASE_GLSL}`)
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        float rd = roadDist(vRoadPos);
        float grain = dot(diffuseColor.rgb, vec3(0.333));
        float shore = inland(vRoadPos);
        float beach = ${(BEACH_WIDTH).toFixed(1)};
        float roadMask = (1.0 - smoothstep(20.0, 30.0, rd + (grain - 0.35) * 30.0)) * smoothstep(beach, beach + 200.0, shore);
        float rut = 1.0 - smoothstep(1.5, 4.0, abs(rd - 10.0));
        vec3 dirt = diffuseColor.rgb * vec3(0.62, 0.56, 0.52) * (1.0 - rut * 0.25);
        float field = greenField(vRoadPos) + (grain - 0.35) * 1.5;
        float grass = smoothstep(${GREEN_THRESHOLD.toFixed(2)}, ${(GREEN_THRESHOLD + 0.3).toFixed(2)}, field)
          * smoothstep(40.0, 90.0, rd) * smoothstep(beach, beach + 150.0, shore)
          * smoothstep(20.0, 120.0, min(airbaseDist(vRoadPos), length(vRoadPos - vec2(${HELIBASE.x.toFixed(1)}, ${HELIBASE.z.toFixed(1)})) - ${HELIBASE.radius.toFixed(1)}));
        vec3 green = grain * mix(vec3(0.75, 0.8, 0.3), vec3(0.42, 0.66, 0.2), smoothstep(0.6, 1.1, field));
        diffuseColor.rgb = mix(diffuseColor.rgb, green, grass * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, dirt, roadMask);
        // Pale dry beach sand, darker where the waves wet it.
        float onBeach = 1.0 - smoothstep(beach * 0.6, beach * 1.1, shore + (grain - 0.35) * 200.0);
        vec3 beachSand = (0.2 + grain * 0.6) * vec3(1.85, 1.45, 0.85);
        float wet = 1.0 - smoothstep(15.0, 70.0, shore + (grain - 0.35) * 60.0);
        beachSand *= mix(vec3(1.0), vec3(0.55, 0.52, 0.5), wet);
        diffuseColor.rgb = mix(diffuseColor.rgb, beachSand, onBeach);`
      );
  };
  return material;
};
