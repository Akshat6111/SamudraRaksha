// The canvas over a map that draws the drift cloud. Ported from design/final/layer.js and room.js.
import type { Map as MapLibreMap } from "maplibre-gl";

import { CLOUD } from "./colours";
import type { LngLat } from "./geometry";

/** What to draw at one moment. A level that is switched off is left out. */
export type DriftView = {
  /** positions seen before the last fix */
  track?: LngLat[];
  /** where the middle of the cloud has been */
  path?: LngLat[];
  /** 50% area */
  inner?: LngLat[];
  /** 90% area, and small separate parts of it */
  outer?: LngLat[];
  patches?: LngLat[][];
};

type Point = { x: number; y: number };

function loop(ctx: CanvasRenderingContext2D, points: Point[]) {
  const half = (i: number): [number, number] => {
    const a = points[i % points.length];
    const b = points[(i + 1) % points.length];
    return [(a.x + b.x) / 2, (a.y + b.y) / 2];
  };
  ctx.beginPath();
  ctx.moveTo(...half(0));
  for (let i = 1; i <= points.length; i++) {
    const p = points[i % points.length];
    ctx.quadraticCurveTo(p.x, p.y, ...half(i));
  }
  ctx.closePath();
}

function line(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  colour: string,
  width: number,
  dash: number[] = [],
) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.setLineDash([]);
}

export function paintDrift(
  ctx: CanvasRenderingContext2D,
  project: (point: LngLat) => Point,
  view: DriftView,
) {
  if (view.track) line(ctx, view.track.map(project), CLOUD.track, 1.5);
  if (view.inner) {
    const inner = view.inner.map(project);
    const x = inner.reduce((sum, p) => sum + p.x, 0) / inner.length;
    const y = inner.reduce((sum, p) => sum + p.y, 0) / inner.length;
    const radius = Math.max(...inner.map((p) => Math.hypot(p.x - x, p.y - y)));
    const warm = ctx.createRadialGradient(x, y, 0, x, y, radius);
    CLOUD.fill.forEach(([stop, colour]) => warm.addColorStop(stop, colour));
    loop(ctx, inner);
    ctx.fillStyle = warm;
    ctx.fill();
  }
  if (view.path) line(ctx, view.path.map(project), CLOUD.path, 2.2, [0.1, 6]);
  for (const ring of [view.outer, ...(view.outer ? (view.patches ?? []) : [])]) {
    if (!ring) continue;
    loop(ctx, ring.map(project));
    ctx.strokeStyle = CLOUD.outline;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Add the canvas to a map. It is resized only when the map's size changes. */
export function addDriftCanvas(map: MapLibreMap, view: () => DriftView | undefined) {
  const host = map.getContainer();
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  map.getCanvasContainer().appendChild(canvas);
  const ctx = canvas.getContext("2d");
  map.on("render", () => {
    if (!ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(host.clientWidth * ratio);
    const height = Math.round(host.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const current = view();
    if (current) paintDrift(ctx, (p) => map.project(p), current);
  });
  map.triggerRepaint();
}
