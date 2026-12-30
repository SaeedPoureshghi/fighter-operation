import * as THREE from "three";

// Procedural run cycle for the unrigged T-pose soldier model.
// All measurements are fractions of the model's height; the model faces +Z.
const rigHelpers = `
uniform float rigScale;

vec3 rigRotX(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}
vec3 rigRotY(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}
vec3 rigRotZ(vec3 p, float a) {
  float c = cos(a), s = sin(a);
  return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
}
`;

const rigChunk = `
// x: stride phase, y: run amount, z: fall progress 0..1, w: +1 falls forward, -1 backward.
attribute vec4 runState;
// x: 1 when thrown by a blast, y: flailing amount while airborne.
attribute vec2 blastState;
${rigHelpers}

// Poses point q, using the weights of rest vertex r.
vec3 rigPose(vec3 q, vec3 r) {
  float phase = runState.x;
  float run = runState.y;
  float side = r.x < 0.0 ? -1.0 : 1.0;
  float legPhase = phase + (side < 0.0 ? 3.14159 : 0.0);
  float swing = sin(legPhase);
  float fall = runState.z;
  float dir = runState.w;
  // Knees buckle on impact, then the limbs go slack on the ground.
  bool blasted = blastState.x > 0.5;
  float air = blastState.y;
  float flail = sin(phase * 1.7 + side * 1.3) * air;
  float buckle = blasted ? 0.0 : sin(3.14159 * clamp(fall / 0.7, 0.0, 1.0));
  float limp = blasted ? 1.0 - air : smoothstep(0.3, 0.85, fall);
  float asym = side > 0.0 ? 1.0 : 0.35;
  vec3 m = vec3(q.x * side, q.y, q.z);
  float ax = abs(r.x);

  // Legs.
  float legW = 1.0 - smoothstep(0.43, 0.53, r.y);
  if (legW > 0.0) {
    vec3 hip = vec3(0.07, 0.48, 0.0);
    vec3 knee = vec3(0.06, 0.27, 0.01);
    float kneeW = 1.0 - smoothstep(0.23, 0.31, r.y);
    float thigh = (0.75 * swing + 0.1) * run + buckle * (dir > 0.0 ? 0.5 : 0.8) * (0.6 + 0.4 * asym);
    float bend = (0.2 + 1.5 * smoothstep(-0.6, 1.0, cos(legPhase - 0.5))) * run;
    bend += buckle * 1.3 + limp * (dir > 0.0 ? 0.25 : 0.7) * asym;
    if (dir < 0.0) thigh += limp * 0.4 * asym;
    thigh += air * 0.5 + flail * 0.6;
    bend += air * 0.7 + flail * 0.5;
    vec3 l = knee + rigRotX(m - knee, bend * kneeW);
    l = hip + rigRotX(l - hip, -thigh);
    l = hip + rigRotZ(l - hip, 0.16 * limp + 0.3 * air);
    m = mix(m, l, legW);
  }

  // Arms drop from the T-pose, bend at the elbow and swing against the legs.
  float armW = smoothstep(0.11, 0.17, ax) * smoothstep(0.70, 0.74, r.y);
  if (armW > 0.0) {
    vec3 shoulder = vec3(0.12, 0.80, -0.05);
    vec3 elbow = vec3(0.28, 0.80, -0.05);
    float elbowW = smoothstep(0.25, 0.31, ax);
    float elbowBend = mix(mix(0.25, 1.45, run), 0.5 * asym, limp);
    vec3 a = elbow + rigRotY(m - elbow, -elbowBend * elbowW);
    // Arms fling outward as the body goes down.
    float drop = mix(-1.3, mix(-0.75, 0.35, asym), blasted ? 1.0 : smoothstep(0.05, 0.7, fall));
    drop = mix(drop, 0.6 + flail * 0.5, air);
    a = shoulder + rigRotZ(a - shoulder, drop);
    a = shoulder + rigRotX(a - shoulder, (0.8 * swing - 0.1) * run - dir * 0.6 * buckle - flail * 0.7);
    m = mix(m, a, armW);
  }

  vec3 p = vec3(m.x * side, m.y, m.z);

  // Torso counter-twist, forward lean and bounce.
  float upper = smoothstep(0.45, 0.75, r.y);
  p = rigRotY(p, 0.18 * sin(phase) * run * upper);
  vec3 pelvis = vec3(0.0, 0.48, 0.0);
  // In the air the back arches away from the blast.
  float lean = 0.2 * run + dir * 0.45 * buckle + dir * 0.3 * air;
  p = pelvis + rigRotX(p - pelvis, lean * smoothstep(0.4, 0.6, r.y));
  p.y += (0.04 * abs(cos(phase)) - 0.05) * run;

  // Blasted bodies are tumbled by their instance matrix instead.
  if (fall > 0.0 && !blasted) {
    // Topple around the feet, accelerating like gravity, with a small bounce.
    p.y -= 0.1 * buckle;
    float t = clamp((fall - 0.15) / 0.6, 0.0, 1.0);
    float settle = clamp((fall - 0.75) / 0.25, 0.0, 1.0);
    float angle = 1.5708 * t * t - 0.08 * sin(3.14159 * settle);
    p = rigRotX(p, dir * angle);
    p.y += 0.09 * t;
  }
  return p;
}
`;

// 1 makes soldiers glow as heat sources in the thermal view.
export const soldierHeat = { value: 0 };

export const applyRunAnimation = (material: THREE.Material, height: number) => {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rigScale = { value: height };
    shader.uniforms.rigHeat = soldierHeat;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float rigHeat;\nvarying float vHeat;")
      .replace(
        "#include <opaque_fragment>",
        `float heatDetail = dot(diffuseColor.rgb, vec3(0.333));
        outgoingLight = mix(outgoingLight, vec3(vHeat * (0.75 + heatDetail * 0.6)), rigHeat);
        #include <opaque_fragment>`
      );
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying float vHeat;\n${rigChunk}`)
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>
        vec3 rigRest = position / rigScale;
        vec3 rigPosed = rigPose(rigRest, rigRest);
        objectNormal = normalize(rigPose(rigRest + objectNormal * 0.01, rigRest) - rigPosed);`
      )
      .replace(
        "#include <begin_vertex>",
        "vec3 transformed = rigPosed * rigScale;\nvHeat = mix(1.0, 0.45, smoothstep(0.6, 1.0, runState.z));"
      );
  };
  material.customProgramCacheKey = () => "soldier-run";
  material.needsUpdate = true;
};
