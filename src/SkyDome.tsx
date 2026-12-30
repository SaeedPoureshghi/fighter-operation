import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const vertexShader = `
  varying vec3 vWorldPosition;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = `
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 sunColor;
  uniform vec3 sunDirection;
  varying vec3 vWorldPosition;

  void main() {
    vec3 direction = normalize(vWorldPosition - cameraPosition);
    float height = clamp(direction.y, 0.0, 1.0);
    vec3 color = mix(horizonColor, topColor, pow(height, 0.72));
    float sun = pow(max(dot(direction, normalize(sunDirection)), 0.0), 180.0);
    float glow = pow(max(dot(direction, normalize(sunDirection)), 0.0), 8.0);
    color += sunColor * sun * 1.4;
    color += sunColor * glow * 0.18;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const SkyDome = () => {
  const meshRef = useRef<THREE.Mesh>(null);
  const { camera } = useThree();

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          topColor: { value: new THREE.Color("#3d7ec4") },
          horizonColor: { value: new THREE.Color("#d7e7f4") },
          sunColor: { value: new THREE.Color("#fff3c4") },
          sunDirection: { value: new THREE.Vector3(0.45, 0.72, 0.28) },
        },
        vertexShader,
        fragmentShader,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    []
  );

  useFrame(() => {
    if (!meshRef.current) return;
    meshRef.current.position.copy(camera.position);
  });

  return (
    <mesh ref={meshRef} frustumCulled={false} renderOrder={-1}>
      <sphereGeometry args={[11000, 32, 20]} />
      <primitive object={material} attach="material" />
    </mesh>
  );
};

export default SkyDome;
