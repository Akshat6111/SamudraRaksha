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
  /** the engine's own areas: closed loops along its cells, holes included */
  exact?: { centre: LngLat; inner: LngLat[][]; outer: LngLat[][] };
  /** search zones, with their letters */
  zones?: { ring: LngLat[]; letter: string; searched: boolean }[];
  /** the suggested sweep of a zone */
  route?: LngLat[];
  /** paths recorded by search teams, in unbroken pieces */
  swept?: LngLat[][];
  /** where something was reported seen */
  sightings?: LngLat[];
  /** where a replayed buoy really went, up to the hour shown */
  truth?: LngLat[];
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

/** All the loops as one path, with straight sides: the shape is exactly the engine's. */
function trace(ctx: CanvasRenderingContext2D, loops: Point[][]) {
  ctx.beginPath();
  for (const points of loops) {
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }
}

function warmFill(ctx: CanvasRenderingContext2D, centre: Point, points: Point[]) {
  const reach = points.reduce(
    (far, p) => Math.max(far, Math.hypot(p.x - centre.x, p.y - centre.y)),
    1,
  );
  const warm = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, reach);
  CLOUD.fill.forEach(([stop, colour]) => warm.addColorStop(stop, colour));
  return warm;
}

function dashed(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = CLOUD.outline;
  ctx.lineWidth = 1.8;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function paintZone(
  ctx: CanvasRenderingContext2D,
  ring: Point[],
  letter: string,
  searched: boolean,
) {
  trace(ctx, [ring]);
  if (searched) {
    ctx.save();
    ctx.clip();
    const xs = ring.map((p) => p.x);
    const ys = ring.map((p) => p.y);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    ctx.beginPath();
    for (let x = left - (bottom - top); x < right; x += 8) {
      ctx.moveTo(x, bottom);
      ctx.lineTo(x + (bottom - top), top);
    }
    ctx.strokeStyle = CLOUD.zone;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    trace(ctx, [ring]);
  }
  ctx.strokeStyle = CLOUD.zone;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  const corner = ring.reduce((best, p) => (p.x + p.y < best.x + best.y ? p : best));
  ctx.fillStyle = CLOUD.zone;
  ctx.beginPath();
  ctx.roundRect(corner.x - 11, corner.y - 10, 22, 20, 10);
  ctx.fill();
  ctx.fillStyle = CLOUD.ink;
  ctx.font = '700 12px "Instrument Sans", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(letter, corner.x, corner.y + 0.5);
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
  if (view.path && !view.exact) line(ctx, view.path.map(project), CLOUD.path, 2.2, [0.1, 6]);
  for (const ring of [view.outer, ...(view.outer ? (view.patches ?? []) : [])]) {
    if (!ring) continue;
    loop(ctx, ring.map(project));
    dashed(ctx);
  }
  if (view.exact) {
    const inner = view.exact.inner.map((ring) => ring.map(project));
    if (inner.length) {
      ctx.fillStyle = warmFill(ctx, project(view.exact.centre), inner.flat());
      trace(ctx, inner);
      ctx.fill("evenodd");
    }
    if (view.path) line(ctx, view.path.map(project), CLOUD.path, 2.2, [0.1, 6]);
    if (view.exact.outer.length) {
      trace(
        ctx,
        view.exact.outer.map((ring) => ring.map(project)),
      );
      dashed(ctx);
    }
  }
  for (const zone of view.zones ?? []) {
    paintZone(ctx, zone.ring.map(project), zone.letter, zone.searched);
  }
  if (view.route) line(ctx, view.route.map(project), CLOUD.route, 1.2, [6, 4]);
  for (const piece of view.swept ?? []) line(ctx, piece.map(project), CLOUD.swept, 3);
  if (view.truth) {
    const points = view.truth.map(project);
    line(ctx, points, CLOUD.zone, 3);
    const end = points[points.length - 1];
    ctx.beginPath();
    ctx.arc(end.x, end.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = CLOUD.ink;
    ctx.fill();
    ctx.strokeStyle = CLOUD.zone;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  for (const at of view.sightings ?? []) {
    const p = project(at);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 8);
    ctx.lineTo(p.x + 8, p.y);
    ctx.lineTo(p.x, p.y + 8);
    ctx.lineTo(p.x - 8, p.y);
    ctx.closePath();
    ctx.fillStyle = CLOUD.ink;
    ctx.fill();
    ctx.strokeStyle = CLOUD.zone;
    ctx.lineWidth = 2;
    ctx.stroke();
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
