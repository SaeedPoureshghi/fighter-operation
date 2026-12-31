import { BuildingPlot, generateChunkPlots, worldToChunk } from "./desertWorld";
import { BEACH_WIDTH, LAND_LIMIT, coastX, inland } from "./coast";
import { HELIBASE, HOSTAGE_ROAD, LOOP_ROAD, Road, ZONE, nearRoad } from "./roads";
import { rocksInRow } from "./rockLayout";
import { chunkHasLauncher, getLaunchers } from "./airDefense";
import { SITE_NAMES, getSiteTargets } from "./sites";
import { getEscorts, getSquadMembers } from "./soldiers";
import { VEHICLE_SPECS, getConvoys, predictVehicle } from "./convoys";
import { combatState } from "./combatState";
import { inCombat } from "./gamePhase";
import { returnGuide } from "./returnGuide";
import { MapView } from "./mapTerrain";
import { hunting } from "./mission";
import { AIRBASE, BASE_BOUNDS, RUNWAY, distanceToAirbase } from "./airbaseLayout";
import type { DronePose } from "./WorldMap";

export type LayerId = "convoys" | "infantry" | "sams" | "buildings" | "grid";
export type Layers = Record<LayerId, boolean>;

export const COLORS = {
  player: "#ffe14a",
  convoy: "#ff8a3d",
  hostage: "#4cc3ff",
  infantry: "#f4f1e8",
  sam: "#ff3b30",
  building: "#5a4330",
  rock: "#8c7560",
  route: "#3dff7a",
  airbase: "#7dffa8",
};

// Same scale the flight HUD uses for distances.
const UNITS_PER_KM = 2000;
export const formatDistance = (units: number) => {
  const km = units / UNITS_PER_KM;
  return km < 1 ? `${Math.round(km * 100) * 10} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`;
};
// Compass heading from one point to another, matching the HUD.
export const bearingTo = (from: { x: number; z: number }, to: { x: number; z: number }) => {
  const deg = (Math.atan2(-(to.x - from.x), to.z - from.z) * 180) / Math.PI;
  return String(Math.round((deg + 360) % 360) % 360).padStart(3, "0");
};

export const terrainName = (x: number, z: number, coastal: boolean) => {
  if (distanceToAirbase(x, z) === 0) return "Airbase";
  if (coastal) {
    const d = inland(x, z);
    if (d < 0) return "Sea";
    if (d < BEACH_WIDTH) return "Beach";
  }
  return nearRoad(x, z, 40) ? "Road" : "Desert";
};

interface ChunkInfo {
  buildings: BuildingPlot[];
  squads: Map<string, BuildingPlot[]>;
  launcher?: BuildingPlot;
}
const chunkCache = new Map<string, ChunkInfo>();

const chunkInfo = (cx: number, cz: number, coastal: boolean) => {
  const key = `${coastal ? 1 : 0}:${cx}:${cz}`;
  let info = chunkCache.get(key);
  if (!info) {
    const plots = generateChunkPlots(cx, cz).filter((p) => !coastal || inland(p.x, p.z) > LAND_LIMIT + 100);
    const buildings = plots.filter((p) => p.kind === "building" && !nearRoad(p.x, p.z, p.height + 120));
    const squads = new Map<string, BuildingPlot[]>();
    for (const p of plots) {
      if (p.kind !== "army") continue;
      const id = p.id.slice(0, p.id.lastIndexOf(":"));
      squads.set(id, [...(squads.get(id) ?? []), p]);
    }
    info = {
      buildings,
      squads,
      launcher: buildings[0] && chunkHasLauncher(cx, cz) ? buildings[0] : undefined,
    };
    if (chunkCache.size > 8000) chunkCache.clear();
    chunkCache.set(key, info);
  }
  return info;
};

export interface MapTarget {
  sx: number;
  sy: number;
  x: number;
  z: number;
  title: string;
  detail: string;
  color: string;
}

// Lead vehicle of every convoy still moving.
export const convoyLeads = () =>
  getConvoys().flatMap((c) => {
    const alive = c.vehicles.filter((v) => !v.wrecked);
    if (!alive.length) return [];
    const hostage = alive.find((v) => v.hostage);
    return [{ convoy: c, lead: alive[0], anchor: hostage ?? alive[0], alive: alive.length, hostage: !!hostage }];
  });

const FONT = '"Bahnschrift", "Segoe UI", sans-serif';

const label = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color = "#fff", size = 12) => {
  ctx.font = `600 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "rgba(10,12,14,0.85)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
};

const NICE_KM = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20];
// A round distance that spans roughly `pixels` on screen.
export const niceStep = (scale: number, pixels: number) => {
  const km = NICE_KM.find((k) => (k * UNITS_PER_KM) / scale >= pixels) ?? NICE_KM[NICE_KM.length - 1];
  return km * UNITS_PER_KM;
};

const columnName = (i: number) => {
  const n = ((i % 26) + 26) % 26;
  return String.fromCharCode(65 + n);
};

export const drawOverlay = (
  ctx: CanvasRenderingContext2D,
  view: MapView,
  w: number,
  h: number,
  pose: DronePose,
  coastal: boolean,
  layers: Layers,
  time: number
) => {
  const targets: MapTarget[] = [];
  const k = 1 / view.scale;
  const sx = (x: number) => w / 2 - (x - view.x) * k;
  const sy = (z: number) => h / 2 - (z - view.z) * k;
  const minX = view.x - (w / 2) * view.scale;
  const maxX = view.x + (w / 2) * view.scale;
  const minZ = view.z - (h / 2) * view.scale;
  const maxZ = view.z + (h / 2) * view.scale;
  const visible = (x: number, y: number, m = 20) => x > -m && y > -m && x < w + m && y < h + m;
  const combat = inCombat();
  ctx.clearRect(0, 0, w, h);

  // Rocks along the coast.
  if (coastal && minX < -1500 && maxX > -4200) {
    for (let row = worldToChunk(minZ) - 1; row <= worldToChunk(maxZ) + 1; row++) {
      for (const r of rocksInRow(row)) {
        const rad = r.radius * k;
        if (rad < 0.8) continue;
        const x = sx(r.x);
        const y = sy(r.z);
        if (!visible(x, y, rad + 10)) continue;
        const rr = Math.max(rad, 1.5);
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath();
        ctx.arc(x + rr * 0.35, y + rr * 0.35, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = COLORS.rock;
        ctx.strokeStyle = r.x < coastX(r.z) ? "rgba(255,255,255,0.55)" : "rgba(60,45,30,0.6)";
        ctx.lineWidth = Math.max(0.8, rr * 0.15);
        ctx.beginPath();
        ctx.arc(x, y, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (rr > 4) {
          ctx.fillStyle = "rgba(255,240,220,0.25)";
          ctx.beginPath();
          ctx.arc(x - rr * 0.25, y - rr * 0.25, rr * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Roads and the combat zone.
  const trace = (road: Road) => {
    ctx.beginPath();
    road.points.forEach((p, i) => {
      if (i % 3 && i !== road.points.length - 1) return;
      if (i) ctx.lineTo(sx(p.x), sy(p.z));
      else ctx.moveTo(sx(p.x), sy(p.z));
    });
  };
  const roadW = Math.max(2, 50 * k);
  ctx.lineJoin = "round";
  for (const road of [LOOP_ROAD, HOSTAGE_ROAD]) {
    trace(road);
    ctx.strokeStyle = "rgba(90,70,50,0.7)";
    ctx.lineWidth = roadW + 2.5;
    ctx.stroke();
    ctx.strokeStyle = "#eddbb8";
    ctx.lineWidth = roadW;
    ctx.stroke();
  }
  if (combat) {
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = "rgba(255,90,60,0.8)";
    ctx.fillStyle = "rgba(255,90,60,0.07)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx(ZONE.x), sy(ZONE.z), (ZONE.rx + ZONE.margin) * k, (ZONE.rz + ZONE.margin) * k, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    trace(HOSTAGE_ROAD);
    ctx.strokeStyle = COLORS.hostage;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.restore();
    label(ctx, "COMBAT ZONE", sx(ZONE.x), sy(ZONE.z + ZONE.rz + ZONE.margin) - 12, "#ff8a70");
  }
  const hx = sx(HELIBASE.x);
  const hy = sy(HELIBASE.z);
  if (visible(hx, hy, 60)) {
    const r = Math.max(10, 120 * k);
    ctx.fillStyle = "#33363a";
    ctx.strokeStyle = "#e8c040";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    label(ctx, "H", hx, hy + 1, "#fff", Math.max(12, r));
    const hunt = hunting();
    const tint = hunt ? COLORS.sam : COLORS.hostage;
    label(ctx, hunt ? "TARGET: HELICOPTER" : "EXTRACTION", hx, hy - r - 12, tint);
    targets.push({ sx: hx, sy: hy, x: HELIBASE.x, z: HELIBASE.z, title: "Helicopter base", detail: hunt ? "Destroy the helicopter" : "Hostage extraction point", color: tint });
  }

  // Grid with sector labels.
  if (layers.grid) {
    const step = niceStep(view.scale, 110);
    ctx.strokeStyle = "rgba(20,20,20,0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = Math.floor(minX / step); i <= Math.ceil(maxX / step); i++) {
      const x = Math.round(sx(i * step)) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let i = Math.floor(minZ / step); i <= Math.ceil(maxZ / step); i++) {
      const y = Math.round(sy(i * step)) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.font = `600 10px ${FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    for (let i = Math.floor(minX / step); i <= Math.ceil(maxX / step); i++) {
      for (let j = Math.floor(minZ / step); j <= Math.ceil(maxZ / step); j++) {
        ctx.fillText(`${columnName(-i)}${(((-j % 99) + 99) % 99) + 1}`, sx((i + 1) * step) + 4, sy((j + 1) * step) + 4);
      }
    }
  }

  // Region names.
  if (coastal) {
    const z = view.z + h * 0.18 * view.scale;
    const shore = coastX(z);
    const seaX = Math.min(shore - Math.max(1800, 160 * view.scale), maxX - 120 * view.scale);
    if (sx(seaX) < w - 60) label(ctx, "S E A", sx(seaX), sy(z), "rgba(210,235,255,0.8)", 18);
    const landX = Math.max(shore + Math.max(2600, 200 * view.scale), minX + 120 * view.scale);
    if (sx(landX) > 60 && view.scale > 6) label(ctx, "D E S E R T", sx(landX), sy(z), "rgba(255,240,215,0.8)", 18);
  }

  // Settlements, squads and launchers across the whole visible area.
  const activeLaunchers = new Map(getLaunchers().map((l) => [l.id, l]));
  const far = view.scale > 22;
  const sams: { x: number; z: number }[] = [];
  const squads: { x: number; z: number; n: number }[] = [];
  const bSize = Math.max(far ? 2 : 3, 40 * k);
  ctx.fillStyle = COLORS.building;
  ctx.strokeStyle = "rgba(255,235,200,0.5)";
  ctx.lineWidth = 1;
  for (let cx = worldToChunk(minX) - 1; cx <= worldToChunk(maxX) + 1; cx++) {
    for (let cz = worldToChunk(minZ) - 1; cz <= worldToChunk(maxZ) + 1; cz++) {
      const info = chunkInfo(cx, cz, coastal);
      if (layers.buildings) {
        for (const b of info.buildings) {
          const x = sx(b.x);
          const y = sy(b.z);
          if (!visible(x, y)) continue;
          ctx.fillRect(x - bSize / 2, y - bSize / 2, bSize, bSize);
          if (bSize > 5) ctx.strokeRect(x - bSize / 2, y - bSize / 2, bSize, bSize);
          if (far) break;
        }
      }
      if (!combat) continue;
      if (layers.sams && info.launcher && !combatState.destroyed.has(`launcher:${info.launcher.id}`)) {
        sams.push(activeLaunchers.get(`launcher:${info.launcher.id}`) ?? info.launcher);
      }
      if (layers.infantry) for (const [id, squad] of info.squads) {
        const members: { id: string; x: number; z: number }[] = getSquadMembers(id) ?? squad;
        const alive = members.filter((s) => !combatState.destroyed.has(s.id));
        if (alive.length) {
          squads.push({
            x: alive.reduce((a, s) => a + s.x, 0) / alive.length,
            z: alive.reduce((a, s) => a + s.z, 0) / alive.length,
            n: alive.length,
          });
        }
      }
    }
  }
  if (combat && layers.infantry) {
    const groups = new Map<number, { x: number; z: number; n: number }>();
    for (const s of getEscorts()) {
      if (combatState.destroyed.has(s.id) || !s.escort) continue;
      const g = groups.get(s.escort.id) ?? { x: 0, z: 0, n: 0 };
      g.x += s.x;
      g.z += s.z;
      g.n++;
      groups.set(s.escort.id, g);
    }
    groups.forEach((g) => squads.push({ x: g.x / g.n, z: g.z / g.n, n: g.n }));
  }

  for (const s of squads) {
    const x = sx(s.x);
    const y = sy(s.z);
    if (!visible(x, y)) continue;
    const r = far ? 2.5 : 4.5;
    ctx.fillStyle = COLORS.infantry;
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (!far) targets.push({ sx: x, sy: y, x: s.x, z: s.z, title: "Infantry squad", detail: `${s.n} soldiers`, color: COLORS.infantry });
  }
  if (combat) for (const s of getSiteTargets()) {
    const x = sx(s.x);
    const y = sy(s.z);
    if (!visible(x, y)) continue;
    const r = far ? 5 : 8;
    ctx.fillStyle = COLORS.sam;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    label(ctx, SITE_NAMES[s.site], x, y - r - 10, "#fff");
    targets.push({ sx: x, sy: y, x: s.x, z: s.z, title: SITE_NAMES[s.site], detail: "Destroy this site", color: COLORS.sam });
  }
  for (const s of sams) {
    const x = sx(s.x);
    const y = sy(s.z);
    if (!visible(x, y)) continue;
    const r = far ? 4 : 7;
    ctx.fillStyle = COLORS.sam;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = far ? 1 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y + r * 0.8);
    ctx.lineTo(x - r, y + r * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!far) targets.push({ sx: x, sy: y, x: s.x, z: s.z, title: "Missile launcher", detail: "Rooftop SAM site", color: COLORS.sam });
  }

  // Airbase.
  const ax = sx(AIRBASE.x);
  const ay = sy(AIRBASE.z);
  const area = (x0: number, z0: number, x1: number, z1: number) =>
    [ax - x1 * k, ay - z1 * k, (x1 - x0) * k, (z1 - z0) * k] as [number, number, number, number];
  if (visible(ax, ay, 700 * k + 40)) {
    ctx.fillStyle = "rgba(60,70,50,0.25)";
    ctx.fillRect(...area(BASE_BOUNDS.minX, BASE_BOUNDS.minZ, BASE_BOUNDS.maxX, BASE_BOUNDS.maxZ));
    ctx.strokeStyle = COLORS.airbase;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(...area(BASE_BOUNDS.minX, BASE_BOUNDS.minZ, BASE_BOUNDS.maxX, BASE_BOUNDS.maxZ));
    ctx.setLineDash([]);
    ctx.fillStyle = "#8d8a82";
    ctx.fillRect(...area(80, -565, 106, 565));
    ctx.fillRect(...area(106, -500, 240, 200));
    ctx.fillStyle = "#2c2d30";
    const rw = Math.max(4, RUNWAY.width * k);
    ctx.fillRect(ax - rw / 2, ay - (RUNWAY.length / 2) * k, rw, RUNWAY.length * k);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(ax, ay - (RUNWAY.length / 2) * k);
    ctx.lineTo(ax, ay + (RUNWAY.length / 2) * k);
    ctx.stroke();
    ctx.setLineDash([]);
    label(ctx, "AIRBASE", ax, ay - (RUNWAY.length / 2) * k - 14, COLORS.airbase);
    targets.push({ sx: ax, sy: ay, x: AIRBASE.x, z: AIRBASE.z, title: "Airbase", detail: "Home base · Runway 36", color: COLORS.airbase });
  }

  const px = sx(pose.x);
  const py = sy(pose.z);

  if (coastal && returnGuide.active) {
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -time * 20;
    ctx.strokeStyle = COLORS.route;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(sx(returnGuide.x), sy(returnGuide.z));
    ctx.stroke();
    ctx.restore();
  }

  if (layers.convoys) {
    // Wrecks.
    ctx.strokeStyle = "rgba(20,20,20,0.7)";
    ctx.lineWidth = 1.5;
    for (const c of getConvoys()) {
      for (const v of c.vehicles) {
        if (!v.wrecked) continue;
        const x = sx(v.x);
        const y = sy(v.z);
        ctx.beginPath();
        ctx.moveTo(x - 3, y - 3);
        ctx.lineTo(x + 3, y + 3);
        ctx.moveTo(x + 3, y - 3);
        ctx.lineTo(x - 3, y + 3);
        ctx.stroke();
      }
    }
    for (const { convoy, lead, anchor, alive, hostage } of convoyLeads()) {
      const color = hostage ? COLORS.hostage : COLORS.convoy;
      // Route ahead.
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx(lead.x), sy(lead.z));
      const reach = Math.max(900, 60 * view.scale);
      for (let d = 100; d <= reach; d += Math.max(100, reach / 20)) {
        if (!lead.road.closed && lead.along + d > lead.road.length) break;
        const p = predictVehicle({ ...lead, speed: 1 }, d);
        ctx.lineTo(sx(p.x), sy(p.z));
      }
      ctx.stroke();
      ctx.restore();

      for (const v of convoy.vehicles) {
        if (v.wrecked) continue;
        const len = Math.max(7, VEHICLE_SPECS[v.kind].length * k);
        const wid = Math.max(5, 28 * k);
        ctx.save();
        ctx.translate(sx(v.x), sy(v.z));
        ctx.rotate(-v.heading);
        ctx.fillStyle = color;
        ctx.strokeStyle = "#111";
        ctx.lineWidth = 1.5;
        ctx.fillRect(-wid / 2, -len / 2, wid, len);
        ctx.strokeRect(-wid / 2, -len / 2, wid, len);
        ctx.restore();
      }
      const x = sx(anchor.x);
      const y = sy(anchor.z);
      if (hostage) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.stroke();
        const pulse = (time % 1.6) / 1.6;
        ctx.globalAlpha = 1 - pulse;
        ctx.beginPath();
        ctx.arc(x, y, 13 + pulse * 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
        label(ctx, "HOSTAGES", x, y - 24, color);
      } else if (view.scale < 16) {
        label(ctx, `C${convoy.id + 1}`, x, y - 16, color, 11);
      }
      targets.push({
        sx: x,
        sy: y,
        x: anchor.x,
        z: anchor.z,
        title: hostage ? "Hostage convoy" : `Convoy C${convoy.id + 1}`,
        detail: `${alive} of ${convoy.vehicles.length} vehicles${hostage ? " · Do not fire" : ""}`,
        color,
      });
    }
  }

  // Player.
  const playerName = coastal ? "You" : "Drone camera";
  if (visible(px, py, 0)) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-pose.yaw);
    const cone = ctx.createRadialGradient(0, 0, 0, 0, 0, 110);
    cone.addColorStop(0, "rgba(255,225,74,0.45)");
    cone.addColorStop(1, "rgba(255,225,74,0)");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 110, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
    ctx.closePath();
    ctx.fill();
    const pulse = (time % 2) / 2;
    ctx.strokeStyle = `rgba(255,225,74,${0.8 * (1 - pulse)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 10 + pulse * 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = COLORS.player;
    ctx.strokeStyle = "#1a1208";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(10, 10);
    ctx.lineTo(0, 5);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, playerName.toUpperCase(), px, py + 26, COLORS.player);
  }

  // Edge arrows toward important things outside the view.
  const edgeArrow = (x: number, z: number, text: string, color: string) => {
    const tx = sx(x);
    const ty = sy(z);
    if (visible(tx, ty, 0)) return;
    const dx = tx - w / 2;
    const dy = ty - h / 2;
    const f = Math.min((w / 2 - 40) / Math.abs(dx || 1e-6), (h / 2 - 80) / Math.abs(dy || 1e-6));
    const ex = w / 2 + dx * f;
    const ey = h / 2 + dy * f;
    const a = Math.atan2(dy, dx);
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(a);
    ctx.fillStyle = color;
    ctx.strokeStyle = "#111";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-8, -10);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-8, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    label(ctx, `${text} ${formatDistance(Math.hypot(x - pose.x, z - pose.z))}`, ex - Math.cos(a) * 50, ey - Math.sin(a) * 26, color, 11);
  };
  edgeArrow(pose.x, pose.z, "YOU", COLORS.player);
  if (Math.hypot(AIRBASE.x - pose.x, AIRBASE.z - pose.z) > 1500) edgeArrow(AIRBASE.x, AIRBASE.z, "AIRBASE", COLORS.airbase);
  if (layers.convoys) {
    const hc = convoyLeads().find((c) => c.hostage);
    if (hc) edgeArrow(hc.anchor.x, hc.anchor.z, "HOSTAGES", COLORS.hostage);
  }
  if (coastal && minX > coastX(view.z)) edgeArrow(coastX(view.z), view.z, "SEA", "#8fd8ff");

  return targets;
};
