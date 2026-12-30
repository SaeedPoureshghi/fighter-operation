import * as THREE from "three";
import { desertHeightAt } from "./desertWorld";

interface ParticleSpec {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  life: number;
  size: number;
  endSize: number;
  color: THREE.Color;
  endColor: THREE.Color;
  opacity: number;
  delay?: number;
  drag?: number;
  gravity?: number;
  instant?: boolean;
}

interface Particle extends Required<ParticleSpec> {
  age: number;
}

const vertexShader = `
  attribute float size;
  attribute float alpha;
  attribute vec3 tint;
  uniform float viewportScale;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vAlpha = alpha;
    vTint = tint;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float depth = max(-mvPosition.z, 0.1);
    gl_PointSize = min(size * viewportScale / depth, 1024.0);
    // Pull the depth toward the camera so large sprites aren't sliced by the ground.
    float pull = min(size * 1.5, depth * 0.5);
    mvPosition.xyz *= (depth - pull) / depth;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const fragmentShader = `
  uniform sampler2D map;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    float a = texture2D(map, gl_PointCoord).a * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vTint, a);
  }
`;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

const randomDirection = (minY = -1) => {
  const angle = Math.random() * Math.PI * 2;
  const y = rand(minY, 1);
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  return new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
};

// Raw display colors, since the particle shader writes them out directly.
const rgb = (hex: number) =>
  new THREE.Color(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);

const canvasTexture = (draw: (ctx: CanvasRenderingContext2D, size: number) => void) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) draw(ctx, 128);
  return new THREE.CanvasTexture(canvas);
};

const softDot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) => {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, `rgba(255,255,255,${a})`);
  gradient.addColorStop(0.5, `rgba(255,255,255,${a * 0.5})`);
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
};

const createPuffTexture = () =>
  canvasTexture((ctx, s) => {
    softDot(ctx, s / 2, s / 2, s * 0.42, 0.9);
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2;
      const d = s * rand(0.12, 0.2);
      softDot(ctx, s / 2 + Math.cos(angle) * d, s / 2 + Math.sin(angle) * d, s * rand(0.18, 0.28), 0.6);
    }
  });

const createGlowTexture = () =>
  canvasTexture((ctx, s) => {
    const gradient = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.35, "rgba(255,255,255,0.75)");
    gradient.addColorStop(0.7, "rgba(255,255,255,0.2)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, s, s);
  });

const createRingTexture = () =>
  canvasTexture((ctx, s) => {
    const gradient = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gradient.addColorStop(0, "rgba(255,255,255,0.05)");
    gradient.addColorStop(0.7, "rgba(255,255,255,0.2)");
    gradient.addColorStop(0.9, "rgba(255,255,255,1)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, s, s);
  });

const createScorchTexture = () =>
  canvasTexture((ctx, s) => {
    softDot(ctx, s / 2, s / 2, s * 0.48, 1);
    softDot(ctx, s / 2, s / 2, s * 0.3, 1);
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2;
      const d = s * rand(0.15, 0.3);
      softDot(ctx, s / 2 + Math.cos(angle) * d, s / 2 + Math.sin(angle) * d, s * rand(0.08, 0.16), 0.7);
    }
  });

const createFlashTexture = () =>
  canvasTexture((ctx, s) => {
    const c = s / 2;
    softDot(ctx, c, c, s * 0.3, 1);
    softDot(ctx, c, c, s * 0.16, 1);
    const spikes = 7;
    for (let i = 0; i < spikes; i++) {
      const angle = (i / spikes) * Math.PI * 2 + rand(-0.2, 0.2);
      const length = s * rand(0.3, 0.48);
      const gradient = ctx.createRadialGradient(c, c, 0, c, c, length);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(angle - 0.35) * s * 0.1, c + Math.sin(angle - 0.35) * s * 0.1);
      ctx.lineTo(c + Math.cos(angle) * length, c + Math.sin(angle) * length);
      ctx.lineTo(c + Math.cos(angle + 0.35) * s * 0.1, c + Math.sin(angle + 0.35) * s * 0.1);
      ctx.fill();
    }
  });

const streakVertexShader = `
  attribute vec3 other;
  attribute vec2 corner;
  attribute vec4 tint;
  attribute float width;
  uniform float pixelScale;
  varying vec2 vCorner;
  varying vec4 vTint;
  void main() {
    vCorner = corner;
    vTint = tint;
    vec4 head = modelViewMatrix * vec4(position, 1.0);
    vec4 tail = modelViewMatrix * vec4(other, 1.0);
    vec4 point = mix(tail, head, corner.x);
    vec3 along = head.xyz - tail.xyz;
    vec3 side = cross(along, point.xyz);
    float sideLength = length(side);
    side = sideLength > 0.0001 ? side / sideLength : vec3(1.0, 0.0, 0.0);
    // Keep distant streaks at least a couple of pixels wide.
    float halfWidth = max(width, -point.z * pixelScale);
    point.xyz += side * corner.y * halfWidth * mix(0.5, 1.0, corner.x);
    gl_Position = projectionMatrix * point;
  }
`;

const streakFragmentShader = `
  varying vec2 vCorner;
  varying vec4 vTint;
  void main() {
    float across = 1.0 - abs(vCorner.y);
    float along = pow(vCorner.x, 1.3);
    float core = smoothstep(0.4, 0.9, across);
    vec3 color = mix(vTint.rgb, vec3(1.0, 0.95, 0.8), core * along);
    gl_FragColor = vec4(color, min(1.0, vTint.a * across * 1.8 * along));
  }
`;

// Camera-facing streaks with a bright head and a fading tail.
class StreakLayer {
  readonly mesh: THREE.Mesh;
  private geometry = new THREE.BufferGeometry();
  private material: THREE.ShaderMaterial;
  private heads: Float32Array;
  private tails: Float32Array;
  private tints: Float32Array;
  private widths: Float32Array;
  private count = 0;

  constructor(private capacity: number) {
    this.heads = new Float32Array(capacity * 12);
    this.tails = new Float32Array(capacity * 12);
    this.tints = new Float32Array(capacity * 16);
    this.widths = new Float32Array(capacity * 4);
    const corners = new Float32Array(capacity * 8);
    const indices: number[] = [];
    for (let i = 0; i < capacity; i++) {
      corners.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8);
      const v = i * 4;
      indices.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
    }
    const attribute = (array: Float32Array, itemSize: number) =>
      new THREE.BufferAttribute(array, itemSize).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", attribute(this.heads, 3));
    this.geometry.setAttribute("other", attribute(this.tails, 3));
    this.geometry.setAttribute("tint", attribute(this.tints, 4));
    this.geometry.setAttribute("width", attribute(this.widths, 1));
    this.geometry.setAttribute("corner", new THREE.BufferAttribute(corners, 2));
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      uniforms: { pixelScale: { value: 0.003 } },
      vertexShader: streakVertexShader,
      fragmentShader: streakFragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Normal blending keeps tracers readable against bright sand.
      blending: THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  add(head: THREE.Vector3, tail: THREE.Vector3, width: number, color: THREE.Color, alpha: number) {
    if (this.count >= this.capacity) return;
    for (let k = 0; k < 4; k++) {
      const v = this.count * 4 + k;
      head.toArray(this.heads, v * 3);
      tail.toArray(this.tails, v * 3);
      this.tints.set([color.r, color.g, color.b, alpha], v * 4);
      this.widths[v] = width;
    }
    this.count++;
  }

  // Streaks are submitted every frame and cleared after upload.
  flush(viewportScale: number) {
    this.material.uniforms.pixelScale.value = 2.6 / viewportScale;
    this.geometry.setDrawRange(0, this.count * 6);
    if (this.count > 0) {
      ["position", "other", "tint", "width"].forEach((name) => {
        this.geometry.attributes[name].needsUpdate = true;
      });
    }
    this.count = 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

// Crisp round dots with a constant on-screen size.
class DotLayer {
  readonly points: THREE.Points;
  private geometry = new THREE.BufferGeometry();
  private material: THREE.ShaderMaterial;
  private positions: Float32Array;
  private alphas: Float32Array;
  private count = 0;

  constructor(private capacity: number) {
    this.positions = new Float32Array(capacity * 3);
    this.alphas = new Float32Array(capacity);
    this.geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage)
    );
    this.geometry.setAttribute(
      "alpha",
      new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage)
    );
    this.geometry.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { dotSize: { value: 8 } },
      vertexShader: `
        attribute float alpha;
        uniform float dotSize;
        varying float vAlpha;
        void main() {
          vAlpha = alpha;
          gl_PointSize = dotSize;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.7, 1.0, d)) * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(1.0, 1.0, 1.0, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  add(position: THREE.Vector3, alpha: number) {
    if (this.count >= this.capacity) return;
    position.toArray(this.positions, this.count * 3);
    this.alphas[this.count] = alpha;
    this.count++;
  }

  flush(viewportHeight: number) {
    this.material.uniforms.dotSize.value = Math.max(5, viewportHeight * 0.009);
    this.geometry.setDrawRange(0, this.count);
    if (this.count > 0) {
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.alpha.needsUpdate = true;
    }
    this.count = 0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

interface Spark {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  width: number;
}

// Temporary scaling applied to particles spawned inside `scaled`.
let fxScale = 1;
const fxOrigin = new THREE.Vector3();
const scaled = (origin: THREE.Vector3, scale: number, spawn: () => void) => {
  fxScale = scale;
  fxOrigin.copy(origin);
  try {
    spawn();
  } finally {
    fxScale = 1;
  }
};

class ParticleLayer {
  readonly points: THREE.Points;
  private particles: Particle[] = [];
  private geometry = new THREE.BufferGeometry();
  private material: THREE.ShaderMaterial;
  private positions: Float32Array;
  private tints: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private tint = new THREE.Color();

  constructor(
    private capacity: number,
    map: THREE.Texture,
    blending: THREE.Blending,
    renderOrder: number
  ) {
    this.positions = new Float32Array(capacity * 3);
    this.tints = new Float32Array(capacity * 3);
    this.sizes = new Float32Array(capacity);
    this.alphas = new Float32Array(capacity);
    const attribute = (array: Float32Array, itemSize: number) =>
      new THREE.BufferAttribute(array, itemSize).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", attribute(this.positions, 3));
    this.geometry.setAttribute("tint", attribute(this.tints, 3));
    this.geometry.setAttribute("size", attribute(this.sizes, 1));
    this.geometry.setAttribute("alpha", attribute(this.alphas, 1));
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, viewportScale: { value: 500 } },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
  }

  add(spec: ParticleSpec) {
    if (this.particles.length >= this.capacity) return;
    if (fxScale !== 1) {
      spec.position.sub(fxOrigin).multiplyScalar(fxScale).add(fxOrigin);
      spec.velocity.multiplyScalar(fxScale);
      spec.size *= fxScale;
      spec.endSize *= fxScale;
      if (spec.gravity) spec.gravity *= fxScale;
    }
    this.particles.push({ delay: 0, drag: 0, gravity: 0, instant: false, ...spec, age: 0 });
  }

  update(dt: number, viewportScale: number) {
    this.material.uniforms.viewportScale.value = viewportScale;
    let count = 0;
    const particles = this.particles;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (p.delay > 0) {
        p.delay -= dt;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        particles[i] = particles[particles.length - 1];
        particles.pop();
        continue;
      }
      if (p.drag > 0) p.velocity.multiplyScalar(Math.exp(-p.drag * dt));
      p.velocity.y -= p.gravity * dt;
      p.position.addScaledVector(p.velocity, dt);

      const t = p.age / p.life;
      const grow = 1 - (1 - t) * (1 - t);
      this.tint.copy(p.color).lerp(p.endColor, t);
      p.position.toArray(this.positions, count * 3);
      this.tint.toArray(this.tints, count * 3);
      this.sizes[count] = p.size + (p.endSize - p.size) * grow;
      this.alphas[count] = p.instant
        ? p.opacity * (1 - t)
        : p.opacity * Math.min(1, t * 12) * (1 - t * t);
      count++;
    }
    this.geometry.setDrawRange(0, count);
    if (count > 0) {
      Object.values(this.geometry.attributes).forEach((attribute) => {
        attribute.needsUpdate = true;
      });
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

interface Decal {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
  radius: number;
  kind: "ring" | "scorch";
}

const WHITE_HOT = rgb(0xfff4d6);
const YELLOW = rgb(0xffc04a);
const ORANGE = rgb(0xff6a1a);
const RED = rgb(0xd8340c);
const EMBER = rgb(0x8a1c08);
const SMOKE_DARK = rgb(0x2a2420);
const SMOKE_LIGHT = rgb(0x6e655c);
const DUST = rgb(0xc8a878);
const DUST_END = rgb(0xa88c64);
const TRAIL = rgb(0xe8e2d8);
const TRAIL_END = rgb(0x9a948c);
const TRACER = rgb(0xff7a1a);
const DIRT = rgb(0x4e3a26);
const DIRT_LIGHT = rgb(0x8a6a48);
const SAND_DUST = rgb(0xc4a67c);
const GUN_SMOKE = rgb(0xbdb8b0);
const SPRAY = rgb(0xffffff);
const SPRAY_END = rgb(0xcfe6ee);

export class CombatEffects {
  readonly group = new THREE.Group();
  private puff = createPuffTexture();
  private glow = createGlowTexture();
  private ringMap = createRingTexture();
  private scorchMap = createScorchTexture();
  private plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private smoke = new ParticleLayer(900, this.puff, THREE.NormalBlending, 1);
  // Solid flames keep their color against the bright sand; glow adds the heat.
  private flame = new ParticleLayer(600, this.puff, THREE.NormalBlending, 2);
  private fire = new ParticleLayer(900, this.glow, THREE.AdditiveBlending, 3);
  private decals: Decal[] = [];
  private streaks = new StreakLayer(400);
  private dots = new DotLayer(200);
  private sparks: Spark[] = [];
  private flashMap = createFlashTexture();
  private muzzle = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: this.flashMap,
      color: 0xffb050,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    })
  );
  private muzzleAge = 1;
  private muzzleLife = 0.05;
  private muzzleSize = 1;
  private muzzleDirection = new THREE.Vector3(0, 0, 1);
  private muzzlePosition = new THREE.Vector3();
  private tail = new THREE.Vector3();
  private head = new THREE.Vector3();

  constructor() {
    this.group.name = "combat-effects";
    this.muzzle.visible = false;
    this.muzzle.renderOrder = 5;
    this.group.add(this.smoke.points, this.flame.points, this.fire.points, this.streaks.mesh, this.muzzle, this.dots.points);
  }

  // Rapid flicker at the cannon port, with gun gas streaming back over the airframe.
  // Runs `spawn` with every particle it creates scaled around `origin`.
  scaled(origin: THREE.Vector3, scale: number, spawn: (fx: CombatEffects) => void) {
    scaled(origin, scale, () => spawn(this));
  }

  muzzleFlash(position: THREE.Vector3, direction: THREE.Vector3, carrier: THREE.Vector3) {
    this.muzzleAge = 0;
    this.muzzleLife = 0.05;
    this.muzzleSize = rand(2.4, 4.5);
    this.muzzle.material.rotation = rand(0, Math.PI * 2);
    this.muzzleDirection.copy(direction);
    this.muzzlePosition.copy(position);

    if (Math.random() < 0.4) {
      this.smoke.add({
        position: position.clone(),
        velocity: carrier.clone().multiplyScalar(0.8).addScaledVector(randomDirection(), 1.5),
        life: rand(0.2, 0.35),
        size: 0.8,
        endSize: 3,
        color: GUN_SMOKE,
        endColor: TRAIL_END,
        opacity: 0.16,
      });
    }
  }

  setMuzzlePosition(x: number, y: number, z: number) {
    this.muzzlePosition.set(x, y, z);
  }

  // Dense stream of cannon rounds; every few rounds is a bright tracer.
  tracer(head: THREE.Vector3, direction: THREE.Vector3, traveled: number, bright: boolean) {
    const length = Math.min(traveled, bright ? 110 : 70);
    if (length <= 0.5) return;
    this.tail.copy(head).addScaledVector(direction, -length);
    this.streaks.add(head, this.tail, bright ? 0.6 : 0.33, TRACER, bright ? 1 : 0.7);
  }

  // 20mm high-explosive round bursting: a sharp flash, fragments and a kick of dust.
  shellBurst(position: THREE.Vector3, direction: THREE.Vector3, viewDistance: number, onGround: boolean) {
    const scale = THREE.MathUtils.clamp(viewDistance / 220, 1, 3);
    this.fire.add({
      position: position.clone(),
      velocity: new THREE.Vector3(),
      life: 0.08,
      size: 10 * scale,
      endSize: 6 * scale,
      color: WHITE_HOT,
      endColor: ORANGE,
      opacity: 1,
      instant: true,
    });
    this.flame.add({
      position: position.clone(),
      velocity: new THREE.Vector3(0, 6 * scale, 0),
      life: rand(0.12, 0.2),
      size: 5 * scale,
      endSize: 8 * scale,
      color: YELLOW,
      endColor: RED,
      opacity: 0.9,
      instant: true,
    });
    if (Math.random() < 0.5) this.addSparks(position, direction.clone().multiplyScalar(-0.5).setY(0.8), 3, 110 * scale);
    if (Math.random() < 0.45) {
      this.smoke.add({
        position: position.clone(),
        velocity: new THREE.Vector3(rand(-5, 5), rand(15, 35), rand(-5, 5)).multiplyScalar(scale),
        life: rand(0.7, 1.2),
        size: 4 * scale,
        endSize: rand(12, 18) * scale,
        color: onGround ? DIRT_LIGHT : SMOKE_DARK,
        endColor: onGround ? DUST_END : SMOKE_LIGHT,
        opacity: onGround ? 0.7 : 0.55,
        drag: 2.5,
      });
    }
    if (onGround && Math.random() < 0.3) {
      for (let i = 0; i < 3; i++) {
        this.smoke.add({
          position: position.clone(),
          velocity: randomDirection(0.7).multiplyScalar(rand(30, 70) * scale),
          life: rand(0.4, 0.7),
          size: rand(1.5, 2.5) * scale,
          endSize: 1.2 * scale,
          color: DIRT,
          endColor: DIRT_LIGHT,
          opacity: 1,
          gravity: 120 * scale,
          instant: true,
        });
      }
    }
  }

  // Water thrown up by a hit on the sea. `size` is about 1 for a shell and 6 for a missile.
  splash(position: THREE.Vector3, size: number) {
    const big = size > 3;
    const drops = big ? 50 : 5;
    for (let i = 0; i < drops; i++) {
      this.smoke.add({
        position: position.clone(),
        velocity: randomDirection(big ? 0.97 : 0.9).multiplyScalar(rand(40, 90) * Math.sqrt(size) * (big ? 1.2 : 1)),
        life: rand(0.6, 1.1) * (big ? 1.8 : 1),
        size: rand(3, 5) * size * (big ? 0.7 : 1),
        endSize: rand(7, 11) * size * (big ? 0.8 : 1),
        color: SPRAY,
        endColor: SPRAY_END,
        opacity: 0.8,
        gravity: 130,
        instant: true,
      });
    }
    for (let i = 0; i < (big ? 20 : 1); i++) {
      const a = Math.random() * Math.PI * 2;
      this.smoke.add({
        position: position.clone(),
        velocity: new THREE.Vector3(Math.cos(a), 0.05, Math.sin(a)).multiplyScalar(rand(8, 20) * size * 0.6),
        life: rand(1, 1.6) * (big ? 1.8 : 1),
        size: 6 * size,
        endSize: 16 * size * (big ? 0.7 : 1),
        color: SPRAY,
        endColor: SPRAY_END,
        opacity: 0.5,
        drag: 2,
      });
    }
    if (big) {
      this.fire.add({
        position: position.clone(),
        velocity: new THREE.Vector3(),
        life: 0.25,
        size: 80,
        endSize: 140,
        color: WHITE_HOT,
        endColor: ORANGE,
        opacity: 0.9,
        instant: true,
      });
    }
  }

  // Round, slowly blinking bullet for the aerial view. Submitted every frame.
  bulletDot(position: THREE.Vector3, blinkPhase: number, traveled: number) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.001 * Math.PI * 2 * 1.2 + blinkPhase);
    this.dots.add(position, (0.15 + 0.85 * pulse) * Math.min(1, traveled / 120));
  }

  private addSparks(position: THREE.Vector3, bias: THREE.Vector3, count: number, speed: number) {
    for (let i = 0; i < count && this.sparks.length < 300; i++) {
      this.sparks.push({
        position: position.clone(),
        velocity: randomDirection(-0.2).add(bias).normalize().multiplyScalar(speed * fxScale * rand(0.4, 1.2)),
        age: 0,
        life: rand(0.15, 0.4),
        width: rand(0.15, 0.3) * fxScale,
      });
    }
  }

  // Bullet striking sand: a jet of dirt, a drifting dust cloud and the odd ricochet.
  groundImpact(position: THREE.Vector3, direction: THREE.Vector3, viewDistance: number) {
    const scale = THREE.MathUtils.clamp(viewDistance / 200, 1.2, 3);
    const forward = new THREE.Vector3(direction.x, 0, direction.z).normalize();

    for (let i = 0; i < 6; i++) {
      const velocity = randomDirection(0.75).multiplyScalar(rand(25, 60) * scale);
      velocity.addScaledVector(forward, rand(5, 25));
      this.smoke.add({
        position: position.clone(),
        velocity,
        life: rand(0.4, 0.8),
        size: rand(1.8, 3) * scale,
        endSize: rand(1.2, 2) * scale,
        color: DIRT,
        endColor: DIRT_LIGHT,
        opacity: 1,
        gravity: 110 * scale,
        instant: true,
      });
    }
    for (let i = 0; i < 3; i++) {
      this.smoke.add({
        position: position.clone().add(new THREE.Vector3(0, 2 * scale, 0)),
        velocity: new THREE.Vector3(rand(-6, 6), rand(25, 60), rand(-6, 6))
          .addScaledVector(forward, 10)
          .multiplyScalar(scale),
        life: rand(0.5, 0.9),
        size: 4 * scale,
        endSize: rand(10, 15) * scale,
        color: i === 0 ? DIRT_LIGHT : DIRT,
        endColor: DIRT_LIGHT,
        opacity: 0.9,
        drag: 3.5,
      });
    }
    if (Math.random() < 0.5) {
      this.smoke.add({
        position: position.clone().add(new THREE.Vector3(0, 4 * scale, 0)),
        velocity: new THREE.Vector3(rand(2, 7), rand(3, 7), rand(-2, 2)),
        life: rand(1, 1.6),
        size: 6 * scale,
        endSize: rand(14, 20) * scale,
        color: SAND_DUST,
        endColor: DUST_END,
        opacity: 0.3,
        delay: 0.1,
      });
    }
    if (Math.random() < 0.35) {
      this.addSparks(position, forward.clone().setY(1.2), 2, 120);
      this.fire.add({
        position: position.clone(),
        velocity: new THREE.Vector3(),
        life: 0.08,
        size: 8 * scale,
        endSize: 4 * scale,
        color: YELLOW,
        endColor: ORANGE,
        opacity: 0.9,
        instant: true,
      });
    }
  }

  // Bullet striking an enemy: a quick flash, sparks off their gear and a puff of dust.
  targetImpact(position: THREE.Vector3, direction: THREE.Vector3, viewDistance: number) {
    const scale = THREE.MathUtils.clamp(viewDistance / 250, 1, 2.4);
    this.fire.add({
      position: position.clone(),
      velocity: new THREE.Vector3(),
      life: 0.07,
      size: 9 * scale,
      endSize: 5 * scale,
      color: WHITE_HOT,
      endColor: ORANGE,
      opacity: 1,
      instant: true,
    });
    this.addSparks(position, direction.clone().multiplyScalar(-0.8).setY(0.4), 6, 90 * scale);
    for (let i = 0; i < 3; i++) {
      this.smoke.add({
        position: position.clone(),
        velocity: direction.clone().multiplyScalar(rand(10, 30)).add(randomDirection().multiplyScalar(8)),
        life: rand(0.35, 0.6),
        size: 3 * scale,
        endSize: rand(8, 12) * scale,
        color: DIRT,
        endColor: DIRT_LIGHT,
        opacity: 0.75,
        drag: 4,
      });
    }
  }

  // A low puff of dust as a fallen soldier hits the ground.
  bodyFall(ground: THREE.Vector3, height: number, viewDistance: number, delay = 0.95) {
    const scale = THREE.MathUtils.clamp(viewDistance / 300, 1, 2);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      this.smoke.add({
        position: ground.clone().setY(ground.y + 2),
        velocity: new THREE.Vector3(Math.cos(angle), 0.2, Math.sin(angle)).multiplyScalar(height * rand(0.8, 1.4)),
        life: rand(0.8, 1.3),
        size: height * 0.25 * scale,
        endSize: height * 0.7 * scale,
        color: DUST,
        endColor: DUST_END,
        opacity: 0.45,
        delay,
        drag: 2.5,
      });
    }
  }

  private updateGunEffects(dt: number, viewportScale: number) {
    this.muzzleAge += dt;
    const flash = 1 - this.muzzleAge / this.muzzleLife;
    this.muzzle.visible = flash > 0;
    if (flash > 0) {
      this.muzzle.position.copy(this.muzzlePosition);
      this.muzzle.scale.setScalar(this.muzzleSize);
      this.muzzle.material.opacity = flash;
      this.head.copy(this.muzzlePosition).addScaledVector(this.muzzleDirection, -0.3);
      this.tail.copy(this.muzzlePosition).addScaledVector(this.muzzleDirection, this.muzzleSize * 2);
      this.streaks.add(this.head, this.tail, this.muzzleSize * 0.25, TRACER, flash);
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i];
      spark.age += dt;
      if (spark.age >= spark.life) {
        this.sparks[i] = this.sparks[this.sparks.length - 1];
        this.sparks.pop();
        continue;
      }
      spark.velocity.y -= 120 * dt;
      spark.position.addScaledVector(spark.velocity, dt);
      this.tail.copy(spark.position).addScaledVector(spark.velocity, -0.06);
      this.streaks.add(spark.position, this.tail, spark.width, TRACER, 1 - spark.age / spark.life);
    }

    this.streaks.flush(viewportScale);
  }

  // Flash and cloud of smoke as the missile motor lights under the jet.
  missileIgnition(position: THREE.Vector3, direction: THREE.Vector3, carrier: THREE.Vector3) {
    this.fire.add({
      position: position.clone(),
      velocity: carrier.clone(),
      life: 0.18,
      size: 9,
      endSize: 14,
      color: WHITE_HOT,
      endColor: ORANGE,
      opacity: 0.9,
      instant: true,
    });
    for (let i = 0; i < 10; i++) {
      this.smoke.add({
        position: position.clone(),
        velocity: carrier
          .clone()
          .multiplyScalar(0.7)
          .addScaledVector(direction, -rand(10, 40))
          .addScaledVector(randomDirection(), rand(3, 8)),
        life: rand(0.5, 0.9),
        size: 2.2,
        endSize: rand(7, 10),
        color: WHITE_HOT,
        endColor: TRAIL,
        opacity: 0.35,
        drag: 1.5,
      });
    }
  }

  // Long white smoke trail of an air-launched missile.
  rocketTrail(from: THREE.Vector3, to: THREE.Vector3, viewDistance: number) {
    // Grow the trail with distance so long-range shots stay visible.
    const scale = THREE.MathUtils.clamp(viewDistance / 200, 1.3, 5);
    const steps = Math.min(6, Math.max(1, Math.ceil(from.distanceTo(to) / (2.5 * scale))));
    for (let i = 0; i < steps; i++) {
      this.smoke.add({
        position: from.clone().lerp(to, i / steps),
        velocity: randomDirection().multiplyScalar(rand(0.3, 1.8)),
        life: rand(1.2, 1.8),
        size: 1.3 * scale,
        endSize: rand(5, 7.5) * scale,
        color: WHITE_HOT,
        endColor: TRAIL,
        opacity: 0.4,
        drag: 1,
      });
    }
  }

  // White-hot motor plume, submitted every frame.
  rocketPlume(nozzle: THREE.Vector3, direction: THREE.Vector3, viewDistance: number) {
    const scale = THREE.MathUtils.clamp(viewDistance / 120, 1.6, 6);
    this.tail.copy(nozzle).addScaledVector(direction, -rand(6, 10) * scale);
    this.streaks.add(nozzle, this.tail, 0.35 * scale, ORANGE, 1);
    this.fire.add({
      position: nozzle.clone(),
      velocity: new THREE.Vector3(),
      life: 0.04,
      size: rand(3.5, 4.5) * scale,
      endSize: 3.5 * scale,
      color: YELLOW,
      endColor: YELLOW,
      opacity: 0.9,
      instant: true,
    });
    this.fire.add({
      position: nozzle.clone(),
      velocity: new THREE.Vector3(),
      life: 0.04,
      size: 1.6 * scale,
      endSize: 1.6 * scale,
      color: WHITE_HOT,
      endColor: WHITE_HOT,
      opacity: 1,
      instant: true,
    });
  }

  // Thin, lingering smoke trail behind an aerial missile, hot just behind the motor.
  missileTrail(from: THREE.Vector3, to: THREE.Vector3, scale: number, steps: number) {
    for (let i = 0; i < steps; i++) {
      const position = from.clone().lerp(to, i / steps);
      this.smoke.add({
        position,
        velocity: randomDirection().multiplyScalar(rand(1, 4) * scale),
        life: rand(1.8, 2.6),
        size: 10 * scale,
        endSize: rand(22, 30) * scale,
        color: TRAIL,
        endColor: TRAIL_END,
        opacity: 0.3,
        drag: 1,
      });
      this.fire.add({
        position: position.clone(),
        velocity: new THREE.Vector3(),
        life: 0.3,
        size: 12 * scale,
        endSize: 6 * scale,
        color: WHITE_HOT,
        endColor: ORANGE,
        opacity: 0.35,
        instant: true,
      });
    }
  }

  // The missile itself as a thermal camera sees it: a small, intense point of heat.
  missileGlow(position: THREE.Vector3, heading: THREE.Vector3, scale: number) {
    this.tail.copy(position).addScaledVector(heading, -rand(35, 50) * scale);
    this.streaks.add(position, this.tail, 3 * scale, WHITE_HOT, 1);
    this.dots.add(position, 1);
    const glow = (size: number, opacity: number) =>
      this.fire.add({
        position: position.clone(),
        velocity: new THREE.Vector3(),
        life: 0.04,
        size: size * scale,
        endSize: size * scale,
        color: WHITE_HOT,
        endColor: WHITE_HOT,
        opacity,
        instant: true,
      });
    glow(rand(16, 19), 1);
    glow(rand(30, 36), 0.35);
  }

  // Burning countermeasure flare, submitted every frame. `heat` fades from 1 to 0.
  flare(position: THREE.Vector3, velocity: THREE.Vector3, heat: number, scale = 1) {
    const flicker = rand(0.85, 1.15) * (0.4 + 0.6 * heat) * scale;
    this.flame.add({
      position: position.clone(),
      velocity: new THREE.Vector3(),
      life: 0.04,
      size: 1.7 * flicker,
      endSize: 1.7 * flicker,
      color: ORANGE,
      endColor: ORANGE,
      opacity: 0.7 * heat,
      instant: true,
    });
    this.fire.add({
      position: position.clone(),
      velocity: new THREE.Vector3(),
      life: 0.04,
      size: 3.2 * flicker,
      endSize: 3.2 * flicker,
      color: YELLOW,
      endColor: YELLOW,
      opacity: 0.8 * heat,
      instant: true,
    });
    this.fire.add({
      position: position.clone(),
      velocity: new THREE.Vector3(),
      life: 0.04,
      size: 1.3 * flicker,
      endSize: 1.3 * flicker,
      color: WHITE_HOT,
      endColor: WHITE_HOT,
      opacity: heat,
      instant: true,
    });
    if (Math.random() < 0.25) {
      this.fire.add({
        position: position.clone(),
        velocity: randomDirection().multiplyScalar(rand(3, 8)).addScaledVector(velocity, 0.8),
        life: rand(0.2, 0.45),
        size: 0.5,
        endSize: 0.15,
        color: WHITE_HOT,
        endColor: ORANGE,
        opacity: heat,
        gravity: 15,
      });
    }
  }

  // Smoke drifts along with the flare's carrier so the trail stays joined up in view.
  flareSmoke(position: THREE.Vector3, drift: THREE.Vector3, heat: number, scale = 1) {
    this.smoke.add({
      position: position.clone(),
      velocity: randomDirection().multiplyScalar(rand(0.3, 1)).addScaledVector(drift, 0.93),
      life: rand(0.8, 1.1),
      size: 0.8 * scale,
      endSize: rand(2.4, 3.4) * scale,
      color: WHITE_HOT,
      endColor: TRAIL,
      opacity: 0.4 * heat,
      instant: true,
    });
  }

  // Thick, lingering smoke behind an enemy missile.
  enemyTrail(from: THREE.Vector3, to: THREE.Vector3, viewDistance: number) {
    const scale = THREE.MathUtils.clamp(viewDistance / 200, 0.6, 4);
    const steps = Math.min(5, Math.max(1, Math.ceil(from.distanceTo(to) / (3 * scale))));
    for (let i = 0; i < steps; i++) {
      this.smoke.add({
        position: from.clone().lerp(to, i / steps),
        velocity: randomDirection().multiplyScalar(rand(0.5, 2.5)),
        life: rand(1.6, 2.4),
        size: 2.5 * scale,
        endSize: rand(8, 12) * scale,
        color: TRAIL,
        endColor: TRAIL_END,
        opacity: 0.6,
      });
    }
  }

  enemyGlow(position: THREE.Vector3, heading: THREE.Vector3, viewDistance: number) {
    const scale = THREE.MathUtils.clamp(viewDistance / 150, 1.3, 6);
    this.tail.copy(position).addScaledVector(heading, -rand(10, 16) * scale);
    this.streaks.add(position, this.tail, 0.8 * scale, ORANGE, 1);
    this.fire.add({
      position: position.clone(),
      velocity: new THREE.Vector3(),
      life: 0.06,
      size: rand(6, 8) * scale,
      endSize: 6 * scale,
      color: YELLOW,
      endColor: ORANGE,
      opacity: 1,
      instant: true,
    });
  }

  launchSmoke(position: THREE.Vector3) {
    this.fire.add({
      position: position.clone(),
      velocity: new THREE.Vector3(),
      life: 0.3,
      size: 30,
      endSize: 50,
      color: WHITE_HOT,
      endColor: ORANGE,
      opacity: 1,
      instant: true,
    });
    for (let i = 0; i < 20; i++) {
      this.smoke.add({
        position: position.clone(),
        velocity: randomDirection(-0.3).multiplyScalar(rand(15, 45)),
        life: rand(2, 3.5),
        size: 10,
        endSize: rand(30, 45),
        color: TRAIL,
        endColor: TRAIL_END,
        opacity: 0.7,
        drag: 1.8,
      });
    }
  }

  // Compact mid-air explosion of an enemy missile.
  airburst(center: THREE.Vector3, scale = 1) {
    this.fire.add({
      position: center.clone(),
      velocity: new THREE.Vector3(),
      life: 0.25,
      size: 40 * scale,
      endSize: 70 * scale,
      color: WHITE_HOT,
      endColor: ORANGE,
      opacity: 1,
      instant: true,
    });
    for (let i = 0; i < 26; i++) {
      (i % 3 ? this.flame : this.fire).add({
        position: center.clone(),
        velocity: randomDirection().multiplyScalar(rand(20, 60) * scale),
        life: rand(0.5, 1),
        size: rand(10, 16) * scale,
        endSize: rand(22, 34) * scale,
        color: i % 2 ? ORANGE : YELLOW,
        endColor: EMBER,
        opacity: 0.9,
        drag: 3,
      });
    }
    for (let i = 0; i < 50; i++) {
      this.fire.add({
        position: center.clone(),
        velocity: randomDirection().multiplyScalar(rand(40, 110) * scale),
        life: rand(0.7, 1.6),
        size: rand(2, 4) * scale,
        endSize: 0.8 * scale,
        color: WHITE_HOT,
        endColor: ORANGE,
        opacity: 1,
        drag: 0.8,
        gravity: 60,
      });
    }
    for (let i = 0; i < 18; i++) {
      this.smoke.add({
        position: center.clone().addScaledVector(randomDirection(), rand(2, 10) * scale),
        velocity: randomDirection().multiplyScalar(rand(8, 25) * scale),
        life: rand(2.5, 4),
        size: 14 * scale,
        endSize: rand(35, 50) * scale,
        color: SMOKE_DARK,
        endColor: SMOKE_LIGHT,
        opacity: 0.7,
        delay: rand(0.1, 0.4),
        drag: 1.2,
      });
    }
  }

  vehicleDust(position: THREE.Vector3) {
    this.smoke.add({
      position: position.clone(),
      velocity: new THREE.Vector3(rand(-4, 4), rand(4, 9), rand(-4, 4)),
      life: rand(1.2, 1.8),
      size: 12,
      endSize: rand(30, 40),
      color: DUST,
      endColor: DUST_END,
      opacity: 0.25,
    });
  }

  // Dust blown outward by a helicopter's downwash.
  rotorWash(center: THREE.Vector3, radius: number) {
    const a = Math.random() * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    this.smoke.add({
      position: center.clone().add(new THREE.Vector3(dx * radius * 0.6, 2, dz * radius * 0.6)),
      velocity: new THREE.Vector3(dx * radius * 1.4, rand(2, 6), dz * radius * 1.4),
      life: rand(1.2, 2),
      size: radius * 0.4,
      endSize: radius * 1.3,
      color: DUST,
      endColor: DUST_END,
      opacity: 0.16,
    });
  }

  // Flames and smoke streaming from a burning jet. Flames ride along with the
  // airframe so they stay attached at speed.
  jetFire(position: THREE.Vector3, carrier: THREE.Vector3, back: THREE.Vector3, heavy: boolean) {
    const k = heavy ? 1.4 : 1;
    const jitter = (a: number) => new THREE.Vector3(rand(-a, a), rand(-a, a), rand(-a, a));
    for (let i = 0; i < 3; i++) {
      this.flame.add({
        position: position.clone().add(jitter(0.7)).addScaledVector(back, rand(0, 3)),
        velocity: carrier.clone().addScaledVector(back, rand(45, 75) * k).add(jitter(7)),
        life: rand(0.2, 0.35),
        size: rand(2.6, 4) * k,
        endSize: 1.2,
        color: i ? ORANGE : YELLOW,
        endColor: RED,
        opacity: 1,
        instant: true,
      });
    }
    this.fire.add({
      position: position.clone().add(jitter(0.5)),
      velocity: carrier.clone().addScaledVector(back, rand(30, 50)),
      life: rand(0.12, 0.2),
      size: rand(4, 6) * k,
      endSize: 2,
      color: ORANGE,
      endColor: EMBER,
      opacity: 0.45,
      instant: true,
    });
    if (Math.random() < 0.25) {
      this.fire.add({
        position: position.clone(),
        velocity: carrier.clone().multiplyScalar(0.8).add(jitter(25)),
        life: rand(0.3, 0.6),
        size: 1.2,
        endSize: 0.4,
        color: YELLOW,
        endColor: EMBER,
        opacity: 1,
        instant: true,
      });
    }
    this.smoke.add({
      position: position.clone().addScaledVector(back, 14 * k),
      velocity: carrier.clone().multiplyScalar(0.5).add(jitter(5)),
      drag: 2,
      life: heavy ? 1.6 : 1.1,
      size: 4,
      endSize: heavy ? 24 : 15,
      color: SMOKE_DARK,
      endColor: SMOKE_LIGHT,
      opacity: heavy ? 0.5 : 0.32,
    });
  }

  // Fire and a drifting smoke column over a destroyed vehicle.
  wreckSmoke(position: THREE.Vector3, age: number) {
    const strength = Math.max(0.3, 1 - age / 30);
    if (age < 20) {
      (Math.random() < 0.5 ? this.flame : this.fire).add({
        position: position.clone().add(new THREE.Vector3(rand(-8, 8), 0, rand(-8, 8))),
        velocity: new THREE.Vector3(rand(-3, 3), rand(20, 35), rand(-3, 3)),
        life: rand(0.5, 0.9),
        size: rand(18, 26) * strength,
        endSize: 5,
        color: YELLOW,
        endColor: EMBER,
        opacity: 0.9,
      });
    }
    if (Math.random() < 0.4) {
      this.smoke.add({
        position: position.clone().add(new THREE.Vector3(0, 15, 0)),
        velocity: new THREE.Vector3(rand(14, 22), rand(30, 40), rand(4, 10)),
        life: rand(3, 4.5),
        size: 18,
        endSize: rand(60, 85),
        color: SMOKE_DARK,
        endColor: SMOKE_LIGHT,
        opacity: 0.6 * strength,
        delay: 0.2,
      });
    }
  }

  // Lasting fire and smoke over a knocked-out rooftop launcher.
  launcherFire(position: THREE.Vector3, age: number, scale: number) {
    const strength = Math.max(0.65, 1 - age / 40) * scale;
    for (let i = 0; i < 2; i++) {
      (i ? this.flame : this.fire).add({
        position: position.clone().add(new THREE.Vector3(rand(-5, 5) * scale, 0, rand(-5, 5) * scale)),
        velocity: new THREE.Vector3(rand(-2, 2), rand(16, 30) * scale, rand(-2, 2)),
        life: rand(0.5, 0.9),
        size: rand(12, 18) * strength,
        endSize: 3 * scale,
        color: i ? ORANGE : YELLOW,
        endColor: EMBER,
        opacity: 0.9,
      });
    }
    if (Math.random() < 0.35) {
      this.smoke.add({
        position: position.clone().add(new THREE.Vector3(0, 14 * scale, 0)),
        velocity: new THREE.Vector3(rand(8, 14), rand(24, 34), rand(3, 8)),
        life: rand(3, 4.5),
        size: 12 * scale,
        endSize: rand(40, 60) * scale,
        color: SMOKE_DARK,
        endColor: SMOKE_LIGHT,
        opacity: 0.55,
        delay: 0.2,
      });
    }
    // Stored missiles cook off for a while after the hit.
    if (age < 6 && Math.random() < 0.12) {
      this.fire.add({
        position: position.clone(),
        velocity: new THREE.Vector3(),
        life: 0.2,
        size: 30 * scale,
        endSize: 50 * scale,
        color: WHITE_HOT,
        endColor: ORANGE,
        opacity: 1,
        instant: true,
      });
      for (let i = 0; i < 12; i++) {
        this.fire.add({
          position: position.clone(),
          velocity: randomDirection(0.3).multiplyScalar(rand(40, 90)),
          life: rand(0.5, 1.1),
          size: rand(3, 5) * scale,
          endSize: 1,
          color: WHITE_HOT,
          endColor: ORANGE,
          opacity: 1,
          gravity: 90,
        });
      }
    }
  }

  // Fireball when gunfire knocks out a vehicle.
  vehicleBlast(center: THREE.Vector3) {
    this.fire.add({
      position: center.clone(),
      velocity: new THREE.Vector3(),
      life: 0.25,
      size: 70,
      endSize: 120,
      color: WHITE_HOT,
      endColor: ORANGE,
      opacity: 1,
      instant: true,
    });
    for (let i = 0; i < 24; i++) {
      (i % 2 ? this.flame : this.fire).add({
        position: center.clone(),
        velocity: randomDirection(0.1).multiplyScalar(rand(30, 80)),
        life: rand(0.6, 1.2),
        size: rand(18, 26),
        endSize: rand(36, 52),
        color: i % 2 ? ORANGE : YELLOW,
        endColor: EMBER,
        opacity: 0.85,
        drag: 3,
        gravity: -10,
      });
    }
    for (let i = 0; i < 30; i++) {
      this.fire.add({
        position: center.clone(),
        velocity: randomDirection(0.3).multiplyScalar(rand(60, 140)),
        life: rand(0.6, 1.3),
        size: rand(5, 8),
        endSize: 2,
        color: WHITE_HOT,
        endColor: ORANGE,
        opacity: 1,
        drag: 0.8,
        gravity: 90,
      });
    }
    this.addDecal("scorch", center.x, 0, center.z, 40, 20);
  }

  blast(center: THREE.Vector3, groundY: number, radius: number) {
    const onGround = center.y - groundY < radius * 0.5;
    const core = center.clone();
    core.y = Math.max(core.y, groundY + 8);
    const minY = onGround ? 0.05 : -1;

    // Blinding flash.
    this.fire.add({
      position: core.clone(),
      velocity: new THREE.Vector3(),
      life: 0.3,
      size: radius,
      endSize: radius * 1.8,
      color: WHITE_HOT,
      endColor: ORANGE,
      opacity: 0.8,
    });

    // Rolling fireball.
    for (let i = 0; i < 50; i++) {
      const dir = randomDirection(minY);
      const solid = i < 34;
      (solid ? this.flame : this.fire).add({
        position: core.clone().addScaledVector(dir, rand(0, 14)),
        velocity: dir.multiplyScalar(solid ? rand(50, 150) : rand(20, 90)),
        life: rand(0.8, 1.6),
        size: rand(22, 34),
        endSize: rand(50, 80),
        color: solid ? (i % 2 ? ORANGE : YELLOW) : YELLOW,
        endColor: solid ? (i % 2 ? EMBER : RED) : EMBER,
        opacity: solid ? 1 : 0.45,
        delay: rand(0, 0.12),
        drag: 3,
        gravity: -12,
      });
    }

    // Secondary bursts around the main one.
    for (let b = 0; b < 4; b++) {
      const offset = randomDirection(minY).multiplyScalar(radius * rand(0.2, 0.4));
      const delay = 0.15 + b * 0.12;
      for (let i = 0; i < 8; i++) {
        (i % 2 ? this.flame : this.fire).add({
          position: core.clone().add(offset),
          velocity: randomDirection(minY).multiplyScalar(rand(20, 60)),
          life: rand(0.5, 0.9),
          size: 16,
          endSize: rand(32, 46),
          color: YELLOW,
          endColor: RED,
          opacity: 0.8,
          delay,
          drag: 3,
        });
      }
    }

    // Sparks and burning debris.
    for (let i = 0; i < 70; i++) {
      this.fire.add({
        position: core.clone(),
        velocity: randomDirection(onGround ? 0.25 : -1).multiplyScalar(rand(70, 190)),
        life: rand(0.8, 1.8),
        size: rand(3, 6),
        endSize: 1.5,
        color: WHITE_HOT,
        endColor: ORANGE,
        opacity: 1,
        drag: 0.8,
        gravity: 90,
      });
    }

    // Rising smoke column.
    for (let i = 0; i < 40; i++) {
      const dir = randomDirection(minY);
      this.smoke.add({
        position: core.clone().addScaledVector(dir, rand(5, 25)),
        velocity: dir.multiplyScalar(rand(15, 55)).add(new THREE.Vector3(0, rand(15, 45), 0)),
        life: rand(2.5, 4.5),
        size: rand(20, 32),
        endSize: rand(60, 95),
        color: SMOKE_DARK,
        endColor: SMOKE_LIGHT,
        opacity: 0.8,
        delay: rand(0.1, 0.9),
        drag: 1.1,
        gravity: -8,
      });
    }

    if (!onGround) return;

    // Dust thrown outward along the ground.
    for (let i = 0; i < 40; i++) {
      const angle = (i / 40) * Math.PI * 2 + rand(-0.08, 0.08);
      const speed = radius * rand(1.6, 2.3);
      this.smoke.add({
        position: new THREE.Vector3(center.x, groundY + 10, center.z),
        velocity: new THREE.Vector3(Math.cos(angle) * speed, rand(4, 14), Math.sin(angle) * speed),
        life: rand(1.4, 2.4),
        size: 16,
        endSize: rand(35, 50),
        color: DUST,
        endColor: DUST_END,
        opacity: 0.6,
        drag: 2.2,
      });
    }

    // Lingering fires inside the crater.
    for (let f = 0; f < 6; f++) {
      const angle = Math.random() * Math.PI * 2;
      const d = f === 0 ? 0 : rand(10, radius * 0.4);
      this.burn(new THREE.Vector3(center.x + Math.cos(angle) * d, groundY + 2, center.z + Math.sin(angle) * d), 3.5, 1.4);
    }

    this.addDecal("ring", center.x, groundY + 5, center.z, radius, 0.6);
    this.addDecal("scorch", center.x, 0, center.z, radius * 0.6, 12);
  }

  private burn(position: THREE.Vector3, duration: number, scale: number, delay = 0) {
    const count = Math.floor(duration * 12);
    for (let i = 0; i < count; i++) {
      const start = delay + (i / count) * duration;
      const strength = 1 - (i / count) * 0.6;
      (i % 2 ? this.flame : this.fire).add({
        position: position.clone().add(new THREE.Vector3(rand(-4, 4), 2, rand(-4, 4))),
        velocity: new THREE.Vector3(rand(-3, 3), rand(14, 26) * scale, rand(-3, 3)),
        life: rand(0.5, 0.9),
        size: rand(10, 15) * scale * strength,
        endSize: 3,
        color: i % 2 ? ORANGE : YELLOW,
        endColor: EMBER,
        opacity: 0.85,
        delay: start,
      });
      if (i % 5 === 0) {
        this.smoke.add({
          position: position.clone().add(new THREE.Vector3(0, 10, 0)),
          velocity: new THREE.Vector3(rand(2, 8), rand(16, 24), rand(-2, 2)),
          life: rand(1.8, 2.6),
          size: 10 * scale,
          endSize: 32 * scale,
          color: SMOKE_DARK,
          endColor: SMOKE_LIGHT,
          opacity: 0.5 * strength,
          delay: start + 0.3,
        });
      }
    }
  }

  private addDecal(kind: Decal["kind"], x: number, y: number, z: number, fullRadius: number, life: number) {
    const radius = fullRadius * fxScale;
    const ring = kind === "ring";
    const material = new THREE.MeshBasicMaterial({
      map: ring ? this.ringMap : this.scorchMap,
      color: ring ? 0xffb060 : 0x1a120c,
      transparent: true,
      depthWrite: false,
      blending: ring ? THREE.AdditiveBlending : THREE.NormalBlending,
      opacity: 0,
    });
    let geometry = this.plane;
    if (!ring) {
      // Drape the scorch mark over the terrain.
      geometry = new THREE.PlaneGeometry(radius * 2, radius * 2, 8, 8).rotateX(-Math.PI / 2);
      const positions = geometry.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        positions.setY(i, desertHeightAt(x + positions.getX(i), z + positions.getZ(i)) + 1.2);
      }
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(1);
    this.group.add(mesh);
    this.decals.push({ mesh, age: 0, life, radius, kind });
  }

  update(dt: number, camera: THREE.Camera, viewportHeight: number) {
    const viewportScale = viewportHeight * 0.5 * camera.projectionMatrix.elements[5];
    this.smoke.update(dt, viewportScale);
    this.flame.update(dt, viewportScale);
    this.fire.update(dt, viewportScale);
    this.updateGunEffects(dt, viewportScale);
    this.dots.flush(viewportHeight);

    for (let i = this.decals.length - 1; i >= 0; i--) {
      const decal = this.decals[i];
      decal.age += dt;
      const t = decal.age / decal.life;
      if (t >= 1) {
        this.group.remove(decal.mesh);
        this.disposeDecal(decal);
        this.decals.splice(i, 1);
        continue;
      }
      if (decal.kind === "ring") {
        decal.mesh.scale.setScalar(Math.max(1, decal.radius * (1 - (1 - t) ** 3)));
        decal.mesh.material.opacity = 1 - t;
      } else {
        decal.mesh.material.opacity = 0.85 * Math.min(1, decal.age * 4) * Math.min(1, (1 - t) * 3);
      }
    }
  }

  private disposeDecal(decal: Decal) {
    decal.mesh.material.dispose();
    if (decal.kind === "scorch") decal.mesh.geometry.dispose();
  }

  dispose() {
    this.smoke.dispose();
    this.flame.dispose();
    this.fire.dispose();
    this.streaks.dispose();
    this.dots.dispose();
    this.muzzle.material.dispose();
    this.decals.forEach((decal) => this.disposeDecal(decal));
    this.decals = [];
    [this.puff, this.glow, this.flashMap, this.ringMap, this.scorchMap, this.plane].forEach((item) => item.dispose());
  }
}
