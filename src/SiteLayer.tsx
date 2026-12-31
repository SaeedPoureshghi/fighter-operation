import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CombatEffects } from "./combatEffects";
import { desertHeightAt } from "./desertWorld";
import { playVehicleBlastSound } from "./soundEffects";
import { Site, SiteKind, getSites } from "./sites";

const material = (color: string) => new THREE.MeshLambertMaterial({ color });
const box = new THREE.BoxGeometry(1, 1, 1);
const drum = new THREE.CylinderGeometry(1, 1, 1, 20);
const dome = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
const dish = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 4.6);

const createModel = (kind: SiteKind) => {
  const concrete = material("#9b9484");
  const sand = material("#b08a5b");
  const olive = material("#55603a");
  const white = material("#d9d6cc");
  white.side = THREE.DoubleSide;
  const rust = material("#8a4a32");
  const dark = material("#3b3a36");
  const root = new THREE.Group();
  // Each part stands on `y`, with the given size.
  const add = (
    geometry: THREE.BufferGeometry,
    paint: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    parent: THREE.Object3D = root
  ) => {
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.position.set(x, y + (geometry === dome || geometry === dish ? 0 : sy / 2), z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  // Concrete pad, sunk so it meets uneven ground.
  add(drum, concrete, 0, -5, 0, 62, 6, 62);
  let spinner: THREE.Object3D | null = null;

  if (kind === "radar") {
    add(box, concrete, 0, 1, 0, 20, 14, 20);
    add(drum, dark, 0, 15, 0, 3.5, 16, 3.5);
    spinner = new THREE.Group();
    spinner.position.y = 33;
    root.add(spinner);
    const bowl = add(dish, white, 0, 0, 0, 24, 24, 24, spinner);
    // The bowl opens forward and a little upward.
    bowl.rotation.x = -Math.PI / 2 + 0.3;
    bowl.position.set(0, 2, 15);
    add(box, dark, 0, -3, 2, 6, 6, 10, spinner);
    // Feed arm and horn in front of the bowl.
    add(box, dark, 0, 1, 14, 1.2, 1.2, 22, spinner);
    add(box, rust, 0, 0, 26, 3.5, 3.5, 3.5, spinner);
    add(box, olive, 30, 1, 16, 16, 9, 24);
    add(dome, white, -30, 1, -12, 14, 14, 14);
  } else if (kind === "fuel") {
    for (const [x, z] of [[-24, -18], [22, -14], [-4, 26]]) {
      add(drum, white, x, 1, z, 17, 22, 17);
      add(drum, rust, x, 23, z, 17.6, 2, 17.6);
      add(drum, rust, x, 10, z, 17.4, 2.5, 17.4);
    }
    add(box, dark, 0, 2, -2, 50, 2.5, 2.5);
    add(box, olive, 34, 1, 26, 10, 9, 22);
    add(drum, dark, -42, 1, 20, 2, 40, 2);
  } else if (kind === "ammo") {
    for (const x of [-26, 4]) {
      add(box, olive, x, 1, -20, 22, 9, 30);
      add(drum, olive, x, 1, -20, 11, 13, 15);
    }
    for (let i = 0; i < 12; i++) {
      const x = -30 + (i % 4) * 13;
      const z = 8 + Math.floor(i / 4) * 12;
      add(box, i % 3 ? sand : olive, x, 1, z, 9, 7, 9);
      if (i % 2 === 0) add(box, sand, x, 8, z, 7, 5, 7);
    }
    for (const [x, z, w, d] of [[0, -44, 86, 3], [0, 44, 86, 3], [-43, 0, 3, 88], [43, -18, 3, 52]]) {
      add(box, sand, x, 0, z, w, 8, d);
    }
  } else {
    add(box, sand, -6, 1, 0, 50, 15, 28);
    add(box, sand, -16, 16, 0, 28, 11, 24);
    add(box, dark, -6, 8, 14.2, 44, 3, 0.6);
    add(box, concrete, -6, 16, 0, 52, 1.5, 30);
    add(drum, dark, 28, 1, -14, 1.4, 56, 1.4);
    for (const y of [34, 44, 52]) add(box, dark, 28, y, -14, 14, 0.9, 0.9);
    add(box, rust, 28, 57, -14, 3, 3, 3);
    add(drum, dark, -16, 27, -6, 0.8, 8, 0.8);
    add(dish, white, -16, 30, 0, 8, 8, 8).rotation.x = -0.9;
    add(box, olive, 26, 1, 20, 20, 8, 12);
  }
  return { root, spinner, paints: [concrete, sand, olive, white, rust, dark] };
};

const point = new THREE.Vector3();

interface Model {
  site: Site;
  root: THREE.Group;
  spinner: THREE.Object3D | null;
  paints: THREE.MeshLambertMaterial[];
  sinceHit: number;
  blasts: number;
}

const SiteLayer = () => {
  const fx = useMemo(() => new CombatEffects(), []);
  const models = useRef<Model[]>();
  if (!models.current) {
    models.current = getSites().map((site) => {
      site.y = desertHeightAt(site.x, site.z);
      const model = { site, ...createModel(site.site), sinceHit: -1, blasts: 0 };
      model.root.position.set(site.x, site.y, site.z);
      return model;
    });
  }
  useEffect(() => () => fx.dispose(), [fx]);

  useFrame(({ camera, gl }, delta) => {
    const dt = Math.min(delta, 0.05);
    for (const m of models.current!) {
      const { site } = m;
      if (!site.destroyed) {
        if (m.spinner) m.spinner.rotation.y += dt * 1.2;
        continue;
      }
      if (m.sinceHit < 0) {
        m.sinceHit = 0;
        for (const paint of m.paints) paint.color.multiplyScalar(0.22);
      }
      m.sinceHit += dt;
      site.wreckTime += dt;
      // The structure collapses while the stores inside keep going off.
      const sag = Math.max(0.35, 1 - m.sinceHit * 0.5);
      m.root.scale.set(1, sag, 1);
      if (m.blasts < 6 && m.sinceHit >= m.blasts * 0.35) {
        point.set(site.x + (Math.random() - 0.5) * 60, site.y + 8 + Math.random() * 14, site.z + (Math.random() - 0.5) * 60);
        fx.airburst(point.clone(), m.blasts ? 1.4 : 3);
        if (m.blasts % 2 === 0) playVehicleBlastSound(point.distanceTo(camera.position) * 0.2, 0);
        m.blasts++;
      }
      site.smokeTimer -= dt;
      if (site.smokeTimer <= 0 && site.wreckTime < 90) {
        site.smokeTimer = 0.09;
        fx.launcherFire(point.set(site.x, site.y + 8, site.z), site.wreckTime, 2.6);
      }
    }
    fx.update(dt, camera, gl.domElement.height);
  });

  return (
    <>
      <primitive object={fx.group} />
      {models.current.map((m) => (
        <primitive key={m.site.id} object={m.root} />
      ))}
    </>
  );
};

export default SiteLayer;
