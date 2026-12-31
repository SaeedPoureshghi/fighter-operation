import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { COAST_GLSL, COAST_MAX_X, SEA_LEVEL } from "./coast";

const SIZE = 120000;

const vertexShader = `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = `
  uniform float time;
  uniform vec3 sunDir;
  varying vec3 vWorld;
  ${COAST_GLSL}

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

  float pixelSize;
  // Adds the slope of one gentle travelling wave.
  vec2 wave(vec2 p, vec2 dir, float len, float amp, float speed) {
    float k = 6.2831 / len;
    float ph = dot(p, dir) * k + time * speed;
    // Fade waves shorter than a few pixels to avoid shimmering.
    float keep = 1.0 - smoothstep(len * 0.08, len * 0.3, pixelSize);
    return dir * (cos(ph) * amp * k * keep);
  }

  void main() {
    vec2 p = vWorld.xz;
    float depth = -inland(p);
    // World units covered by one pixel, used to filter out detail too fine to draw.
    float footprint = max(length(fwidth(p)), 1e-3);
    pixelSize = footprint;
    if (depth < -40.0 - footprint) discard;

    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 V = toCam / dist;
    float far = smoothstep(3500.0, 5500.0, dist);

    // Warp the coordinates so the waves don't look regular.
    vec2 warp = vec2(noise(p / 400.0 + time * 0.02), noise(p / 370.0 - time * 0.02 + 7.0)) - 0.5;
    vec2 q = p + warp * 160.0;

    float near = 1.0 - smoothstep(300.0, 1600.0, dist);
    float mid = 1.0 - smoothstep(600.0, 3500.0, dist);
    vec2 s = wave(q, normalize(vec2(1.0, 0.25)), 260.0, 1.6, -0.9) * (0.4 + 0.6 * mid);
    s += wave(q, normalize(vec2(0.7, -0.7)), 170.0, 1.0, -1.1) * (0.4 + 0.6 * mid);
    s += wave(q, normalize(vec2(0.3, 1.0)), 110.0, 0.7, 1.3) * mid;
    s += wave(q, normalize(vec2(-0.8, 0.5)), 61.0, 0.45, 1.7) * mid;
    // Irregular ripples break up the regular wave pattern.
    vec2 rp = p / 45.0;
    float e = 0.15;
    float n0 = noise(rp + time * 0.3);
    s += vec2(noise(rp + vec2(e, 0.0) + time * 0.3) - n0, noise(rp + vec2(0.0, e) + time * 0.3) - n0) * 0.4 * (0.3 * mid + 0.7 * near);
    s += wave(q, normalize(vec2(0.9, 0.6)), 33.0, 0.28, -2.1) * near;
    s += wave(q, normalize(vec2(-0.2, 1.0)), 19.0, 0.16, 2.6) * near;
    s += wave(q, normalize(vec2(0.6, -0.8)), 11.0, 0.09, 3.1) * near;
    // Broad calm and ruffled patches.
    float gust = noise(p / 900.0 + vec2(time * 0.01, 0.0));
    s *= 0.55 + gust * 0.9;
    vec3 N = normalize(vec3(-s.x, 1.0, -s.y));

    // Turquoise shallows deepening to blue.
    float d = max(depth, 0.0) + (noise(p / 150.0) - 0.5) * 80.0;
    vec3 shallow = vec3(0.33, 0.66, 0.62);
    vec3 lagoon = vec3(0.08, 0.40, 0.47);
    vec3 deep = vec3(0.025, 0.17, 0.29);
    vec3 water = mix(shallow, lagoon, smoothstep(20.0, 260.0, d));
    water = mix(water, deep, smoothstep(200.0, 1100.0, d));
    water *= 0.92 + gust * 0.16;

    // Sand and caustic light showing through the shallows.
    float clear = 1.0 - smoothstep(0.0, 220.0, d);
    if (clear > 0.0) {
      vec2 c = p / 22.0 + s * 6.0;
      float caustic = abs(noise(c + time * 0.4) - noise(c * 1.3 - time * 0.35));
      caustic = pow(1.0 - caustic, 8.0);
      water = mix(water, vec3(0.78, 0.72, 0.55), clear * 0.45);
      water += caustic * 0.12 * clear * near;
    }

    // Sky reflection, stronger at grazing angles.
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    vec3 R = reflect(-V, N);
    vec3 sky = mix(vec3(0.82, 0.73, 0.60), vec3(0.28, 0.48, 0.72), clamp(R.y * 1.6, 0.0, 1.0));
    vec3 color = mix(water, sky, clamp(fresnel, 0.0, 0.85) * 0.75);

    // Sun glitter.
    float spec = max(dot(R, sunDir), 0.0);
    color += vec3(1.0, 0.95, 0.85) * (pow(spec, 600.0) * 1.5 * (0.3 + 0.7 * mid) + pow(spec, 40.0) * 0.12);
    float glint = noise(p / 4.0 + time * 1.5) * noise(p / 6.0 - time * 1.2);
    color += smoothstep(0.62, 0.8, glint) * pow(spec, 20.0) * 0.8 * near;

    // Slow surf lines rolling toward the beach.
    float foamNoise = noise(p / 18.0 + time * 0.2) * 0.6 + noise(p / 6.0 - time * 0.3) * 0.4;
    foamNoise = mix(foamNoise, 0.5, smoothstep(4.0, 14.0, footprint));
    float lap = sin(time * 0.8 + p.y / 300.0) * 10.0;
    float edge = depth + lap + (foamNoise - 0.5) * 14.0;
    float surf = 0.0;
    for (int i = 0; i < 3; i++) {
      float phase = fract(time * 0.07 + float(i) / 3.0 + noise(vec2(p.y / 500.0, float(i))) * 0.3);
      float at = (1.0 - phase) * 200.0;
      float width = 10.0 + phase * 10.0;
      float blur = min(footprint * 0.5, 30.0);
      float line = (1.0 - smoothstep(0.0, width + blur, abs(edge - at))) * sqrt(width / (width + blur));
      surf = max(surf, line * smoothstep(0.0, 0.3, phase) * (1.0 - smoothstep(0.85, 1.0, phase)));
    }
    surf *= smoothstep(0.3, 0.6, foamNoise);
    float shoreBlur = min(footprint * 0.5, 40.0);
    float shoreFoam = (1.0 - smoothstep(0.0, 28.0 + shoreBlur, edge)) * smoothstep(0.25, 0.55, foamNoise + 0.15);
    shoreFoam *= sqrt(28.0 / (28.0 + shoreBlur));
    float foam = clamp(max(surf * 0.8, shoreFoam), 0.0, 1.0);
    color = mix(color, vec3(0.97, 0.98, 0.98), foam * 0.85);

    // Melt into the horizon haze.
    color = mix(color, vec3(0.66, 0.66, 0.64), smoothstep(4000.0, 14000.0, dist) * 0.65);
    color = mix(color, vec3(0.80, 0.69, 0.53), smoothstep(12000.0, 38000.0, dist));

    float alpha = smoothstep(-12.0, 18.0, edge);
    alpha = max(alpha * mix(0.75, 1.0, smoothstep(0.0, 150.0, depth)), foam * alpha);
    // In the distance the water is opaque and meets the ground with a soft, stable edge.
    float soft = min(footprint, 20.0);
    float farAlpha = smoothstep(-soft, soft, depth + 20.0);
    alpha = mix(alpha, farAlpha, far);
    gl_FragColor = vec4(color, alpha);
  }
`;

const Sea = () => {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          time: { value: 0 },
          // Lower than the scene light so the glitter shows ahead of the pilot.
          sunDir: { value: new THREE.Vector3(-0.55, 0.4, 0.73).normalize() },
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);

  useFrame(({ camera, clock }) => {
    material.uniforms.time.value = clock.elapsedTime;
    const mesh = ref.current;
    if (!mesh) return;
    // Keep the sheet of water under the viewer but never far inland.
    mesh.position.x = Math.min(camera.position.x, COAST_MAX_X + 100 - SIZE / 2);
    mesh.position.z = camera.position.z;
  });

  return (
    <mesh ref={ref} name="sea" rotation-x={-Math.PI / 2} position-y={SEA_LEVEL} material={material} renderOrder={-0.5}>
      <planeGeometry args={[SIZE, SIZE, 24, 24]} />
    </mesh>
  );
};

export default Sea;
