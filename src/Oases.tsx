// Ponds of the oases. Their palms and greenery are planted with the other vegetation.
import { OASES } from "./landforms";
import { GROUND_HEIGHT } from "./desertWorld";

const Oases = () => (
  <group name="oases">
    {OASES.map((o) => (
      <mesh key={`${o.x}:${o.z}`} position={[o.x, GROUND_HEIGHT + 0.5, o.z]} rotation-x={-Math.PI / 2} scale={[1, 0.75, 1]}>
        <circleGeometry args={[o.radius * 0.5, 40]} />
        <meshLambertMaterial color="#2f7480" emissive="#0d2a33" />
      </mesh>
    ))}
  </group>
);

export default Oases;
