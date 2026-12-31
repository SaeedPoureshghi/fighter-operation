import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  AERIAL_GUN_INTERVAL_MS,
  AERIAL_GUN_MAX_ROUNDS,
  AERIAL_GUN_MIN_ROUNDS,
  AERIAL_GUN_SPEED,
  AERIAL_GUN_SPREAD,
  AERIAL_GUN_STAGGER,
  AERIAL_ROCKET_FLIGHT,
  CANNON_DAMAGE,
  GUN_FIRE_INTERVAL_MS,
  MISSILE_DROP_TIME,
  GUN_HITS_TO_KILL,
  FIGHTER_LOCK_RANGE,
  GUN_LOCK_RADIUS,
  GUN_RANGE,
  GUN_SPEED,
  ROCKET_BLAST_RADIUS,
  ROCKET_COOLDOWN_MS,
  ROCKET_LOCK_RADIUS,
  ROCKET_RANGE,
  ROCKET_SPEED,
  WeaponType,
  combatState,
} from "./combatState";
import { GROUND_HEIGHT, desertHeightAt, surfaceHeightAt } from "./desertWorld";
import { isSea } from "./coast";
import { worldScale } from "./worldScale";
import { getTakeoffStage, isDialogOpen, isReturning } from "./gamePhase";
import { isHostageEscort } from "./soldiers";
import { MISSION } from "./missionConfig";
import { destroyHelicopter, getHelicopterTargets, isHelicopter } from "./helicopterState";
import { hunting } from "./mission";
import { destroySite, getSiteTargets, isSite, SITE_NAMES } from "./sites";
import { destroyBoat, getBoatTargets, isBoat } from "./boats";
import { banditsActive, decoyMissile, destroyBandit, hurtBandit, getBanditTargets, isBandit } from "./bandits";
import { tipStats } from "./tips";
import { IS_TOUCH, touchInput } from "./touch";
import { CombatEffects } from "./combatEffects";
import { blastSoldier, knockDownSoldier } from "./soldiers";
import { isAerial } from "./viewMode";
import { FIGHTER_SCALE, bayPoint, cannonPoint, fighterFrame } from "./fighterFrame";
import { LAUNCHER_HITS, Launcher, destroyLauncher, getLaunchers } from "./airDefense";
import {
  VEHICLE_SPECS,
  Vehicle,
  destroyVehicle,
  getHostageVehicle,
  getVehicles,
  hostageConvoyNear,
  joltVehicle,
  predictVehicle,
} from "./convoys";
import {
  disposeAudio,
  playBlastSound,
  playBodyFallSound,
  playGunSound,
  playMissileLaunchSound,
  playRocketSound,
  playSeekerSound,
  playShellPopSound,
  setVulcanFiring,
  playVehicleBlastSound,
  setAudioPaused,
  unlockAudio,
} from "./soundEffects";


interface ArmyItem {
  id: string;
  x: number;
  y: number;
  z: number;
  height: number;
  heading: number;
  speed: number;
  run: number;
  rest: number;
}

interface Projectile {
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
  life: number;
  kind: WeaponType;
  target?: ArmyItem;
  traveled: number;
  bright: boolean;
  // Set on aerial rounds, which are drawn as blinking dots.
  blink?: number;
  arc?: MissileArc;
  flight?: FighterMissile;
  // Fired automatically; passes harmlessly through the hostage convoy.
  spare?: boolean;
}

// Launch sequence of a missile dropped from the fighter's weapons bay.
interface FighterMissile {
  age: number;
  lit: boolean;
  launchSpeed: number;
  aim: THREE.Vector3;
  heading: THREE.Vector3;
  trailFrom: THREE.Vector3;
}

// Curved descent used by missiles in the aerial view.
interface MissileArc {
  from: THREE.Vector3;
  control: THREE.Vector3;
  to: THREE.Vector3;
  time: number;
  trail: number;
  // Effect size, matched to the zoom level at launch.
  scale: number;
  lastPuff: THREE.Vector3;
}

const arcPoint = (arc: MissileArc, t: number, out: THREE.Vector3) => {
  const a = (1 - t) * (1 - t);
  const b = 2 * (1 - t) * t;
  const c = t * t;
  return out.set(
    a * arc.from.x + b * arc.control.x + c * arc.to.x,
    a * arc.from.y + b * arc.control.y + c * arc.to.y,
    a * arc.from.z + b * arc.control.z + c * arc.to.z
  );
};

const UP = new THREE.Vector3(0, 1, 0);
const GUN_SPREAD = 0.01;
const MISSILE_ACCEL_TIME = 0.7;
const muzzle = new THREE.Vector3();
const asVehicle = (item: ArmyItem) => ("vehicle" in item ? (item as Vehicle) : null);
// Auto fire spares the hostage convoy and its escorts.
const isProtected = (item: ArmyItem) => ("vehicle" in item ? (item as Vehicle).hostageConvoy : isHostageEscort(item.id));
const asLauncher = (item: ArmyItem) => ("launcher" in item ? (item as Launcher) : null);
const sizeOf = (item: ArmyItem) => ("vehicle" in item ? worldScale().vehicle : "launcher" in item ? 1 : worldScale().soldier);
const armyCenter = (item: ArmyItem) => new THREE.Vector3(item.x, item.y + item.height * 0.5 * sizeOf(item), item.z);
const jitter = (amount: number) => (Math.random() * 2 - 1) * amount;

// The aerial camera sits far above the ground, so shots need much more range.
const AERIAL_RANGE = 12000;
const AERIAL_BURST_DISTANCE = 900;
const AERIAL_BURST_TIME = AERIAL_BURST_DISTANCE / AERIAL_GUN_SPEED;
// How far past the screen edge aerial shots begin, in normalized device coordinates.
const OFFSCREEN = 1.25;
// Treats aerial distances like close ones for effect size and loudness.
const AERIAL_DISTANCE_SCALE = 0.05;
const weaponSpeed = (kind: WeaponType) => {
  if (kind === "rocket") return ROCKET_SPEED;
  return isAerial() ? AERIAL_GUN_SPEED : GUN_SPEED;
};
const weaponRange = (kind: WeaponType) =>
  isAerial() ? AERIAL_RANGE : kind === "rocket" ? ROCKET_RANGE : GUN_RANGE;
const groundAt = (x: number, z: number) => (isAerial() ? desertHeightAt(x, z) : surfaceHeightAt(x, z));
const onWater = (x: number, z: number) => !isAerial() && isSea(x, z);
const perceived = (distance: number) => (isAerial() ? distance * AERIAL_DISTANCE_SCALE : distance);

// Slim air-launched missile with mid-body wings and tail fins, nose along +Y.
const MISSILE_HALF = 1.1;
const missileBodyGeometry = new THREE.CylinderGeometry(0.09, 0.09, MISSILE_HALF * 2, 10);
const missileNoseGeometry = new THREE.ConeGeometry(0.09, 0.45, 10).translate(0, MISSILE_HALF + 0.22, 0);
const missileBandGeometry = new THREE.CylinderGeometry(0.095, 0.095, 0.08, 10).translate(0, 0.7, 0);
const missileWingGeometry = new THREE.BoxGeometry(0.5, 0.3, 0.02).translate(0, 0.05, 0);
const missileFinGeometry = new THREE.BoxGeometry(0.55, 0.25, 0.02).translate(0, -0.95, 0);
const missileBodyMaterial = new THREE.MeshLambertMaterial({ color: "#d5d8da" });
const missileNoseMaterial = new THREE.MeshLambertMaterial({ color: "#f2f2ee" });
const missileBandMaterial = new THREE.MeshLambertMaterial({ color: "#c9a227" });
const missileFinMaterial = new THREE.MeshLambertMaterial({ color: "#8d9296" });

const createRocket = () => {
  const missile = new THREE.Group();
  missile.add(
    new THREE.Mesh(missileBodyGeometry, missileBodyMaterial),
    new THREE.Mesh(missileNoseGeometry, missileNoseMaterial),
    new THREE.Mesh(missileBandGeometry, missileBandMaterial)
  );
  for (const geometry of [missileWingGeometry, missileFinGeometry]) {
    for (const turn of [Math.PI / 4, -Math.PI / 4]) {
      const fin = new THREE.Mesh(geometry, missileFinMaterial);
      fin.rotation.y = turn;
      missile.add(fin);
    }
  }
  return missile;
};

const WeaponSystem = () => {
  const { camera, scene, gl } = useThree();
  const projectiles = useRef<Projectile[]>([]);
  const combatEffects = useRef<CombatEffects | null>(null);
  const shotCount = useRef(0);
  const lastGunShot = useRef(0);
  const triggerDown = useRef(false);
  // Remembers a click too quick to span a frame.
  const clicked = useRef(false);
  const baySide = useRef(1);
  const seekerLock = useRef({ id: "", at: 0 });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      unlockAudio();
      if (event.code === "Space") event.preventDefault();
      if (isDialogOpen()) return;
      if (event.code === "Digit1") combatState.weapon = "gun";
      if (event.code === "Digit2") combatState.weapon = "rocket";
      if (event.code === "KeyA" && !event.repeat && !event.ctrlKey && !event.metaKey) {
        combatState.autoFire = !combatState.autoFire;
      }
    };
    // Left mouse button is the trigger.
    const onMouseDown = (event: MouseEvent) => {
      if (IS_TOUCH || event.button !== 0 || event.target !== gl.domElement || isDialogOpen()) return;
      triggerDown.current = true;
      clicked.current = true;
      combatState.firing = true;
    };
    const release = () => {
      triggerDown.current = false;
      combatState.firing = false;
    };
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 0) release();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    window.addEventListener("blur", release);
    const onVisibilityChange = () => setAudioPaused(document.hidden);

    window.addEventListener("pointerdown", unlockAudio);
    window.addEventListener("pointerup", unlockAudio);
    window.addEventListener("touchend", unlockAudio);
    document.addEventListener("visibilitychange", onVisibilityChange);
    if (navigator.userActivation?.hasBeenActive) unlockAudio();
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("blur", release);
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("pointerup", unlockAudio);
      window.removeEventListener("touchend", unlockAudio);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      disposeAudio();
    };
  }, [gl]);

  useEffect(() => {
    const created = new CombatEffects();
    combatEffects.current = created;
    scene.add(created.group);
    return () => {
      scene.remove(created.group);
      created.dispose();
      combatEffects.current = null;
    };
  }, [scene]);

  const targets = useRef<ArmyItem[]>([]);
  const getArmyItems = () => targets.current;

  const damageArmy = (item: ArmyItem, direction: THREE.Vector3, cannon: boolean) => {
    if (combatState.destroyed.has(item.id)) return;
    const vehicle = asVehicle(item);
    if (vehicle?.hostageConvoy) combatState.hostageFireAt = performance.now();
    const launcher = asLauncher(item);
    const hits = (combatState.damage.get(item.id) ?? 0) + (cannon ? CANNON_DAMAGE : 1);
    const size = sizeOf(item);
    const fxSize = worldScale().effects;
    const scatter = (vehicle ? 10 : launcher ? 5 : 1.5) * size;
    const impact = new THREE.Vector3(
      item.x + jitter(scatter),
      item.y + item.height * size * (0.55 + jitter(0.2)),
      item.z + jitter(scatter)
    );
    const viewDistance = perceived(camera.position.distanceTo(impact));
    if (cannon && (vehicle || launcher)) {
      combatEffects.current?.scaled(impact, fxSize, (fx) => fx.shellBurst(impact, direction, viewDistance, false));
      playShellPopSound(viewDistance);
    } else if (!cannon || Math.random() < 0.5) {
      combatEffects.current?.scaled(impact, fxSize, (fx) => fx.targetImpact(impact, direction, viewDistance));
    }
    // The hostage vehicle holds out long enough for the warning to be heeded.
    const needed = vehicle
      ? vehicle.hostage ? MISSION.hostageHits : VEHICLE_SPECS[vehicle.kind].hits
      : launcher
        ? isSite(item) ? MISSION.siteHits : isBoat(item) ? MISSION.boatHits : isBandit(item) ? MISSION.banditHits : isHelicopter(item) ? MISSION.helicopterHits : LAUNCHER_HITS
        : GUN_HITS_TO_KILL;
    if (hits < needed) {
      combatState.damage.set(item.id, hits);
      if (isBandit(item)) hurtBandit(item);
      if (vehicle) joltVehicle(vehicle, cannon ? 0.06 : 0.12, 0.35);
      return;
    }
    combatState.damage.delete(item.id);
    if (vehicle || launcher) {
      const center = armyCenter(item);
      if (launcher) {
        if (isSite(item)) {
          destroySite(item);
        } else if (isBoat(item)) {
          destroyBoat(item);
        } else if (isBandit(item)) {
          destroyBandit(item);
          combatEffects.current?.airburst(center, 2);
        } else if (isHelicopter(item)) {
          destroyHelicopter();
          combatEffects.current?.airburst(center, 2.5);
        } else {
          destroyLauncher(launcher);
          combatEffects.current?.airburst(center, 1.3 * fxSize);
        }
      } else {
        destroyVehicle(item.id, false);
        combatEffects.current?.scaled(center, fxSize, (fx) => fx.vehicleBlast(center));
      }
      const local = camera.worldToLocal(center);
      playVehicleBlastSound(perceived(local.length()), (local.x / Math.max(local.length(), 1)) * 0.7);
      combatState.shake = Math.max(combatState.shake, 0.4);
      return;
    }
    knockDownSoldier(item.id, direction.x, direction.z);
    const landing = new THREE.Vector3(item.x, item.y, item.z);
    combatEffects.current?.bodyFall(landing, item.height * size, perceived(camera.position.distanceTo(landing)));
    const local = camera.worldToLocal(landing.clone());
    const distance = perceived(local.length());
    playBodyFallSound(distance, (local.x / Math.max(local.length(), 1)) * 0.7);
  };

  const detonate = (position: THREE.Vector3, heading: THREE.Vector3) => {
    const groundY = groundAt(position.x, position.z);
    // A warhead that goes off high in the air makes no crater.
    if (!isAerial() && position.y - groundY > 60) combatEffects.current?.airburst(position.clone(), 1.6);
    else if (onWater(position.x, position.z)) combatEffects.current?.splash(position.clone().setY(groundY), 6);
    else {
      const fxSize = isAerial() ? 1 : 0.75;
      combatEffects.current?.scaled(position, fxSize, (fx) => fx.blast(position, groundY, ROCKET_BLAST_RADIUS));
    }

    const local = camera.worldToLocal(position.clone());
    const distance = perceived(local.length());
    playBlastSound(distance, (local.x / Math.max(local.length(), 1)) * 0.7);
    combatState.shake = Math.max(
      combatState.shake,
      THREE.MathUtils.clamp(1.2 - distance / 900, 0.25, 1)
    );

    // Vehicles just outside the blast, and old wrecks, rock from the shockwave.
    const shockRadius = ROCKET_BLAST_RADIUS * 2;
    for (const vehicle of getVehicles()) {
      const range = armyCenter(vehicle).distanceTo(position);
      if (range >= shockRadius || (range <= ROCKET_BLAST_RADIUS && !vehicle.wrecked)) continue;
      const strength = 0.8 * (1 - range / shockRadius);
      joltVehicle(vehicle, strength, strength);
    }

    for (const item of getArmyItems()) {
      if (combatState.destroyed.has(item.id)) continue;
      const center = armyCenter(item);
      const range = center.distanceTo(position);
      if (range > ROCKET_BLAST_RADIUS) continue;
      combatState.damage.delete(item.id);
      if (asVehicle(item)) {
        destroyVehicle(item.id, true);
        continue;
      }
      const launcher = asLauncher(item);
      if (launcher) {
        if (isSite(item)) destroySite(item);
        else if (isBoat(item)) destroyBoat(item);
        else if (isBandit(item)) destroyBandit(item);
        else if (isHelicopter(item)) destroyHelicopter();
        else destroyLauncher(launcher);
        continue;
      }

      // Throw outward from the blast. A direct hit throws sideways so the
      // body clears the fireball in view of the player.
      let dirX = item.x - position.x;
      let dirZ = item.z - position.z;
      if (Math.hypot(dirX, dirZ) < 5) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const spread = Math.atan2(heading.x, heading.z) + side * (1.5 + jitter(0.35));
        dirX = Math.sin(spread);
        dirZ = Math.cos(spread);
      }
      const length = Math.hypot(dirX, dirZ);
      const closeness = range / ROCKET_BLAST_RADIUS;
      blastSoldier(item.id, dirX / length, dirZ / length, 1 - closeness, closeness * 0.2, () => {
        const landing = new THREE.Vector3(item.x, item.y, item.z);
        const viewDistance = perceived(camera.position.distanceTo(landing));
        combatEffects.current?.bodyFall(landing, item.height * sizeOf(item), viewDistance, 0);
        playBodyFallSound(viewDistance, 0, 0);
      });
    }
  };

  const findArmyHit = (origin: THREE.Vector3, direction: THREE.Vector3, spare = false) => {
    let best: { item: ArmyItem; point: THREE.Vector3; distance: number } | null = null;

    for (const item of getArmyItems()) {
      if (combatState.destroyed.has(item.id) || (spare && isProtected(item))) continue;
      const center = armyCenter(item);
      const toCenter = center.clone().sub(origin);
      const along = toCenter.dot(direction);
      if (along < 0) continue;
      const closest = origin.clone().addScaledVector(direction, along);
      const miss = closest.distanceTo(center);
      // Hit areas shrink less than the models, so small targets stay hittable at speed.
      const radius =
        ((asVehicle(item) ?? asLauncher(item))?.radius ?? Math.max(10, item.height * 0.7)) *
        Math.max(0.7, sizeOf(item));
      if (miss <= radius && (!best || along < best.distance)) {
        best = { item, point: closest, distance: along };
      }
    }

    return best;
  };

  const findCrosshairLock = (weapon: WeaponType, spare = false) => {
    let best: { item: ArmyItem; distance: number } | null = null;
    const rocket = weapon === "rocket";
    // Touch aiming is coarser, so the lock is more forgiving.
    const lockRadius = (rocket ? ROCKET_LOCK_RADIUS : GUN_LOCK_RADIUS) * (IS_TOUCH ? 1.6 : 1);
    const maxRange = weaponRange(weapon);
    const lockRange = isAerial() ? null : FIGHTER_LOCK_RANGE[weapon];

    for (const item of getArmyItems()) {
      if (combatState.destroyed.has(item.id) || (spare && isProtected(item))) continue;
      const projected = armyCenter(item);
      const limit = !lockRange
        ? maxRange
        : isBandit(item) || isBoat(item) || isSite(item)
          ? lockRange.large * 1.6
        : isHelicopter(item)
          ? lockRange.large * 1.5
          : asVehicle(item) || asLauncher(item)
          ? lockRange.large
          : lockRange.infantry;
      if (projected.distanceTo(camera.position) > limit) continue;
      projected.project(camera);
      if (projected.z < -1 || projected.z > 1) continue;
      const distance = Math.hypot(projected.x, projected.y);
      // Fighters are small and fast, so the sight picks them up from further off.
      if (distance <= lockRadius * (isBandit(item) ? 2.2 : isBoat(item) || isSite(item) ? 1.8 : 1) && (!best || distance < best.distance)) {
        best = { item, distance };
      }
    }

    return best;
  };

  // World point seen at screen position (x, y), `depth` units in front of the camera.
  const screenPoint = (x: number, y: number, depth: number) => {
    const e = camera.projectionMatrix.elements;
    return camera.localToWorld(new THREE.Vector3((x * depth) / e[0], (y * depth) / e[5], -depth));
  };

  // Point just beyond the screen edge, going from `target` in screen direction (dx, dy).
  const offscreenPoint = (target: THREE.Vector3, dx: number, dy: number, lift: number, margin = OFFSCREEN) => {
    const depth = -camera.worldToLocal(target.clone()).z;
    const p = target.clone().project(camera);
    const aspect = (camera as THREE.PerspectiveCamera).aspect;
    const sx = dx / aspect;
    const reach = (pos: number, dir: number) =>
      Math.abs(dir) < 1e-6 ? Infinity : Math.max(0, ((dir > 0 ? margin : -margin) - pos) / dir);
    const k = Math.min(reach(p.x, sx), reach(p.y, dy));
    return screenPoint(p.x + sx * k, p.y + dy * k, depth * (1 - lift));
  };

  // One aerial trigger pull releases a loose cluster of slow rounds.
  const fireAerialBurst = (target: THREE.Vector3, spare: boolean) => {
    playGunSound();
    combatState.shake = Math.max(combatState.shake, 0.15);

    // Rounds come in at a slant from beyond the lower left of the view.
    const lift = THREE.MathUtils.clamp(0.1 * ((camera as THREE.PerspectiveCamera).fov / 9), 0.02, 0.3);
    const entry = offscreenPoint(target, -0.35, -0.5, lift);
    const approach = target.clone().sub(entry);
    const reach = approach.length();
    approach.divideScalar(reach);
    // Keep the flight time the same at every zoom level.
    const speed = reach / AERIAL_BURST_TIME;

    const rounds =
      AERIAL_GUN_MIN_ROUNDS +
      Math.floor(Math.random() * (AERIAL_GUN_MAX_ROUNDS - AERIAL_GUN_MIN_ROUNDS + 1));
    for (let i = 0; i < rounds; i++) {
      const angle = Math.random() * Math.PI * 2;
      // The first round stays near the aim point; the rest scatter around it.
      const radius = i === 0 ? Math.random() * 4 : Math.sqrt(Math.random()) * AERIAL_GUN_SPREAD;
      const impact = target.clone();
      impact.x += Math.cos(angle) * radius;
      impact.z += Math.sin(angle) * radius;

      const distance = reach + (Math.random() * AERIAL_GUN_STAGGER * reach) / AERIAL_BURST_DISTANCE;
      const mesh = new THREE.Object3D();
      mesh.position.copy(impact).addScaledVector(approach, -distance);
      projectiles.current.push({
        mesh,
        velocity: approach.clone().multiplyScalar(speed),
        life: distance / speed + 1,
        kind: "gun",
        traveled: 0,
        bright: true,
        blink: Math.random() * Math.PI * 2,
        spare,
      });
    }
  };

  // The missile sweeps in from the upper right and curves down onto its target.
  const launchAerialMissile = (target: THREE.Vector3, locked: ArmyItem | undefined) => {
    playRocketSound();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
    const ahead = new THREE.Vector3().crossVectors(UP, right).normalize();
    // Scale the path with zoom so the approach stays on screen.
    const fov = (camera as THREE.PerspectiveCamera).fov;
    const span = 2 * camera.position.distanceTo(target) * Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const size = THREE.MathUtils.clamp(span, 400, 2800);

    const to = target.clone();
    if (!locked) to.y = desertHeightAt(to.x, to.z);
    const from = to.clone().addScaledVector(right, size * 0.6).addScaledVector(ahead, -size * 0.1);
    from.y += size * 0.5;
    // Push the launch point further out until it sits well outside the view.
    const outward = from.clone().sub(to).normalize();
    const seen = new THREE.Vector3();
    for (let i = 0; i < 200; i++) {
      seen.copy(from).project(camera);
      if (Math.max(Math.abs(seen.x), Math.abs(seen.y)) > 1.35 || from.y > camera.position.y - 1500) break;
      from.addScaledVector(outward, span * 0.05);
    }
    const control = to.clone().addScaledVector(right, size * 0.1).addScaledVector(ahead, size * 0.15);
    control.y += size * 0.35;

    // Seen through a thermal camera, the missile is only a hot point trailing smoke.
    const mesh = new THREE.Object3D();
    mesh.position.copy(from);
    projectiles.current.push({
      mesh,
      velocity: new THREE.Vector3(),
      life: AERIAL_ROCKET_FLIGHT,
      kind: "rocket",
      target: locked,
      traveled: 0,
      bright: true,
      arc: { from, control, to, time: 0, trail: 0, scale: size / 1000, lastPuff: from.clone() },
    });
  };

  const showRocketLock = (shot: Projectile, point: THREE.Vector3, progress: number) => {
    const lock = combatState.rocketLock;
    const depth = -camera.worldToLocal(point.clone()).z;
    if (depth <= 1) return;
    const item = shot.target;
    const vehicle = item ? asVehicle(item) : null;
    const launcher = item ? asLauncher(item) : null;
    const extent = vehicle
      ? vehicle.radius * 2.4 * sizeOf(vehicle)
      : launcher
        ? isHelicopter(launcher) || isBandit(launcher) || isBoat(launcher) || isSite(launcher) ? launcher.radius * 2.5 : 40
        : item
          ? item.height * 2 * sizeOf(item)
          : 90;
    const projected = point.clone().project(camera);
    lock.visible = true;
    lock.x = projected.x;
    lock.y = projected.y;
    lock.size = (extent * camera.projectionMatrix.elements[5] * 0.5) / depth;
    lock.progress = progress;
    lock.id = shot.mesh.id;
    lock.label = vehicle
      ? `${vehicle.parked ? "PARKED " : ""}${vehicle.kind.toUpperCase()}`
      : launcher
        ? isSite(launcher) ? SITE_NAMES[launcher.site] : isBoat(launcher) ? "ATTACK BOAT" : isBandit(launcher) ? "MIG-29" : isHelicopter(launcher) ? "HELICOPTER" : "SAM SITE"
        : item
          ? "INFANTRY"
          : "GRID";
  };

  // Returns true once the missile has landed.
  const updateAerialMissile = (shot: Projectile, arc: MissileArc, delta: number) => {
    if (shot.target && !combatState.destroyed.has(shot.target.id)) arc.to.copy(armyCenter(shot.target));
    arc.time += delta;
    const progress = Math.min(1, arc.time / AERIAL_ROCKET_FLIGHT);
    // Gather speed through the dive.
    const t = progress * (0.55 + 0.45 * progress);
    const start = shot.mesh.position;
    const next = arcPoint(arc, t, new THREE.Vector3());
    const heading = next.clone().sub(start);
    const distance = heading.length();
    if (distance > 1e-4) heading.divideScalar(distance);
    const scale = arc.scale;
    arc.trail += distance;
    const spacing = 6 * scale;
    if (arc.trail >= spacing) {
      combatEffects.current?.missileTrail(arc.lastPuff, next, scale, Math.min(8, Math.ceil(arc.trail / spacing)));
      arc.lastPuff.copy(next);
      arc.trail = 0;
    }
    start.copy(next);
    combatState.missileEta = Math.max(0, AERIAL_ROCKET_FLIGHT - arc.time);

    if (progress >= 1) {
      combatState.missileEta = 0;
      detonate(arc.to.clone(), heading);
      return true;
    }
    combatEffects.current?.missileGlow(start, heading, scale);
    showRocketLock(shot, arc.to, progress);
    return false;
  };

  const fire = (kind: WeaponType, locked: ArmyItem | undefined, spare = false) => {
    const aerial = isAerial();
    const rocket = kind === "rocket";
    const origin = aerial ? camera.position.clone() : rocket ? bayPoint(baySide.current) : cannonPoint();
    const speed = weaponSpeed(kind);
    const range = weaponRange(kind);

    // Aim from the fighter at the point beneath the crosshair.
    const viewDirection = camera.getWorldDirection(new THREE.Vector3());
    let aimDistance = range;
    if (viewDirection.y < -0.01) {
      aimDistance = Math.min(aimDistance, (GROUND_HEIGHT - camera.position.y) / viewDirection.y);
    }
    const target = camera.position.clone().addScaledVector(viewDirection, aimDistance);
    if (
      !spare &&
      (locked
        ? asVehicle(locked)?.hostageConvoy
        : hostageConvoyNear(target.x, target.z, rocket ? ROCKET_BLAST_RADIUS : 50))
    ) {
      combatState.hostageFireAt = performance.now();
    }
    if (locked) {
      target.copy(armyCenter(locked));
      // Lead a fighter by its velocity, and running soldiers by their pace.
      if (!rocket && (isBandit(locked) || isBoat(locked))) {
        target.addScaledVector(locked.velocity, target.distanceTo(origin) / speed);
      } else if (!rocket && locked.rest <= 0) {
        const flight = aerial ? AERIAL_BURST_DISTANCE : target.distanceTo(origin);
        const vehicle = asVehicle(locked);
        if (vehicle) {
          const ahead = predictVehicle(vehicle, (flight + (aerial ? AERIAL_GUN_STAGGER / 2 : 0)) / speed);
          target.x = ahead.x;
          target.z = ahead.z;
        } else {
          const lead = (flight / speed) * locked.speed * locked.run;
          target.x += Math.sin(locked.heading) * lead;
          target.z += Math.cos(locked.heading) * lead;
        }
      }
    }
    if (aerial) {
      if (rocket) launchAerialMissile(target, locked);
      else fireAerialBurst(target, spare);
      return;
    }
    if (rocket) {
      const decoyed = !!locked && isBandit(locked) && decoyMissile(locked, origin);
      launchFighterMissile(origin, target, decoyed ? undefined : locked);
      return;
    }

    const direction = target.sub(origin).normalize();
    combatEffects.current?.muzzleFlash(origin, direction, fighterFrame.velocity);
    direction.x += jitter(GUN_SPREAD);
    direction.y += jitter(GUN_SPREAD);
    direction.z += jitter(GUN_SPREAD);
    direction.normalize();
    combatState.shake = Math.max(combatState.shake, 0.05);
    shotCount.current++;

    // Rounds carry no mesh; they are drawn as tracer streaks.
    const mesh = new THREE.Object3D();
    // Stagger rounds fired in the same frame so the stream looks even.
    const lead = (Math.random() * speed * GUN_FIRE_INTERVAL_MS) / 1000;
    mesh.position.copy(origin).addScaledVector(direction, lead);
    projectiles.current.push({
      mesh,
      velocity: direction.clone().multiplyScalar(speed),
      life: range / speed,
      kind,
      traveled: lead,
      bright: shotCount.current % 2 === 0,
      spare,
    });
  };

  // The missile drops out of the bay, then lights its motor and accelerates away.
  const launchFighterMissile = (origin: THREE.Vector3, target: THREE.Vector3, locked: ArmyItem | undefined) => {
    baySide.current *= -1;
    playMissileLaunchSound();
    const heading = new THREE.Vector3(0, 0, 1).transformDirection(fighterFrame.matrix);
    const mesh = createRocket();
    mesh.scale.setScalar(FIGHTER_SCALE * 0.8);
    mesh.position.copy(origin);
    mesh.quaternion.setFromUnitVectors(UP, heading);
    scene.add(mesh);
    const velocity = fighterFrame.velocity.clone();
    velocity.y -= 14 * FIGHTER_SCALE;
    projectiles.current.push({
      mesh,
      velocity,
      // Extra time covers the drop and the run up to speed.
      life: (ROCKET_RANGE * 1.15) / ROCKET_SPEED + MISSILE_DROP_TIME + MISSILE_ACCEL_TIME,
      kind: "rocket",
      target: locked,
      traveled: 0,
      bright: true,
      flight: {
        age: 0,
        lit: false,
        launchSpeed: fighterFrame.velocity.length() + 80,
        aim: target.clone(), heading, trailFrom: origin.clone() },
    });
  };

  const steerFighterMissile = (shot: Projectile, flight: FighterMissile, delta: number) => {
    const position = shot.mesh.position;
    flight.age += delta;
    const tracked = shot.target && !combatState.destroyed.has(shot.target.id) ? shot.target : undefined;
    if (tracked) {
      flight.aim.copy(armyCenter(tracked));
      const remaining = flight.aim.distanceTo(position);
      showRocketLock(shot, flight.aim, shot.traveled / Math.max(1, shot.traveled + remaining));
    }
    if (flight.age < MISSILE_DROP_TIME) {
      shot.velocity.y -= 20 * delta;
      return;
    }
    if (!flight.lit) {
      flight.lit = true;
      flight.trailFrom.copy(position);
      combatEffects.current?.missileIgnition(position, flight.heading, fighterFrame.velocity);
      combatState.shake = Math.max(combatState.shake, 0.15);
    }
    const burn = flight.age - MISSILE_DROP_TIME;
    const desired = flight.aim.clone().sub(position);
    const remaining = desired.length();
    // Loft slightly after launch, then dive onto the target.
    desired.y += Math.min(40, remaining * 0.08) * Math.max(0, 1 - burn / 1.2) * Math.min(1, burn * 4);
    desired.normalize();
    // Unguided shots hold their course once they pass the aim point.
    if (tracked || desired.dot(flight.heading) > 0 || burn < 1) {
      // Turn harder as the target nears so the missile always connects.
      const rate = 5 + burn * 10 + (remaining < 200 ? 25 : 0);
      flight.heading.lerp(desired, 1 - Math.exp(-rate * delta)).normalize();
    }
    const ramp = Math.min(1, burn / MISSILE_ACCEL_TIME);
    const speed = THREE.MathUtils.lerp(flight.launchSpeed, ROCKET_SPEED, ramp * ramp * (3 - 2 * ramp));
    shot.velocity.copy(flight.heading).multiplyScalar(speed);
    shot.mesh.quaternion.setFromUnitVectors(UP, flight.heading);
  };

  useFrame((_, delta) => {
    const now = performance.now();
    combatState.gunFill = 1;
    const rocketRemaining = Math.max(0, combatState.rocketReadyAt - now);
    combatState.rocketFill = 1 - rocketRemaining / ROCKET_COOLDOWN_MS;

    const armyMesh = scene.getObjectByName("army-instances") as THREE.InstancedMesh | undefined;
    const army = (armyMesh?.userData.items ?? []) as ArmyItem[];
    const vehicles = getVehicles();
    // During the final hunt only the enemy fighters, then the helicopter, can be targeted.
    targets.current = hunting()
      ? banditsActive() ? getBanditTargets() : getHelicopterTargets()
      : army.concat(vehicles, getLaunchers(), getBoatTargets(), getSiteTargets());

    const weapon = combatState.weapon;
    // Weapons stay live on the way home; only the end of the flight makes them safe.
    const safe = getTakeoffStage() === "ended";
    const auto = combatState.autoFire;
    const aimed = safe ? null : findCrosshairLock(weapon, auto && weapon === "gun");
    combatState.locked = !!aimed;
    combatState.lockedId = aimed?.item.id ?? "";
    combatState.lockedRange = aimed ? armyCenter(aimed.item).distanceTo(camera.position) : 0;

    if (IS_TOUCH) {
      triggerDown.current = touchInput.fire;
      clicked.current = touchInput.firePressed;
      touchInput.firePressed = false;
      combatState.firing = touchInput.fire;
    }
    // Auto mode drives the gun on its own, whichever weapon is selected.
    if (isDialogOpen() || safe) {
      triggerDown.current = false;
      clicked.current = false;
      combatState.firing = false;
    }
    const trigger = triggerDown.current || clicked.current;
    clicked.current = false;
    const gunTrigger = !safe && ((auto && !isDialogOpen()) || (weapon === "gun" && trigger));
    const aerial = isAerial();
    setVulcanFiring(gunTrigger && !aerial);
    tipStats.gunFiring = gunTrigger;
    if (gunTrigger) {
      const gunInterval = aerial ? AERIAL_GUN_INTERVAL_MS : GUN_FIRE_INTERVAL_MS;
      if (now - lastGunShot.current >= gunInterval) {
        const gunTarget = weapon === "gun" ? aimed : findCrosshairLock("gun", true);
        if (aerial) {
          lastGunShot.current = now;
          fire("gun", gunTarget?.item, auto);
        } else {
          // Keep the cannon's rate steady even when frames are slower than its interval.
          if (now - lastGunShot.current > gunInterval * 4) lastGunShot.current = now - gunInterval;
          while (now - lastGunShot.current >= gunInterval) {
            lastGunShot.current += gunInterval;
            fire("gun", gunTarget?.item, auto);
          }
        }
      }
    }

    const seeker = seekerLock.current;
    if (!aerial && weapon === "rocket" && aimed && now >= combatState.rocketReadyAt) {
      if (aimed.item.id !== seeker.id && now - seeker.at > 800) {
        playSeekerSound();
        seeker.at = now;
      }
      seeker.id = aimed.item.id;
    } else if (now - seeker.at > 1500) {
      seeker.id = "";
    }
    if (weapon === "rocket" && trigger && now >= combatState.rocketReadyAt) {
      combatState.rocketReadyAt = now + ROCKET_COOLDOWN_MS;
      combatState.rocketFill = 0;
      tipStats.missiles++;
      fire("rocket", aimed?.item);
    }

    combatState.rocketLock.visible = false;
    for (let i = projectiles.current.length - 1; i >= 0; i--) {
      const shot = projectiles.current[i];
      if (shot.arc) {
        if (updateAerialMissile(shot, shot.arc, delta)) projectiles.current.splice(i, 1);
        continue;
      }
      const start = shot.mesh.position;
      const rocket = shot.kind === "rocket";

      const flight = shot.flight;
      const cannon = shot.blink === undefined;
      if (flight) steerFighterMissile(shot, flight, delta);

      const next = start.clone().addScaledVector(shot.velocity, delta);
      const travel = next.clone().sub(start);
      const distance = travel.length();
      const direction = travel.normalize();
      const hit = flight && !flight.lit ? null : findArmyHit(start, direction, shot.spare);

      if (hit && hit.distance <= distance + 2) {
        if (rocket) detonate(armyCenter(hit.item), direction);
        else damageArmy(hit.item, direction, cannon);
        scene.remove(shot.mesh);
        projectiles.current.splice(i, 1);
        continue;
      }

      shot.traveled += distance;
      if (flight?.lit) {
        const viewDistance = camera.position.distanceTo(next);
        const nozzle = next.clone().addScaledVector(direction, -MISSILE_HALF * FIGHTER_SCALE * 0.8);
        if (flight.trailFrom.distanceTo(nozzle) > Math.max(3, viewDistance / 50)) {
          combatEffects.current?.rocketTrail(flight.trailFrom, nozzle, viewDistance);
          flight.trailFrom.copy(nozzle);
        }
        combatEffects.current?.rocketPlume(nozzle, direction, viewDistance);
      }
      start.copy(next);
      shot.life -= delta;
      const groundY = groundAt(start.x, start.z);
      const grounded = start.y < groundY;
      if (!rocket && !grounded) {
        if (shot.blink !== undefined) combatEffects.current?.bulletDot(start, shot.blink, shot.traveled);
        else combatEffects.current?.tracer(start, direction, shot.traveled, shot.bright);
      }
      if (shot.life <= 0 || grounded) {
        if (grounded) {
          // Back up along the path to where it crossed the ground.
          if (direction.y < 0) {
            start.addScaledVector(direction, -Math.min(distance, (groundY - start.y) / -direction.y));
          }
          start.y = groundAt(start.x, start.z);
        }
        if (rocket) detonate(start.clone(), direction);
        else if (grounded) {
          const viewDistance = perceived(camera.position.distanceTo(start));
          if (cannon && onWater(start.x, start.z)) {
            if (Math.random() < 0.5) {
              combatEffects.current?.splash(start, THREE.MathUtils.clamp(viewDistance / 300, 1, 2.5));
            }
          } else if (cannon) {
            const at = start.clone();
            combatEffects.current?.scaled(at, worldScale().effects, (fx) => fx.shellBurst(at, direction, viewDistance, true));
            playShellPopSound(viewDistance);
          } else {
            combatEffects.current?.groundImpact(start.clone(), direction, viewDistance);
          }
        }
        scene.remove(shot.mesh);
        projectiles.current.splice(i, 1);
      }
    }

    const hostage = getHostageVehicle();
    const marker = combatState.hostageMarker;
    marker.visible = !!hostage && !isReturning() && !hunting();
    if (hostage) {
      const local = camera.worldToLocal(armyCenter(hostage));
      if (local.z > -1) {
        // Behind the camera: point toward the side it's on.
        marker.x = local.x < 0 ? -2 : 2;
        marker.y = -0.3;
      } else {
        const projected = armyCenter(hostage).project(camera);
        marker.x = projected.x;
        marker.y = projected.y;
      }
      marker.lost = hostage.wrecked;
    }

    cannonPoint(muzzle);
    combatEffects.current?.setMuzzlePosition(muzzle.x, muzzle.y, muzzle.z);
    combatEffects.current?.update(delta, camera, gl.domElement.height);
  });

  return null;
};

export default WeaponSystem;
