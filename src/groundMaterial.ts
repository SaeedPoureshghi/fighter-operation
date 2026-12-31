// The fighter view's ground: photographed sand, rock and dry grass, plus roads and the beach.
// Textures are CC0 from polyhaven.com.
import * as THREE from "three";
import { AIRBASE_GLSL } from "./airbaseLayout";
import { BEACH_WIDTH, COAST_GLSL } from "./coast";
import { GREEN_GLSL, GREEN_THRESHOLD } from "./desertWorld";
import { HELIBASE, ROAD_GLSL, roadTexture } from "./roads";
import { LANDFORM_GLSL } from "./landforms";
import { SUN_DIRECTION } from "./sunDirection";

// The overall colour of open sand. The textures only add variation around it.
const SAND = new THREE.Color().setRGB(194 / 255, 160 / 255, 108 / 255, THREE.SRGBColorSpace);

// Loads a tiling texture and reports its average colour once it arrives.
const load = (file: string, color: boolean, average?: THREE.Color) => {
  const texture = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/${file}`, () => {
    if (!average) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 16;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(texture.image, 0, 0, 16, 16);
    const data = context.getImageData(0, 0, 16, 16).data;
    const sum = new THREE.Color(0, 0, 0);
    const pixel = new THREE.Color();
    for (let i = 0; i < data.length; i += 4) {
      sum.add(pixel.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace));
    }
    average.copy(sum.multiplyScalar(4 / data.length));
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

type Uniforms = ReturnType<typeof createUniforms>;
let shared: Uniforms | null = null;

const createUniforms = () => {
  // Black until the average is known, which the shader reads as "not loaded yet".
  const sandAverage = new THREE.Color(0, 0, 0);
  const rockAverage = new THREE.Color(0, 0, 0);
  const grassAverage = new THREE.Color(0, 0, 0);
  return {
    sandMap: { value: load("sand_01_diff_1k.jpg", true, sandAverage) },
    sandNormal: { value: load("sand_01_nor_gl_1k.jpg", false) },
    rockMap: { value: load("aerial_rocks_02_diff_1k.jpg", true, rockAverage) },
    grassMap: { value: load("aerial_grass_rock_diff_1k.jpg", true, grassAverage) },
    sandAverage: { value: sandAverage },
    rockAverage: { value: rockAverage },
    grassAverage: { value: grassAverage },
    sandColor: { value: SAND },
    sunDirection: { value: SUN_DIRECTION },
    roadMap: { value: roadTexture() },
  };
};

export const createGroundMaterial = () => {
  const uniforms = (shared ??= createUniforms());
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vRoadPos;\nvarying float vHeight;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvec4 worldSpot = modelMatrix * vec4(transformed, 1.0);\nvRoadPos = worldSpot.xz;\nvHeight = worldSpot.y;"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vRoadPos;
        varying float vHeight;
        uniform sampler2D sandMap, sandNormal, rockMap, grassMap;
        uniform vec3 sandAverage, rockAverage, grassAverage, sandColor, sunDirection;
        ${ROAD_GLSL}\n${GREEN_GLSL}\n${COAST_GLSL}\n${AIRBASE_GLSL}\n${LANDFORM_GLSL}
        // How much lighter or darker than its own average a texture is at a point.
        float shade(sampler2D map, vec3 average, vec2 uv) {
          return dot(texture2D(map, uv).rgb, vec3(0.333)) / max(dot(average, vec3(0.333)), 0.001);
        }`
      )
      .replace(
        "#include <map_fragment>",
        `// Turned copies at other sizes hide where each texture repeats.
        mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
        float loaded = step(0.001, sandAverage.r) * step(0.001, rockAverage.r);
        vec3 near = texture2D(sandMap, vRoadPos / 110.0).rgb / max(sandAverage, vec3(0.001));
        float wide = shade(sandMap, sandAverage, turn * vRoadPos / 470.0);
        float broad = shade(rockMap, rockAverage, turn * vRoadPos / 2900.0);
        vec3 sand = sandColor * near * mix(1.0, wide, 0.45);
        sand *= mix(vec3(0.91, 0.88, 0.86), vec3(1.09, 1.08, 1.05), smoothstep(0.65, 1.35, broad));
        // Stony outcrops where the broad pattern is dark.
        float stony = 1.0 - smoothstep(0.4, 0.75, shade(rockMap, rockAverage, turn * turn * vRoadPos / 1900.0));
        vec3 stone = sandColor * vec3(0.86, 0.82, 0.8) * mix(1.0, shade(rockMap, rockAverage, vRoadPos / 380.0), 0.45);
        vec3 ground = mix(sand, stone, stony * 0.7);
        // Small bumps catch the sun.
        vec3 bumpMap = texture2D(sandNormal, vRoadPos / 110.0).xyz * 2.0 - 1.0;
        float bump = dot(normalize(vec3(bumpMap.x, bumpMap.z, bumpMap.y)), sunDirection) / sunDirection.y;
        ground *= clamp(mix(1.0, bump, 0.35), 0.75, 1.2);
        diffuseColor.rgb = mix(sandColor, ground, loaded);
        // Dunes are piled with paler, cleaner sand towards their crests.
        float dune = smoothstep(9.0, 42.0, vHeight);
        diffuseColor.rgb = mix(diffuseColor.rgb, sandColor * vec3(1.4, 1.34, 1.2) * mix(1.0, wide, 0.25), dune * 0.8);

        float rd = roadDist(vRoadPos);
        float grain = dot(diffuseColor.rgb, vec3(0.333));
        float shore = inland(vRoadPos);
        float beach = ${BEACH_WIDTH.toFixed(1)};
        float roadMask = (1.0 - smoothstep(20.0, 30.0, rd + (grain - 0.35) * 30.0)) * smoothstep(beach, beach + 200.0, shore);
        float rut = 1.0 - smoothstep(1.5, 4.0, abs(rd - 10.0));
        vec3 dirt = diffuseColor.rgb * vec3(0.62, 0.56, 0.52) * (1.0 - rut * 0.25);
        float field = greenField(vRoadPos) + (grain - 0.35) * 1.5;
        float grass = smoothstep(${GREEN_THRESHOLD.toFixed(2)}, ${(GREEN_THRESHOLD + 0.3).toFixed(2)}, field)
          * smoothstep(40.0, 90.0, rd) * smoothstep(beach, beach + 150.0, shore)
          * smoothstep(20.0, 120.0, min(airbaseDist(vRoadPos), length(vRoadPos - vec2(${HELIBASE.x.toFixed(1)}, ${HELIBASE.z.toFixed(1)})) - ${HELIBASE.radius.toFixed(1)}));
        float tufts = mix(1.0, pow(shade(grassMap, grassAverage, vRoadPos / 160.0), 1.3), step(0.001, grassAverage.r));
        vec3 green = 0.33 * tufts * mix(vec3(0.75, 0.8, 0.3), vec3(0.42, 0.66, 0.2), smoothstep(0.6, 1.1, field));
        diffuseColor.rgb = mix(diffuseColor.rgb, green, grass * 0.75);
        // Dry riverbeds: pale gravel between darker banks.
        float wadi = wadiAt(vRoadPos) * smoothstep(50.0, 160.0, rd) * smoothstep(beach, beach + 200.0, shore);
        float bank = smoothstep(0.0, 0.25, wadi) * (1.0 - smoothstep(0.25, 0.75, wadi));
        vec3 gravel = sandColor * vec3(1.12, 1.1, 1.08) * mix(1.0, pow(shade(rockMap, rockAverage, vRoadPos / 130.0), 1.2), 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, gravel, smoothstep(0.4, 0.9, wadi));
        diffuseColor.rgb *= 1.0 - bank * 0.28;
        // Lush ground around the ponds.
        float oasis = 1.0 - smoothstep(10.0, 130.0, oasisDist(vRoadPos) + (grain - 0.35) * 80.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, 0.24 * tufts * vec3(0.5, 0.78, 0.25), oasis);
        // Roads get a gravel shoulder and a ridge of pushed-up earth along each edge.
        float offBeach = smoothstep(beach, beach + 200.0, shore);
        float shoulder = smoothstep(24.0, 28.0, rd) * (1.0 - smoothstep(34.0, 42.0, rd + (grain - 0.35) * 24.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, sandColor * (0.75 + grain * 1.1), shoulder * offBeach * 0.65);
        diffuseColor.rgb = mix(diffuseColor.rgb, dirt, roadMask);
        diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.8, 3.0, abs(rd - 24.0))) * offBeach * 0.3;
        // Pale dry beach sand, darker where the waves wet it.
        float onBeach = 1.0 - smoothstep(beach * 0.6, beach * 1.1, shore + (grain - 0.35) * 200.0);
        vec3 beachSand = (0.2 + grain * 0.6) * vec3(1.85, 1.45, 0.85);
        float wet = 1.0 - smoothstep(15.0, 70.0, shore + (grain - 0.35) * 60.0);
        beachSand *= mix(vec3(1.0), vec3(0.55, 0.52, 0.5), wet);
        // Wind ripples, and the ragged line of weed the last high tide left.
        beachSand *= 0.94 + 0.06 * sin(shore / 5.0 + sin(vRoadPos.y / 37.0) * 2.5 + wide * 4.0);
        float tide = 1.0 - smoothstep(3.0, 11.0, abs(shore - 82.0 - sin(vRoadPos.y / 61.0) * 14.0 - sin(vRoadPos.y / 23.0) * 6.0));
        beachSand *= 1.0 - tide * smoothstep(0.2, 0.45, grain) * 0.4;
        // Coarse scrub holds the sand where the beach ends.
        float scrubEdge = shore + sin(vRoadPos.y / 90.0) * 45.0 + sin(vRoadPos.y / 31.0) * 18.0;
        float scrub = smoothstep(beach * 0.8, beach, scrubEdge) * (1.0 - smoothstep(beach * 1.5, beach * 2.4, scrubEdge));
        diffuseColor.rgb = mix(diffuseColor.rgb, 0.2 * tufts * vec3(0.66, 0.74, 0.34), scrub * smoothstep(0.75, 1.15, tufts) * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, beachSand, onBeach);`
      );
  };
  return material;
};

// The same ground carried out to the horizon beyond the loaded terrain, so there is no
// visible edge. It fades into haze on the way to the mountains.
export const createFarGroundMaterial = (hazeGlsl: string, horizon: THREE.Color) => {
  const material = createGroundMaterial();
  material.fog = false;
  // Pushed back in depth so it never fights with the terrain above it.
  material.polygonOffset = true;
  material.polygonOffsetFactor = 2;
  material.polygonOffsetUnits = 8;
  const paint = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    paint.call(material, shader, renderer);
    shader.uniforms.horizon = { value: horizon };
    shader.fragmentShader = shader.fragmentShader
      .replace("float shade(sampler2D", `${hazeGlsl}\n        float shade(sampler2D`)
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
        float floorDist = length(vViewPosition);
        if (inland(vRoadPos) < mix(150.0, 0.0, smoothstep(4000.0, 6000.0, floorDist))) discard;`
      )
      .replace(
        "#include <fog_fragment>",
        `#include <fog_fragment>
        // Matches the scene fog nearby, then eases off so the plain reaches the ranges.
        float nearFog = 1.0 - exp(-pow(0.00012 * floorDist, 2.0));
        float farFog = mix(0.3, 0.7, smoothstep(5000.0, 18000.0, floorDist));
        float toSky = smoothstep(14000.0, 40000.0, floorDist);
        vec3 floorHaze = mix(vec3(0.839, 0.776, 0.675), hazeColor(0.0), smoothstep(5000.0, 14000.0, floorDist));
        floorHaze = mix(floorHaze, horizon, toSky);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, floorHaze, max(min(nearFog, farFog), toSky));`
      );
  };
  material.customProgramCacheKey = () => "far-ground";
  return material;
};
