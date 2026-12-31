import * as THREE from "three";
import { ROAD_GLSL, roadTexture } from "./roads";

// World-space ground pattern for the aerial thermal view: broad heat patches,
// winding dirt tracks, field boundaries and scattered scrub.
export const createThermalGroundMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { roadMap: { value: roadTexture() } },
    vertexShader: `
      varying vec2 vGround;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vGround = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      varying vec2 vGround;
      ${ROAD_GLSL}
      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = p * 2.03 + 17.1;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 p = vGround;
        float broad = fbm(p / 700.0);
        float mid = fbm(p / 120.0 + 3.0);
        float fine = noise(p / 6.0);
        float v = 0.07 + (broad - 0.5) * 0.12 + (mid - 0.5) * 0.07 + (fine - 0.5) * 0.02;

        // Winding tracks that hold more heat than the sand.
        float road = 1.0 - smoothstep(20.0, 30.0, roadDist(p) + (mid - 0.5) * 10.0);
        v += road * 0.06;

        // Patchwork of dry fields in some regions.
        float region = smoothstep(0.52, 0.56, fbm(p / 1500.0 + 9.0));
        vec2 q = mat2(0.94, 0.34, -0.34, 0.94) * p / vec2(260.0, 180.0);
        vec2 cell = fract(q);
        float edge = min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y));
        float field = ((hash(floor(q)) - 0.5) * 0.025 - (1.0 - smoothstep(0.0, 0.03, edge)) * 0.012) * smoothstep(0.0, 0.15, edge);
        v += field * region * (1.0 - road);

        // Cooler scrub bushes.
        float scrub = smoothstep(0.62, 0.72, fbm(p / 30.0 + 21.0)) * smoothstep(0.45, 0.6, mid);
        v -= scrub * 0.035 * (1.0 - road);

        gl_FragColor = vec4(vec3(max(v, 0.01)), 1.0);
      }
    `,
  });
