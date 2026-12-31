import { useEffect, useRef } from "react";
import {
  MAP_RANGE,
  getPlotsAround,
  worldToChunk,
  type BuildingPlot,
} from "./desertWorld";
import { getSiteTargets } from "./sites";
import { getActiveSoldiers } from "./soldiers";
import { getHostageVehicle, getVehicles } from "./convoys";
import { combatState } from "./combatState";
import { getLaunchers } from "./airDefense";
import { LAND_LIMIT, coastX, islandOutline, inland } from "./coast";
import { returnGuide } from "./returnGuide";
import { isAerial } from "./viewMode";
import { AIRBASE, RUNWAY } from "./airbaseLayout";
import { HELIBASE, HOSTAGE_ROAD, ROADS } from "./roads";
import { isMapOpen, setMapOpen } from "./gamePhase";
import "./FullMap.css";

export interface DronePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface WorldMapProps {
  poseRef: React.MutableRefObject<DronePose>;
  openable?: boolean;
}

const MAP_SIZE = 168;

const WorldMap = ({ poseRef, openable = false }: WorldMapProps) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.width = MAP_SIZE;
    canvas.height = MAP_SIZE;

    const context = canvas.getContext("2d");
    if (!context) return;

    let frame = 0;
    let cachedKey = "";
    let cachedPlots: BuildingPlot[] = [];

    const draw = () => {
      frame = window.requestAnimationFrame(draw);
      if (isMapOpen()) return;
      const pose = poseRef.current;
      const key = `${worldToChunk(pose.x)}:${worldToChunk(pose.z)}`;
      if (key !== cachedKey) {
        cachedKey = key;
        cachedPlots = getPlotsAround(pose.x, pose.z, MAP_RANGE).filter(
          (plot) => plot.kind === "building"
        );
      }

      context.clearRect(0, 0, MAP_SIZE, MAP_SIZE);
      context.fillStyle = "#c4a46a";
      context.fillRect(0, 0, MAP_SIZE, MAP_SIZE);

      const showSea = !isAerial();
      if (showSea) {
        // +X is on the left of the map, so the sea fills in from the right.
        const k = MAP_SIZE / 2 / MAP_RANGE;
        context.beginPath();
        context.moveTo(MAP_SIZE, 0);
        for (let py = 0; py <= MAP_SIZE; py += 6) {
          const z = pose.z + (MAP_SIZE / 2 - py) / k;
          context.lineTo(Math.min(MAP_SIZE, MAP_SIZE / 2 - (coastX(z) - pose.x) * k), py);
        }
        context.lineTo(MAP_SIZE, MAP_SIZE);
        context.closePath();
        context.fillStyle = "#3f86a8";
        context.fill();

        context.beginPath();
        for (const p of islandOutline()) {
          context.lineTo(MAP_SIZE / 2 - (p.x - pose.x) * k, MAP_SIZE / 2 - (p.z - pose.z) * k);
        }
        context.closePath();
        context.fillStyle = "#c4a46a";
        context.fill();
      }

      const drawDot = (plot: { x: number; z: number }) => {
        const dx = plot.x - pose.x;
        const dz = plot.z - pose.z;
        if (Math.abs(dx) > MAP_RANGE || Math.abs(dz) > MAP_RANGE) return;
        // Start heading (+Z) points up, which puts +X on the left.
        const mapX = MAP_SIZE / 2 - (dx / MAP_RANGE) * (MAP_SIZE / 2);
        const mapY = MAP_SIZE / 2 - (dz / MAP_RANGE) * (MAP_SIZE / 2);
        context.fillRect(mapX - 1.6, mapY - 1.6, 3.2, 3.2);
      };
      context.fillStyle = "#8a6a45";
      cachedPlots.forEach((plot) => {
        if (!showSea || inland(plot.x, plot.z) > LAND_LIMIT + 100) drawDot(plot);
      });
      const unit = MAP_SIZE / 2 / MAP_RANGE;
      context.lineWidth = 2;
      for (const road of ROADS) {
        context.strokeStyle = road === HOSTAGE_ROAD ? "rgba(40,120,170,0.7)" : "rgba(110,80,50,0.8)";
        context.beginPath();
        for (let i = 0; i < road.points.length; i += 4) {
          const p = road.points[i];
          context.lineTo(MAP_SIZE / 2 - (p.x - pose.x) * unit, MAP_SIZE / 2 - (p.z - pose.z) * unit);
        }
        context.stroke();
      }
      context.fillStyle = "#33363a";
      context.beginPath();
      context.arc(MAP_SIZE / 2 - (HELIBASE.x - pose.x) * unit, MAP_SIZE / 2 - (HELIBASE.z - pose.z) * unit, 6, 0, Math.PI * 2);
      context.fill();
      // Airbase runway.
      const bx = MAP_SIZE / 2 - (AIRBASE.x - pose.x) * unit;
      const by = MAP_SIZE / 2 - (AIRBASE.z - pose.z) * unit;
      if (bx > -60 && bx < MAP_SIZE + 60 && by > -60 && by < MAP_SIZE + 60) {
        context.fillStyle = "#8d8a82";
        context.fillRect(bx - 240 * unit, by - 200 * unit, 160 * unit, 700 * unit);
        context.fillStyle = "#2c2d30";
        context.fillRect(bx - 2, by - (RUNWAY.length / 2) * unit, 4, RUNWAY.length * unit);
      }
      context.fillStyle = "#3f5d38";
      getActiveSoldiers().forEach((soldier) => {
        if (!combatState.destroyed.has(soldier.id)) drawDot(soldier);
      });
      const scale = MAP_SIZE / 2 / MAP_RANGE;
      const edge = MAP_SIZE / 2 - 6;
      const clamp = (v: number) => MAP_SIZE / 2 + Math.max(-edge, Math.min(edge, v * scale));
      context.fillStyle = "#e0261b";
      getLaunchers().forEach((l) => {
        if (l.destroyed) return;
        const dx = l.x - pose.x;
        const dz = l.z - pose.z;
        if (Math.abs(dx) > MAP_RANGE || Math.abs(dz) > MAP_RANGE) return;
        const x = MAP_SIZE / 2 - dx * scale;
        const y = MAP_SIZE / 2 - dz * scale;
        context.beginPath();
        context.moveTo(x, y - 5);
        context.lineTo(x + 4.5, y + 3.5);
        context.lineTo(x - 4.5, y + 3.5);
        context.closePath();
        context.fill();
      });
      context.fillStyle = "#fff";
      context.strokeStyle = "#000";
      context.lineWidth = 1;
      getVehicles().forEach((vehicle) => {
        if (vehicle.wrecked || vehicle.hostageConvoy || vehicle.parked) return;
        const x = clamp(pose.x - vehicle.x);
        const y = clamp(pose.z - vehicle.z);
        context.fillRect(x - 2.5, y - 2.5, 5, 5);
      });
      context.fillStyle = "#e0261b";
      context.strokeStyle = "#fff";
      getSiteTargets().forEach((site) => {
        const x = clamp(pose.x - site.x);
        const y = clamp(pose.z - site.z);
        context.fillRect(x - 4.5, y - 4.5, 9, 9);
        context.strokeRect(x - 4.5, y - 4.5, 9, 9);
      });
      const hostage = getHostageVehicle();
      if (hostage && !hostage.wrecked) {
        const x = clamp(pose.x - hostage.x);
        const y = clamp(pose.z - hostage.z);
        context.beginPath();
        context.arc(x, y, 6, 0, Math.PI * 2);
        context.fillStyle = "#000";
        context.fill();
        context.lineWidth = 2.5;
        context.strokeStyle = "#fff";
        context.stroke();
        context.fillStyle = "#fff";
        context.fillRect(x - 1.5, y - 1.5, 3, 3);
      }

      if (showSea && returnGuide.active) {
        context.save();
        context.setLineDash([5, 4]);
        context.strokeStyle = "#0a8f3c";
        context.lineWidth = 3;
        context.beginPath();
        context.moveTo(MAP_SIZE / 2, MAP_SIZE / 2);
        const gx = pose.x - returnGuide.x;
        const gz = pose.z - returnGuide.z;
        const k = Math.min(1, edge / Math.max(Math.abs(gx * scale), Math.abs(gz * scale), 1));
        context.lineTo(MAP_SIZE / 2 + gx * scale * k, MAP_SIZE / 2 + gz * scale * k);
        context.stroke();
        context.restore();
      }

      context.save();
      context.translate(MAP_SIZE / 2, MAP_SIZE / 2);
      context.rotate(-pose.yaw);
      context.beginPath();
      context.moveTo(0, -8);
      context.lineTo(5.5, 6);
      context.lineTo(0, 3);
      context.lineTo(-5.5, 6);
      context.closePath();
      context.fillStyle = "#ffe14a";
      context.strokeStyle = "#1a1208";
      context.lineWidth = 1.5;
      context.fill();
      context.stroke();
      context.restore();
    };

    draw();

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [poseRef]);

  return (
    <div
      className={`world-map${openable ? " openable" : ""}`}
      aria-label={openable ? "Open full-screen map" : "World map"}
      role={openable ? "button" : undefined}
      data-hud-control={openable || undefined}
      onClick={openable ? () => setMapOpen(true) : undefined}
    >
      <canvas ref={canvasRef} width={MAP_SIZE} height={MAP_SIZE} />
      {openable && (
        <span className="world-map-hint">
          <kbd>TAB</kbd> MAP
        </span>
      )}
    </div>
  );
};

export default WorldMap;
