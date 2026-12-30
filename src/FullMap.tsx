import { useEffect, useRef, useState } from "react";
import { MapView, createMapTerrain } from "./mapTerrain";
import {
  COLORS,
  LayerId,
  Layers,
  MapTarget,
  bearingTo,
  convoyLeads,
  drawOverlay,
  formatDistance,
  niceStep,
  terrainName,
} from "./mapOverlay";
import { coastX, inland } from "./coast";
import { AIRBASE } from "./airbaseLayout";
import { HELIBASE } from "./roads";
import { inCombat, setMapOpen } from "./gamePhase";
import { isAerial } from "./viewMode";
import type { DronePose } from "./WorldMap";
import { IS_TOUCH } from "./touch";
import "./FullMap.css";

const MIN_SCALE = 1.5;
const MAX_SCALE = 40;
const DEFAULT_SCALE = 12;
const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

const LAYERS: { id: LayerId; name: string; color: string; shape: string; combat: boolean }[] = [
  { id: "convoys", name: "Convoys", color: COLORS.convoy, shape: "square", combat: true },
  { id: "infantry", name: "Infantry", color: COLORS.infantry, shape: "dot", combat: true },
  { id: "sams", name: "Missile launchers", color: COLORS.sam, shape: "tri", combat: true },
  { id: "buildings", name: "Buildings", color: COLORS.building, shape: "square", combat: false },
  { id: "grid", name: "Grid", color: "#fff", shape: "grid", combat: false },
];

// Remembered between openings.
let savedLayers: Layers = { convoys: true, infantry: true, sams: true, buildings: true, grid: true };

interface Api {
  zoom: (factor: number) => void;
  center: () => void;
  overview: () => void;
  coast: () => void;
  airbase: () => void;
  helibase: () => void;
}

const overviewOf = (pose: DronePose, coastal: boolean, w: number, h: number): MapView => {
  const pts: { x: number; z: number }[] = [pose, ...convoyLeads().map((c) => c.anchor)];
  // Keep some sea in the frame when the coast is reasonably close.
  if (coastal && inland(pose.x, pose.z) < 12000) pts.push({ x: coastX(pose.z) - 2500, z: pose.z });
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const scale = Math.max((x1 - x0) / (w * 0.65), (z1 - z0) / (h * 0.65), DEFAULT_SCALE);
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, scale: clampScale(scale) };
};

const FullMap = ({ poseRef }: { poseRef: React.MutableRefObject<DronePose> }) => {
  const terrainRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [layers, setLayers] = useState(savedLayers);
  const layersRef = useRef(layers);
  layersRef.current = layers;
  const coastal = !isAerial();
  const combat = inCombat();
  const convoyCount = convoyLeads().filter((c) => !c.hostage).length;

  useEffect(() => {
    const terrainCanvas = terrainRef.current!;
    const canvas = overlayRef.current!;
    const ctx = canvas.getContext("2d")!;
    const terrain = createMapTerrain(terrainCanvas, coastal);
    const pose = poseRef.current;
    let w = window.innerWidth;
    let h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const view = overviewOf(pose, coastal, w, h);
    const goal = { ...view };
    let drawn = "";
    let targets: MapTarget[] = [];
    let cursor: { x: number; y: number } | null = null;
    const pointers = new Map<number, { x: number; y: number }>();
    const held = new Set<string>();

    const toWorld = (v: MapView, x: number, y: number) => ({ x: v.x - (x - w / 2) * v.scale, z: v.z - (y - h / 2) * v.scale });
    const zoomAt = (factor: number, x = w / 2, y = h / 2) => {
      const anchor = toWorld(goal, x, y);
      goal.scale = clampScale(goal.scale * factor);
      goal.x = anchor.x + (x - w / 2) * goal.scale;
      goal.z = anchor.z + (y - h / 2) * goal.scale;
    };
    const pan = (dx: number, dy: number, instant: boolean) => {
      goal.x += dx * goal.scale;
      goal.z += dy * goal.scale;
      if (instant) {
        view.x += dx * view.scale;
        view.z += dy * view.scale;
      }
    };
    api.current = {
      zoom: (f) => zoomAt(f),
      center: () => Object.assign(goal, { x: pose.x, z: pose.z, scale: Math.min(goal.scale, 8) }),
      overview: () => Object.assign(goal, overviewOf(pose, coastal, w, h)),
      airbase: () => Object.assign(goal, { x: AIRBASE.x + 120, z: AIRBASE.z, scale: 3 }),
      helibase: () => Object.assign(goal, { x: HELIBASE.x, z: HELIBASE.z, scale: 3 }),
      coast: () => Object.assign(goal, { x: coastX(pose.z) - 400, z: pose.z, scale: 6 }),
    };

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      drawn = "";
    };
    resize();

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      zoomAt(Math.exp(Math.max(-200, Math.min(200, delta)) * 0.0018), e.clientX, e.clientY);
    };
    const onDown = (e: PointerEvent) => {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Dragging still works inside the canvas.
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      Object.assign(goal, view);
      canvas.classList.add("dragging");
    };
    const onMove = (e: PointerEvent) => {
      cursor = { x: e.clientX, y: e.clientY };
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      if (pointers.size === 2) {
        const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)![1];
        const before = Math.hypot(prev.x - other.x, prev.y - other.y);
        const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
        if (before > 0 && after > 0) {
          zoomAt(before / after, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
          Object.assign(view, goal);
        }
      } else {
        pan(e.clientX - prev.x, e.clientY - prev.y, true);
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (!pointers.size) canvas.classList.remove("dragging");
    };
    const onLeave = () => (cursor = null);
    const onDouble = (e: MouseEvent) => zoomAt(0.5, e.clientX, e.clientY);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Equal" || e.code === "NumpadAdd") zoomAt(0.7);
      else if (e.code === "Minus" || e.code === "NumpadSubtract") zoomAt(1 / 0.7);
      else if (e.code === "KeyC" || e.code === "Home") api.current?.center();
      else held.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => held.delete(e.code);
    const onBlur = () => held.clear();

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("dblclick", onDouble);
    window.addEventListener("resize", resize);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    let frame = 0;
    let last = performance.now();
    let lastText = "";
    let lastTip = "";
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const any = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
      const kx = any("KeyA", "ArrowLeft") - any("KeyD", "ArrowRight");
      const ky = any("KeyW", "ArrowUp") - any("KeyS", "ArrowDown");
      if (kx || ky) pan(kx * 700 * dt, ky * 700 * dt, true);

      const t = 1 - Math.exp(-14 * dt);
      view.x += (goal.x - view.x) * t;
      view.z += (goal.z - view.z) * t;
      view.scale *= Math.pow(goal.scale / view.scale, t);
      if (Math.abs(goal.x - view.x) + Math.abs(goal.z - view.z) < view.scale * 0.2 && Math.abs(goal.scale / view.scale - 1) < 0.001) {
        Object.assign(view, goal);
      }

      const key = `${view.x},${view.z},${view.scale}`;
      if (key !== drawn) {
        drawn = key;
        terrain?.draw(view, w, h, Math.min(dpr, 1.5));
        const step = niceStep(view.scale, 80);
        if (scaleRef.current) {
          scaleRef.current.style.width = `${step / view.scale}px`;
          scaleRef.current.textContent = formatDistance(step);
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      targets = drawOverlay(ctx, view, w, h, pose, coastal, layersRef.current, now / 1000);

      const at = cursor ? toWorld(view, cursor.x, cursor.y) : view;
      const text = `${terrainName(at.x, at.z, coastal)} · ${formatDistance(Math.hypot(at.x - pose.x, at.z - pose.z))} away · HDG ${bearingTo(pose, at)}`;
      if (text !== lastText && readoutRef.current) readoutRef.current.textContent = lastText = text;

      const tip = tipRef.current;
      if (!tip) return;
      let hit: MapTarget | undefined;
      if (cursor && !pointers.size) {
        let best = 16;
        for (const target of targets) {
          // Later targets (convoys) win ties.
          const d = Math.hypot(target.sx - cursor.x, target.sy - cursor.y);
          if (d <= best) {
            best = d;
            hit = target;
          }
        }
      }
      if (!hit) {
        tip.style.display = "none";
        return;
      }
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(w / 2 - (pose.x - view.x) / view.scale, h / 2 - (pose.z - view.z) / view.scale);
      ctx.lineTo(hit.sx, hit.sy);
      ctx.stroke();
      ctx.setLineDash([]);
      const info = `${formatDistance(Math.hypot(hit.x - pose.x, hit.z - pose.z))} · HDG ${bearingTo(pose, hit)}`;
      const tipKey = hit.title + hit.detail + info;
      if (tipKey !== lastTip) {
        lastTip = tipKey;
        (tip.children[0] as HTMLElement).textContent = hit.title;
        (tip.children[0] as HTMLElement).style.color = hit.color;
        tip.children[1].textContent = hit.detail;
        tip.children[2].textContent = info;
      }
      tip.style.display = "block";
      tip.style.transform = `translate(${Math.min(hit.sx + 16, w - 210)}px, ${Math.min(hit.sy + 12, h - 100)}px)`;
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("dblclick", onDouble);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      terrain?.dispose();
      api.current = null;
    };
  }, [poseRef, coastal]);

  const toggle = (id: LayerId) => {
    savedLayers = { ...layers, [id]: !layers[id] };
    setLayers(savedLayers);
  };
  const pose = poseRef.current;
  const seaDistance = inland(pose.x, pose.z);

  return (
    <div className="full-map" data-hud-control role="dialog" aria-label="Full-screen map">
      <canvas ref={terrainRef} className="full-map-terrain" />
      <canvas ref={overlayRef} className="full-map-overlay" />

      <header className="full-map-head">
        <div>
          <div className="full-map-kicker">GAME PAUSED</div>
          <h2>World map</h2>
        </div>
        <button type="button" onClick={() => setMapOpen(false)}>
          Close <kbd>TAB</kbd>
        </button>
      </header>

      <aside className="full-map-panel">
        <h4>Go to</h4>
        <button type="button" onClick={() => api.current?.center()}>
          My position <kbd>C</kbd>
        </button>
        <button type="button" onClick={() => api.current?.overview()}>
          Overview
        </button>
        <button type="button" onClick={() => api.current?.airbase()}>
          Airbase <small>{formatDistance(Math.hypot(AIRBASE.x - pose.x, AIRBASE.z - pose.z))}</small>
        </button>
        <button type="button" onClick={() => api.current?.helibase()}>
          Helibase <small>{formatDistance(Math.hypot(HELIBASE.x - pose.x, HELIBASE.z - pose.z))}</small>
        </button>
        {coastal && (
          <button type="button" onClick={() => api.current?.coast()}>
            Coast <small>{seaDistance > 0 ? formatDistance(seaDistance) : "At sea"}</small>
          </button>
        )}
        <h4>Legend</h4>
        <div className="full-map-legend">
          <i className="tri" style={{ color: COLORS.player }} />
          {coastal ? "You" : "Drone camera"}
        </div>
        {combat && (
          <div className="full-map-legend">
            <i className="ring" style={{ color: COLORS.hostage }} />
            Hostages
          </div>
        )}
        {LAYERS.filter((l) => combat || !l.combat).map((l) => (
          <button
            key={l.id}
            type="button"
            className="full-map-legend toggle"
            aria-pressed={layers[l.id]}
            onClick={() => toggle(l.id)}
          >
            <i className={l.shape} style={{ color: l.color }} />
            {l.name}
            {l.id === "convoys" && <small>{convoyCount}</small>}
          </button>
        ))}
        {!combat && <p>Enemies appear here once the fight begins.</p>}
        {!coastal && <p>The sea is only in fighter view.</p>}
      </aside>

      <div className="full-map-compass" aria-hidden="true">
        N
      </div>
      <div className="full-map-zoom">
        <button type="button" aria-label="Zoom in" onClick={() => api.current?.zoom(0.6)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => api.current?.zoom(1 / 0.6)}>
          −
        </button>
      </div>

      <footer className="full-map-foot">
        <div ref={scaleRef} className="full-map-scale" />
        <div ref={readoutRef} className="full-map-readout" />
        <div className="full-map-hint">{IS_TOUCH ? "Drag to move · Pinch to zoom" : "Drag to move · Scroll to zoom · Double-click to zoom in"}</div>
      </footer>

      <div ref={tipRef} className="full-map-tip">
        <strong />
        <div />
        <div />
      </div>
    </div>
  );
};

export default FullMap;
