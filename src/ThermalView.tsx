import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const fragmentShader = `
  uniform sampler2D tScene;
  uniform vec2 texel;
  uniform float time;
  varying vec2 vUv;

  float luma(vec2 uv) {
    return dot(texture2D(tScene, uv).rgb, vec3(0.3, 0.59, 0.11));
  }
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 uv = vUv;
    float c = luma(uv);
    // Soft halo around hot spots, like a thermal sensor bloom.
    float halo = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      vec2 o = vec2(cos(a), sin(a)) * texel;
      halo += max(luma(uv + o * 4.0) - 0.6, 0.0) + max(luma(uv + o * 9.0) - 0.6, 0.0);
    }
    halo /= 8.0;

    float v = pow(clamp(c, 0.0, 1.0), 1.0 / 2.2);
    v = smoothstep(0.08, 0.92, v);
    v = 0.06 + v * 0.9 + halo * 0.8;

    // Sensor grain, faint scanlines and flicker.
    float frame = floor(time * 24.0);
    v += (hash(floor(gl_FragCoord.xy / 1.5) + frame) - 0.5) * 0.07;
    v *= 0.96 + 0.04 * sin(gl_FragCoord.y * 1.6);
    v *= 0.985 + 0.015 * hash(vec2(frame, 1.0));

    vec2 d = uv - 0.5;
    v *= 1.0 - smoothstep(0.35, 0.85, length(d)) * 0.55;
    gl_FragColor = vec4(vec3(v), 1.0);
  }
`;

// Renders the scene through a grayscale thermal-camera filter.
const ThermalView = () => {
  const { gl, size } = useThree();

  const pass = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
    const material = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: target.texture },
        texel: { value: new THREE.Vector2() },
        time: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    return { target, material, quad, scene, camera: new THREE.Camera() };
  }, []);

  useEffect(() => {
    const ratio = gl.getPixelRatio();
    const w = Math.max(1, Math.floor(size.width * ratio));
    const h = Math.max(1, Math.floor(size.height * ratio));
    pass.target.setSize(w, h);
    pass.material.uniforms.texel.value.set(1 / w, 1 / h);
  }, [gl, size, pass]);

  useEffect(
    () => () => {
      pass.target.dispose();
      pass.material.dispose();
      pass.quad.geometry.dispose();
    },
    [pass]
  );

  useFrame(({ scene, camera, clock }) => {
    pass.material.uniforms.time.value = clock.elapsedTime % 100;
    gl.setRenderTarget(pass.target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    gl.render(pass.scene, pass.camera);
  }, 1);

  return null;
};

export default ThermalView;
