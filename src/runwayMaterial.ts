import * as THREE from "three";
import { RUNWAY } from "./airbaseLayout";
import { createRng } from "./desertWorld";

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext("2d")! };
};

// Tileable asphalt grain: aggregate stones, fine grit and a few hairline cracks.
const grainTexture = () => {
  const S = 512;
  const { c, ctx } = canvas(S, S);
  const rng = createRng(11);
  const img = ctx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    const v = 118 + (rng() - 0.5) * 50;
    img.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  const wrap = (x: number, y: number, draw: (x: number, y: number) => void) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      if (x + ox > -20 && x + ox < S + 20 && y + oy > -20 && y + oy < S + 20) draw(x + ox, y + oy);
    }
  };
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(70 + rng() * 130);
    const r = 0.6 + rng() * rng() * 3;
    ctx.fillStyle = `rgba(${v},${v},${v},0.55)`;
    wrap(rng() * S, rng() * S, (x, y) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

// Runway paint and wear. Red = white paint, green = rubber, blue = repairs and cracks.
const PX = 6;
const markingsTexture = () => {
  const W = RUNWAY.width * PX;
  const H = RUNWAY.length * PX;
  const { c, ctx } = canvas(W, H);
  const rng = createRng(9);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "lighter";
  const rect = (x: number, y: number, w: number, h: number) => ctx.fillRect(x * PX, y * PX, w * PX, h * PX);
  const mid = RUNWAY.width / 2;

  // Rubber streaks in both touchdown zones.
  for (let i = 0; i < 420; i++) {
    const spread = (rng() + rng() + rng() - 1.5) * 9;
    const x = mid + spread + (i % 2 ? 2.3 : -2.3);
    const len = 20 + rng() * 120;
    const y = 130 + Math.pow(rng(), 1.6) * 260;
    const top = (i % 4 < 2 ? y : RUNWAY.length - y - len) * PX;
    const g = ctx.createLinearGradient(0, top, 0, top + len * PX);
    const a = 0.08 + rng() * 0.22;
    g.addColorStop(0, "rgba(0,255,0,0)");
    g.addColorStop(0.2, `rgba(0,255,0,${a})`);
    g.addColorStop(1, "rgba(0,255,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x * PX, top, (0.3 + rng() * 0.9) * PX, len * PX);
  }
  // General wear down the middle.
  const wear = ctx.createLinearGradient(0, 0, W, 0);
  wear.addColorStop(0.3, "rgba(0,255,0,0)");
  wear.addColorStop(0.5, "rgba(0,255,0,0.18)");
  wear.addColorStop(0.7, "rgba(0,255,0,0)");
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, W, H);

  // Repair patches and sealed cracks.
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(0,0,255,${0.25 + rng() * 0.3})`;
    rect(4 + rng() * 48, rng() * RUNWAY.length, 3 + rng() * 9, 4 + rng() * 22);
  }
  ctx.strokeStyle = "rgba(0,0,255,0.9)";
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 50; i++) {
    let x = rng() * W;
    let y = rng() * H;
    let a = rng() < 0.6 ? (rng() < 0.5 ? 0 : Math.PI) : Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 14; k++) {
      a += (rng() - 0.5) * 1.1;
      x += Math.cos(a) * 7;
      y += Math.sin(a) * 7;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Paint.
  ctx.fillStyle = "#f00";
  rect(2, 0, 1.2, RUNWAY.length);
  rect(RUNWAY.width - 3.2, 0, 1.2, RUNWAY.length);
  for (let y = 130; y < RUNWAY.length - 150; y += 50) rect(mid - 0.8, y, 1.6, 28);
  const end = (num: string) => {
    rect(2, 2, RUNWAY.width - 4, 2);
    for (let i = 0; i < 4; i++) {
      rect(7 + i * 5.5, 10, 3, 36);
      rect(RUNWAY.width - 10 - i * 5.5, 10, 3, 36);
    }
    ctx.save();
    ctx.translate(W / 2, 82 * PX);
    ctx.scale(1, 1.8);
    ctx.font = `bold ${22 * PX}px Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(num, 0, 0);
    ctx.restore();
    rect(12, 260, 8, 50);
    rect(RUNWAY.width - 20, 260, 8, 50);
    for (const [y, n] of [[160, 3], [380, 2], [480, 1]]) {
      for (let i = 0; i < n; i++) {
        rect(14 + i * 3.6, y, 2.2, 24);
        rect(RUNWAY.width - 16.2 - i * 3.6, y, 2.2, 24);
      }
    }
  };
  end("18");
  ctx.save();
  ctx.translate(W, H);
  ctx.rotate(Math.PI);
  end("36");
  ctx.restore();

  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
};

export const createRunwayMaterial = () => {
  const marks = markingsTexture();
  const grain = grainTexture();
  const material = new THREE.MeshLambertMaterial({ map: marks, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grainMap = { value: grain };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2D grainMap;
        float rwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float rwNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rwHash(i), rwHash(i + vec2(1, 0)), f.x), mix(rwHash(i + vec2(0, 1)), rwHash(i + vec2(1, 1)), f.x), f.y);
        }`
      )
      .replace(
        "#include <map_fragment>",
        `vec3 marks = texture2D(map, vMapUv).rgb;
        vec2 rp = vMapUv * vec2(${RUNWAY.width.toFixed(1)}, ${RUNWAY.length.toFixed(1)});
        float px = length(fwidth(rp));
        float g1 = texture2D(grainMap, rp / 6.0).r;
        float g2 = texture2D(grainMap, rp.yx / 23.0 + 0.37).r;
        float grain = (g1 - 0.48) * 1.3 + (g2 - 0.48) * 0.9;
        float broad = rwNoise(rp / 40.0) * 0.45 + rwNoise(rp / 11.0) * 0.35 + rwNoise(rp / 3.0) * 0.2;
        // Streaks left by the paving machine.
        float streak = rwNoise(vec2(rp.x * 1.5, rp.y / 30.0));

        // Wide paving lanes, each with a slightly different tone.
        float lane = floor(rp.x / 16.0);
        float tone = rwHash(vec2(lane, 3.0)) - 0.5;
        vec3 asphalt = vec3(0.15, 0.148, 0.145) * (0.72 + broad * 0.6 + tone * 0.1 + (streak - 0.5) * 0.15 + grain * 1.2);

        // Faint seams between lanes.
        float seamD = abs(fract(rp.x / 16.0 + 0.5) - 0.5) * 16.0;
        float seam = (1.0 - smoothstep(0.04, 0.1 + px, seamD)) * 0.1 / (0.1 + px);
        asphalt *= 1.0 - seam * 0.5;

        // Fine transverse grooves in the central band, visible only up close.
        float groove = sin(rp.y * 6.2831 / 0.6) * 0.5 + 0.5;
        float inBand = step(8.0, rp.x) * step(rp.x, ${(RUNWAY.width - 8).toFixed(1)});
        asphalt *= 1.0 - groove * inBand * 0.1 * (1.0 - smoothstep(0.05, 0.15, px));

        // Oil stains.
        asphalt *= 1.0 - smoothstep(0.68, 0.85, rwNoise(rp / 5.0 + 31.0)) * 0.25;

        asphalt *= 1.0 - marks.b * 0.45;
        asphalt = mix(asphalt, vec3(0.03, 0.03, 0.032), clamp(marks.g, 0.0, 0.8));

        // Sand drifted in from the edges.
        float edge = min(rp.x, ${RUNWAY.width.toFixed(1)} - rp.x);
        float dust = (1.0 - smoothstep(0.0, 5.0 + rwNoise(rp / 7.0) * 6.0, edge)) * (0.5 + broad * 0.5);
        asphalt = mix(asphalt, vec3(0.32, 0.24, 0.14), dust * 0.55);

        // Weathered paint, scuffed by tires.
        float chip = smoothstep(0.25, 0.55, rwNoise(rp * 1.7) * 0.6 + g2 * 0.6);
        float paint = marks.r * mix(0.55, 1.0, chip) * (1.0 - clamp(marks.g, 0.0, 1.0) * 0.6);
        vec3 paintCol = vec3(0.72, 0.71, 0.68) * (0.85 + grain * 0.6);
        diffuseColor.rgb = mix(asphalt, paintCol, paint);`
      );
  };
  material.customProgramCacheKey = () => "runway";
  return { material, dispose: () => [material, marks, grain].forEach((o) => o.dispose()) };
};
