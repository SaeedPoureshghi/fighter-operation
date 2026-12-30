import { BEACH_WIDTH, COAST_GLSL } from "./coast";
import { GREEN_GLSL, GREEN_THRESHOLD } from "./desertWorld";
import { AIRBASE_GLSL } from "./airbaseLayout";

// Map orientation matches the minimap: +Z points up and +X points left.
export interface MapView {
  x: number;
  z: number;
  // World units per CSS pixel.
  scale: number;
}

const vertexShader = `
  attribute vec2 pos;
  void main() { gl_Position = vec4(pos, 0.0, 1.0); }
`;

const fragmentShader = `
  precision highp float;
  uniform vec2 center;
  uniform vec2 size;
  uniform float scale;
  uniform float coastal;
  ${COAST_GLSL}
  ${GREEN_GLSL}
  ${AIRBASE_GLSL}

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
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.03 + 17.1;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = center - (gl_FragCoord.xy - size * 0.5) * vec2(scale, -scale);
    float aa = scale;
    float shore = mix(1e5, inland(p), coastal);
    float beach = ${BEACH_WIDTH.toFixed(1)};

    float broad = fbm(p / 1400.0);
    float fine = fbm(p / 160.0 + 5.0);
    float detail = 1.0 - smoothstep(8.0, 40.0, scale);

    // Desert with soft relief shading and faint contour lines.
    float relief = fbm(p / 500.0) - fbm((p + vec2(-60.0, 60.0)) / 500.0);
    vec3 land = mix(vec3(0.70, 0.58, 0.40), vec3(0.80, 0.69, 0.50), smoothstep(0.25, 0.7, broad));
    land += relief * 1.6 + (fine - 0.47) * 0.08 * detail;
    float contour = abs(fract(broad * 14.0) - 0.5);
    land *= 1.0 - 0.05 * (1.0 - smoothstep(0.0, 0.04, contour));


    if (coastal > 0.5) {
      float field = greenField(p) + (fine - 0.47) * 0.5;
      float grass = smoothstep(${GREEN_THRESHOLD.toFixed(2)}, ${(GREEN_THRESHOLD + 0.3).toFixed(2)}, field)
        * smoothstep(beach, beach + 150.0, shore) * smoothstep(20.0, 120.0, airbaseDist(p));
      vec3 green = mix(vec3(0.55, 0.57, 0.30), vec3(0.38, 0.50, 0.25), smoothstep(0.6, 1.1, field));
      land = mix(land, green + relief, grass * 0.85);
      float onBeach = 1.0 - smoothstep(beach * 0.6, beach * 1.1, shore + (fine - 0.47) * 80.0);
      vec3 sand = mix(vec3(0.72, 0.64, 0.50), vec3(0.90, 0.83, 0.66), smoothstep(10.0, 60.0, shore));
      land = mix(land, sand, onBeach);
    } else {
      // The drone view's patchwork of dry fields.
      float region = smoothstep(0.52, 0.56, fbm(p / 1500.0 + 9.0));
      vec2 q = mat2(0.94, 0.34, -0.34, 0.94) * p / vec2(260.0, 180.0);
      vec2 cell = fract(q);
      float edge = min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y));
      land += ((hash(floor(q)) - 0.5) * 0.12 - (1.0 - smoothstep(0.0, 0.03, edge)) * 0.08 * detail) * region;
    }


    vec3 color = land;
    if (coastal > 0.5 && shore < aa) {
      float depth = max(-shore, 0.0) + (fbm(p / 400.0) - 0.47) * 160.0;
      vec3 water = mix(vec3(0.36, 0.74, 0.72), vec3(0.14, 0.50, 0.60), smoothstep(20.0, 300.0, depth));
      water = mix(water, vec3(0.07, 0.26, 0.42), smoothstep(200.0, 1300.0, depth));
      water = mix(water, vec3(0.05, 0.18, 0.32), smoothstep(1500.0, 6000.0, depth));
      water += (fbm(p / 900.0) - 0.47) * 0.08;
      // Depth contours.
      float band = abs(fract(sqrt(max(depth, 0.0)) / 9.0) - 0.5);
      water += 0.035 * (1.0 - smoothstep(0.0, 0.05, band)) * (1.0 - smoothstep(1500.0, 4000.0, depth));
      float foam = 1.0 - smoothstep(0.0, max(18.0, aa * 1.5), -shore);
      water = mix(water, vec3(0.95, 0.98, 0.98), foam * 0.7);
      color = mix(water, land, smoothstep(-aa, aa, shore));
    }

    // Gentle vignette.
    vec2 uv = gl_FragCoord.xy / size - 0.5;
    color *= 1.0 - dot(uv, uv) * 0.55;
    gl_FragColor = vec4(color, 1.0);
  }
`;

// Draws the terrain of the full-screen map on the GPU.
export const createMapTerrain = (canvas: HTMLCanvasElement, coastal: boolean) => {
  const gl = canvas.getContext("webgl", { antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = gl.createProgram()!;
  const vs = compile(gl.VERTEX_SHADER, vertexShader);
  const fs = compile(gl.FRAGMENT_SHADER, fragmentShader);
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uCenter = gl.getUniformLocation(program, "center");
  const uSize = gl.getUniformLocation(program, "size");
  const uScale = gl.getUniformLocation(program, "scale");
  gl.uniform1f(gl.getUniformLocation(program, "coastal"), coastal ? 1 : 0);

  return {
    draw: (view: MapView, width: number, height: number, dpr: number) => {
      const w = Math.round(width * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uCenter, view.x, view.z);
      gl.uniform2f(uSize, w, h);
      gl.uniform1f(uScale, view.scale / dpr);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
};
