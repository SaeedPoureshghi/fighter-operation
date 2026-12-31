import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FLARE_COOLDOWN, FLARE_KEY, LOCK_SECONDS, Launcher, REST_PITCH, getLaunchers, threat } from "./airDefense";
import { CombatEffects } from "./combatEffects";
import { combatState } from "./combatState";
import { desertHeightAt, surfaceHeightAt } from "./desertWorld";
import { DronePose } from "./WorldMap";
import { isAerial } from "./viewMode";
import { isDialogOpen } from "./gamePhase";
import { MISSION } from "./missionConfig";
import { damageJet, mission, missionLive } from "./mission";
import { outsideZone } from "./roads";
import { banditsActive, getBanditTargets, isBandit } from "./bandits";
import { FIGHTER_SCALE, fighterFrame } from "./fighterFrame";
import {
  playAirburstSound,
  playEnemyLaunchSound,
  playFlareSound,
  playFlybySound,
  playLockBeep,
  playMissileAlarm,
  playVehicleBlastSound,
} from "./soundEffects";

const MAX_LAUNCHERS = 64;
const ENGAGE_RANGE = 2300;
const MIN_ENGAGE_RANGE = 1500;
const BREAK_RANGE = 4500;
const FIRST_DELAY = MISSION.firstAttack;
const [GAP_MIN, GAP_MAX] = MISSION.attackGap;
const RELAUNCH_COOLDOWN = 90;
const FLIGHT_SECONDS = 6;
const RESULT_SECONDS = 2.5;
// Evaded missiles never come closer to the jet than this.
const SAFE_DISTANCE = 40;
const MISS_OFFSET = 60;

// Range and aim an enemy fighter needs before it can lock, and keep its lock.
const BANDIT_MIN_RANGE = 250;
const BANDIT_MAX_RANGE = 2200;
const BANDIT_LOCK_AIM = 0.9;
const BANDIT_BREAK_AIM = 0.4;

const FLARE_PAIRS = 6;
const FLARE_INTERVAL = 0.13;
const FLARE_LIFE = 3.2;
const SPREAD = 2.3;

const UP = new THREE.Vector3(0, 1, 0);
const rand = (min: number, max: number) => min + Math.random() * (max - min);

const colored = (geometry: THREE.BufferGeometry, hex: number) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute("uv");
  const color = new THREE.Color(hex);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
};
const box = (w: number, h: number, l: number, hex: number, x: number, y: number, z: number) =>
  colored(new THREE.BoxGeometry(w, h, l).translate(x, y, z), hex);
// Cylinder lying along Z.
const tube = (r: number, l: number, hex: number, x: number, y: number, z: number) =>
  colored(new THREE.CylinderGeometry(r, r, l, 10).rotateX(Math.PI / 2).translate(x, y, z), hex);
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts) as THREE.BufferGeometry;

const OLIVE = 0x4f5a3a;
const DARK = 0x2a2c28;
const PALE = 0xd9d6c8;
const TIP = 0xc23a22;
const PIVOT_HEIGHT = 7;

// Turret base, facing +Z.
const buildBase = () =>
  merge([
    colored(new THREE.CylinderGeometry(6, 7, 2, 14).translate(0, 0.6, 0), DARK),
    colored(new THREE.CylinderGeometry(2.2, 3, 6, 10).translate(0, 4, 0), OLIVE),
    box(2, 3, 3, OLIVE, 0, PIVOT_HEIGHT, 0),
    box(3, 3, 4, OLIVE, -4, 3, -3),
    box(0.4, 9, 0.4, DARK, 4, 6, -4),
    box(4, 2.4, 0.5, PALE, 4, 10.5, -4),
  ]);

// Rack of four missiles, centered on the pivot and pointing along +Z.
const buildRack = () => {
  const parts = [box(11, 1, 12, DARK, 0, 0, 0), box(1, 6, 10, OLIVE, 0, 1.5, 0)];
  for (const x of [-4, 4]) {
    for (const y of [1.8, 4.6]) {
      parts.push(tube(1.1, 16, PALE, x, y, 0));
      parts.push(tube(1.25, 1.2, OLIVE, x, y, -4));
      parts.push(colored(new THREE.ConeGeometry(1.1, 3.5, 10).rotateX(Math.PI / 2).translate(x, y, 9.7), TIP));
      parts.push(box(3, 0.3, 2.5, DARK, x, y, -6.5));
    }
  }
  return merge(parts);
};

// In-flight missile pointing along +Y.
const buildMissile = () =>
  merge([
    colored(new THREE.CylinderGeometry(0.5, 0.5, 6, 10), PALE),
    colored(new THREE.ConeGeometry(0.5, 1.6, 10).translate(0, 3.8, 0), TIP),
    box(2.6, 1.4, 0.15, DARK, 0, -2.3, 0),
    box(0.15, 1.4, 2.6, DARK, 0, -2.3, 0),
  ]);

interface Flare {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  age: number;
  smoke: number;
  side: number;
}

interface Missile {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  from: THREE.Vector3;
  control: THREE.Vector3;
  time: number;
  mode: "guided" | "decoyed" | "missed";
  modeTime: number;
  duration: number;
  side: number;
  trailFrom: THREE.Vector3;
  warned: boolean;
  evaded: boolean;
}

const turnToward = (current: number, target: number, step: number) => {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + THREE.MathUtils.clamp(diff, -step, step);
};

const bezier = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number, out: THREE.Vector3) => {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u)
    .addScaledVector(b, 2 * u * t)
    .addScaledVector(c, t * t);
};

const cubic = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, out: THREE.Vector3) => {
  const u = 1 - t;
  return out
    .copy(a)
    .multiplyScalar(u * u * u)
    .addScaledVector(b, 3 * u * u * t)
    .addScaledVector(c, 3 * u * t * t)
    .addScaledVector(d, t * t * t);
};

class AirDefense {
  readonly group = new THREE.Group();
  private material = new THREE.MeshLambertMaterial({ vertexColors: true });
  private base = new THREE.InstancedMesh(buildBase(), this.material, MAX_LAUNCHERS);
  private rack = new THREE.InstancedMesh(buildRack(), this.material, MAX_LAUNCHERS);
  private missileMesh = new THREE.Mesh(buildMissile(), this.material);
  private effects = new CombatEffects();
  private dummy = new THREE.Object3D();

  private drone = new THREE.Vector3();
  private droneVelocity = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private right = new THREE.Vector3();
  private target = new THREE.Vector3();
  private next = new THREE.Vector3();
  private heading = new THREE.Vector3();
  private tint = new THREE.Color();
  private tracking = false;
  private dogfight = false;

  private launcher: Launcher | null = null;
  private missile: Missile | null = null;
  private flares: Flare[] = [];
  private timer = FIRST_DELAY;
  private beep = 0;
  private flareCooldown = 0;
  private pendingFlares = 0;
  private flareTimer = 0;
  private clock = 0;

  constructor() {
    this.group.name = "air-defense";
    [this.base, this.rack].forEach((mesh) => {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.setColorAt(0, this.tint.setScalar(1));
      this.group.add(mesh);
    });
    this.missileMesh.visible = false;
    this.missileMesh.frustumCulled = false;
    this.group.add(this.missileMesh, this.effects.group);
  }

  deployFlares() {
    if (this.flareCooldown > 0 || !this.tracking) return;
    this.flareCooldown = FLARE_COOLDOWN;
    this.pendingFlares = FLARE_PAIRS;
    this.flareTimer = 0;
    playFlareSound(FLARE_PAIRS, FLARE_INTERVAL);
  }

  reset() {
    this.launcher = null;
    this.missile = null;
    this.flares = [];
    this.pendingFlares = 0;
    this.flareCooldown = 0;
    this.tracking = false;
    this.dogfight = false;
    this.missileMesh.visible = false;
    this.timer = FIRST_DELAY;
    threat.phase = "idle";
    threat.progress = 0;
    threat.flareFill = 1;
    threat.lockAt = -Infinity;
    threat.launchAt = -Infinity;
  }

  update(dt: number, pose: DronePose, camera: THREE.Camera, viewportHeight: number, armed: boolean) {
    this.clock += dt;
    if (armed) this.simulate(dt, pose, camera);
    this.drawLaunchers(dt, pose, armed);
    this.effects.update(dt, camera, viewportHeight);
  }

  private burn(l: Launcher, dt: number, pose: DronePose) {
    l.wreckTime += dt;
    l.smokeTimer -= dt;
    if (l.smokeTimer > 0 || Math.hypot(l.x - pose.x, l.z - pose.z) > 2600) return;
    l.smokeTimer = 0.1;
    // Larger flames keep the fire readable from the aerial camera.
    const scale = isAerial() ? 2.2 : 1.1;
    this.effects.launcherFire(this.next.set(l.x, l.y + 3 * l.scale, l.z), l.wreckTime, scale);
  }

  private drawLaunchers(dt: number, pose: DronePose, armed: boolean) {
    const list = getLaunchers();
    const count = Math.min(list.length, MAX_LAUNCHERS);
    for (let i = 0; i < count; i++) {
      const l = list[i];
      l.cooldown = Math.max(0, l.cooldown - dt);
      if (l.destroyed) {
        this.burn(l, dt, pose);
        l.pitch += (-0.15 - l.pitch) * Math.min(1, dt * 4);
      } else if (armed && l === this.launcher) {
        const dx = pose.x - l.x;
        const dz = pose.z - l.z;
        l.yaw = turnToward(l.yaw, Math.atan2(dx, dz), 2.5 * dt);
        const pitch = THREE.MathUtils.clamp(Math.atan2(pose.y - l.y, Math.hypot(dx, dz)) + 0.35, 0.4, 1.2);
        l.pitch += (pitch - l.pitch) * Math.min(1, dt * 3);
      } else {
        // Idle launchers slowly sweep the sky.
        l.yaw += Math.sin(this.clock * 0.4 + l.x) * 0.25 * dt;
        l.pitch += (REST_PITCH - l.pitch) * Math.min(1, dt);
      }
      this.dummy.scale.setScalar(l.scale);
      this.dummy.position.set(l.x, l.y, l.z);
      this.dummy.rotation.set(0, l.yaw, 0, "YXZ");
      this.dummy.updateMatrix();
      this.base.setMatrixAt(i, this.dummy.matrix);
      // A wrecked rack slumps over on its mount.
      const slump = l.destroyed ? Math.min(1, l.wreckTime * 2) : 0;
      this.dummy.position.y += PIVOT_HEIGHT * l.scale * (1 - 0.5 * slump);
      this.dummy.rotation.set(-l.pitch, l.yaw, 0.5 * slump, "YXZ");
      this.dummy.updateMatrix();
      this.rack.setMatrixAt(i, this.dummy.matrix);
      this.tint.setScalar(l.destroyed ? 0.12 : 1);
      this.base.setColorAt(i, this.tint);
      this.rack.setColorAt(i, this.tint);
    }
    [this.base, this.rack].forEach((mesh) => {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }

  private pan(position: THREE.Vector3) {
    const offset = this.next.subVectors(position, this.drone);
    return (offset.dot(this.right) / Math.max(offset.length(), 1)) * 0.8;
  }

  private simulate(dt: number, pose: DronePose, camera: THREE.Camera) {
    this.next.set(pose.x, pose.y, pose.z);
    if (this.tracking && dt > 0) {
      const velocity = this.target.subVectors(this.next, this.drone).divideScalar(dt);
      if (velocity.length() < 1400) this.droneVelocity.lerp(velocity, Math.min(1, dt * 10));
    } else if (!this.tracking) {
      this.droneVelocity.copy(fighterFrame.velocity);
    }
    this.tracking = true;
    this.drone.copy(this.next);
    this.forward.set(Math.sin(pose.yaw), 0, Math.cos(pose.yaw));
    this.right.set(-Math.cos(pose.yaw), 0, Math.sin(pose.yaw));

    this.updateFlares(dt);
    const air = banditsActive();
    if (air && !this.dogfight) {
      // A fresh fight: give the pilot a moment before the first lock.
      this.launcher = null;
      this.missile = null;
      this.missileMesh.visible = false;
      threat.phase = "idle";
      this.timer = 9;
    }
    this.dogfight = air;
    // A missile already fired still arrives after its fighter is gone.
    if (!missionLive() && !air && !(this.missile && threat.source === "bandit" && mission.stage === "hunt")) {
      // Attacks end with the objectives.
      this.launcher = null;
      this.missile = null;
      this.missileMesh.visible = false;
      threat.phase = "idle";
      return;
    }
    this.updateThreat(dt);
    this.updateMarker(camera);
  }

  private updateFlares(dt: number) {
    this.flareCooldown = Math.max(0, this.flareCooldown - dt);
    threat.flareFill = 1 - this.flareCooldown / FLARE_COOLDOWN;

    if (this.pendingFlares > 0) {
      this.flareTimer -= dt;
      if (this.flareTimer <= 0) {
        this.flareTimer += FLARE_INTERVAL;
        const k = FLARE_PAIRS - this.pendingFlares;
        this.pendingFlares--;
        for (const side of [-1, 1]) {
          // Fan each pair out at a different angle, carrying the drone's momentum.
          const velocity = this.droneVelocity
            .clone()
            .addScaledVector(this.right, side * (40 - k * 4) * SPREAD)
            .addScaledVector(this.forward, (40 + k * 8) * SPREAD);
          velocity.y += (6 + k * 3) * SPREAD;
          this.flares.push({
            position: this.drone.clone().addScaledVector(this.right, side * 1.2 * FIGHTER_SCALE).addScaledVector(UP, -0.4 * FIGHTER_SCALE),
            velocity,
            age: 0,
            smoke: 0,
            side,
          });
        }
      }
    }

    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i];
      f.age += dt;
      if (f.age >= FLARE_LIFE) {
        this.flares.splice(i, 1);
        continue;
      }
      // Bleed off the ejection speed while mostly keeping pace with the drone.
      f.velocity.sub(this.droneVelocity).multiplyScalar(Math.exp(-0.7 * dt)).add(this.droneVelocity);
      f.velocity.addScaledVector(this.droneVelocity, (-10 * dt) / Math.max(this.droneVelocity.length(), 80));
      f.velocity.y -= 14 * SPREAD * dt;
      f.position.addScaledVector(f.velocity, dt);
      const heat = Math.min(1, (FLARE_LIFE - f.age) / 1);
      this.effects.flare(f.position, this.droneVelocity, heat, SPREAD);
      f.smoke -= dt;
      if (f.smoke <= 0 && f.age > 0.05) {
        f.smoke = 0.035;
        this.effects.flareSmoke(f.position, this.droneVelocity, heat, SPREAD);
      }
    }
  }

  // How directly a fighter's nose points at the player, from -1 to 1.
  private aimOf(l: Launcher) {
    const dx = this.drone.x - l.x;
    const dz = this.drone.z - l.z;
    return (dx * Math.sin(l.yaw) + dz * Math.cos(l.yaw)) / Math.max(Math.hypot(dx, dz), 1);
  }

  private findLauncher() {
    let best: Launcher | null = null;
    let bestScore = Infinity;
    if (this.dogfight) {
      for (const b of getBanditTargets()) {
        const distance = Math.hypot(b.x - this.drone.x, b.z - this.drone.z);
        if (b.cooldown > 0 || distance < BANDIT_MIN_RANGE || distance > BANDIT_MAX_RANGE) continue;
        if (this.aimOf(b) > BANDIT_LOCK_AIM && distance < bestScore) {
          bestScore = distance;
          best = b;
        }
      }
      return best;
    }
    for (const l of getLaunchers()) {
      if (l.destroyed || l.cooldown > 0) continue;
      const dx = l.x - this.drone.x;
      const dz = l.z - this.drone.z;
      const distance = Math.hypot(dx, dz);
      if (distance > ENGAGE_RANGE || distance < MIN_ENGAGE_RANGE) continue;
      // Only launchers ahead engage, so the launch happens in view.
      const facing = (dx * this.forward.x + dz * this.forward.z) / distance;
      if (facing < 0.8) continue;
      const score = distance * (2 - facing);
      if (score < bestScore) {
        bestScore = score;
        best = l;
      }
    }
    return best;
  }

  private updateThreat(dt: number) {
    this.timer -= dt;
    switch (threat.phase) {
      case "idle": {
        if (!this.dogfight && outsideZone(this.drone.x, this.drone.z) > 1500) {
          this.timer += dt;
          return;
        }
        if (threat.holdFire) this.timer = Math.max(this.timer, 3);
        if (this.timer > 0) return;
        const l = this.findLauncher();
        if (!l) return;
        this.launcher = l;
        threat.source = isBandit(l) ? "bandit" : "sam";
        threat.phase = "lock";
        threat.progress = 0;
        threat.lockAt = performance.now();
        this.timer = isBandit(l) ? MISSION.banditLockSeconds : LOCK_SECONDS;
        this.beep = 0;
        return;
      }
      case "lock": {
        const l = this.launcher as Launcher;
        if (l.destroyed) {
          this.launcher = null;
          threat.phase = "broken";
          this.timer = RESULT_SECONDS;
          return;
        }
        threat.progress = 1 - Math.max(0, this.timer) / (isBandit(l) ? MISSION.banditLockSeconds : LOCK_SECONDS);
        threat.distance = Math.hypot(l.x - this.drone.x, l.z - this.drone.z);
        // Turning out of a fighter's sights breaks its lock.
        if (threat.distance > BREAK_RANGE || (isBandit(l) && this.aimOf(l) < BANDIT_BREAK_AIM)) {
          this.launcher = null;
          threat.phase = "idle";
          this.timer = 9;
          return;
        }
        this.beep -= dt;
        if (this.beep <= 0) {
          playLockBeep(threat.progress);
          this.beep = 0.6 - 0.45 * threat.progress;
        }
        if (this.timer <= 0) this.launch(l);
        return;
      }
      case "inbound":
        this.beep -= dt;
        if (this.beep <= 0) {
          playMissileAlarm();
          this.beep = 0.5;
        }
        break;
      default:
        if (this.timer <= 0) {
          threat.phase = "idle";
          this.timer = this.dogfight ? rand(...MISSION.banditAttackGap) : rand(GAP_MIN, GAP_MAX);
        }
    }
    if (this.missile) this.updateMissile(this.missile, dt);
  }

  private launch(l: Launcher) {
    const fighter = isBandit(l);
    const from = fighter ? l.position.clone() : new THREE.Vector3(l.x, l.y + (PIVOT_HEIGHT + 4) * l.scale, l.z);
    const side = this.next.subVectors(from, this.drone).dot(this.right) >= 0 ? 1 : -1;
    // Climb steeply off the roof first.
    const control = from.clone().lerp(this.drone, 0.2);
    control.y = Math.max(from.y, this.drone.y) + (fighter ? 50 : 180);
    this.missile = {
      position: from.clone(),
      velocity: fighter ? l.velocity.clone() : new THREE.Vector3(0, 100, 0),
      from,
      control,
      time: 0,
      mode: "guided",
      modeTime: 0,
      duration: FLIGHT_SECONDS,
      side,
      trailFrom: from.clone(),
      warned: false,
      evaded: false,
    };
    l.cooldown = fighter ? MISSION.banditAttackGap[1] : RELAUNCH_COOLDOWN;
    this.effects.launchSmoke(from);
    playEnemyLaunchSound(this.pan(from));
    threat.phase = "inbound";
    threat.launchAt = performance.now();
    this.beep = 0;
    this.missileMesh.visible = true;
  }

  private finish(m: Missile, phase: "evaded" | "decoyed" | "hit") {
    threat.phase = phase;
    this.timer = RESULT_SECONDS;
    this.launcher = null;
    m.modeTime = 0;
  }

  private burst(m: Missile) {
    const distance = m.position.distanceTo(this.drone);
    this.effects.airburst(m.position, THREE.MathUtils.clamp(distance / 160, 0.6, 1.6));
    playAirburstSound(distance, this.pan(m.position));
    combatState.shake = Math.max(combatState.shake, THREE.MathUtils.clamp(1 - distance / 400, 0.15, 0.6));
    this.missile = null;
    this.missileMesh.visible = false;
  }

  private updateMissile(m: Missile, dt: number) {
    if (dt <= 0) return;
    m.time += dt;
    m.modeTime += dt;
    const before = m.position.clone();

    if (m.mode === "guided") {
      const t = Math.min(1, m.time / m.duration);
      // Rush into view, then close in steadily.
      const eased = 0.55 * (1 - (1 - t) ** 3) + 0.45 * t;
      // A hard turn or maneuver in the final moments throws the missile off.
      if (m.duration - m.time < MISSION.evadeWindow && (fighterFrame.gForce > MISSION.evadeG || fighterFrame.maneuver)) {
        m.evaded = true;
      }
      const wide = m.evaded ? MISS_OFFSET * Math.max(0, 1 - (m.duration - m.time) / MISSION.evadeWindow) : 0;
      this.target.copy(this.drone).addScaledVector(this.right, m.side * wide);
      this.target.y += 6;
      // Swing in from ahead of the drone so most of the approach stays in view.
      const stage = this.next.copy(this.drone).addScaledVector(this.forward, 600).addScaledVector(this.right, m.side * 130);
      stage.y += 90;
      cubic(m.from, m.control, stage, this.target, eased, m.position);
      threat.distance = m.position.distanceTo(this.drone);
      threat.eta = Math.max(0, m.duration - m.time);

      if (!m.warned && m.duration - m.time < 0.5) {
        m.warned = true;
        playFlybySound(m.side * 0.7);
      }
      // Only flares released after the launch draw the missile away.
      const decoy = this.flares.find((f) => f.age > 0.35 && f.age <= m.time && f.age < FLARE_LIFE - 1);
      if (decoy && m.time > 0.8) {
        m.mode = "decoyed";
        m.from.copy(m.position);
        const speed = Math.max(m.velocity.length(), 150);
        m.duration = THREE.MathUtils.clamp(threat.distance / 450, 1.1, 2);
        m.control.copy(m.position).addScaledVector(m.velocity, (speed * m.duration * 0.4) / Math.max(m.velocity.length(), 1));
        m.control.y = Math.max(m.control.y, desertHeightAt(m.control.x, m.control.z) + 20);
        this.finish(m, "decoyed");
      } else if (t >= 1 && !m.evaded) {
        this.finish(m, "hit");
        this.burst(m);
        combatState.shake = 1.2;
        playVehicleBlastSound(0, 0);
        damageJet(this.drone);
        return;
      } else if (t >= 1) {
        m.mode = "missed";
        // Carry on past the drone and climb away.
        const speed = Math.max(m.velocity.length(), 260, this.droneVelocity.length() + 200);
        m.velocity.normalize().addScaledVector(this.right, m.side * 0.6).addScaledVector(UP, 0.5).normalize();
        m.velocity.multiplyScalar(speed);
        combatState.shake = Math.max(combatState.shake, 0.5);
        this.finish(m, "evaded");
      }
    } else if (m.mode === "decoyed") {
      // Dive into the flare spread, far enough out that the blast stays clear of the drone.
      this.target.copy(this.drone).addScaledVector(this.right, m.side * 100).addScaledVector(this.forward, 360);
      this.target.y += 15;
      const t = Math.min(1, m.modeTime / m.duration);
      bezier(m.from, m.control, this.target, t, m.position);
      if (t >= 1 || m.position.distanceTo(this.drone) < 100) return this.burst(m);
    } else {
      m.position.addScaledVector(m.velocity, dt);
      if (m.modeTime > 1.1) return this.burst(m);
    }

    const offset = this.next.subVectors(m.position, this.drone);
    const gap = offset.length();
    if (gap < SAFE_DISTANCE && m.mode !== "guided") {
      if (gap < 0.01) offset.copy(this.right).multiplyScalar(m.side);
      m.position.copy(this.drone).addScaledVector(offset.normalize(), SAFE_DISTANCE);
    }
    const floor = surfaceHeightAt(m.position.x, m.position.z) + 5;
    if (m.position.y < floor) m.position.y = floor;

    if (before.distanceToSquared(m.position) > 1e-6) {
      m.velocity.subVectors(m.position, before).divideScalar(dt);
    }
    this.heading.copy(m.velocity).normalize();
    const viewDistance = m.position.distanceTo(this.drone);
    this.missileMesh.position.copy(m.position);
    this.missileMesh.quaternion.setFromUnitVectors(UP, this.heading);
    this.missileMesh.scale.setScalar(THREE.MathUtils.clamp(viewDistance / 200, 1.6, 4));

    if (m.trailFrom.distanceTo(m.position) > Math.max(4, viewDistance / 40)) {
      this.effects.enemyTrail(m.trailFrom, m.position, viewDistance);
      m.trailFrom.copy(m.position);
    }
    this.effects.enemyGlow(m.position, this.heading, viewDistance);
  }

  private updateMarker(camera: THREE.Camera) {
    let point: THREE.Vector3;
    if (threat.phase === "lock" && this.launcher) {
      point = this.target.set(this.launcher.x, this.launcher.y + 8, this.launcher.z);
    } else if (threat.phase === "inbound" && this.missile) {
      point = this.target.copy(this.missile.position);
    } else return;
    const rel = this.next.subVectors(point, this.drone);
    threat.bearing = Math.atan2(rel.dot(this.right), rel.dot(this.forward));
    const local = camera.worldToLocal(this.next.copy(point));
    if (local.z > -1) {
      threat.marker.x = local.x < 0 ? -2 : 2;
      threat.marker.y = 0.2;
    } else {
      point.project(camera);
      threat.marker.x = point.x;
      threat.marker.y = point.y;
    }
  }

  dispose() {
    [this.base, this.rack].forEach((mesh) => {
      mesh.geometry.dispose();
      mesh.dispose();
    });
    this.missileMesh.geometry.dispose();
    this.material.dispose();
    this.effects.dispose();
  }
}

interface AirDefenseLayerProps {
  poseRef: React.MutableRefObject<DronePose>;
  // Launchers only engage in the drone view once the game has started.
  armed: boolean;

}

const AirDefenseLayer = ({ poseRef, armed }: AirDefenseLayerProps) => {
  const { scene } = useThree();
  const system = useMemo(() => new AirDefense(), []);

  useEffect(() => {
    scene.add(system.group);
    return () => {
      scene.remove(system.group);
      system.dispose();
    };
  }, [scene, system]);

  useEffect(() => {
    if (!armed) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === `Key${FLARE_KEY}` && !isDialogOpen() && !event.repeat && !event.ctrlKey && !event.metaKey) {
        system.deployFlares();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      system.reset();
    };
  }, [armed, system]);

  useFrame(({ camera, gl }, delta) => {
    system.update(Math.min(delta, 0.05), poseRef.current, camera, gl.domElement.height, armed);
  });

  return null;
};

export default AirDefenseLayer;
