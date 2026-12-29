import { fit, type LngLat, type Padding } from "@/lib/map/geometry";

export type Size = { width: number; height: number };
export type Point = [number, number];
export type Box = [number, number, number, number];

const mercatorX = (lon: number) => (lon + 180) / 360;
const mercatorY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

/** Where a place lands on a still map of this size: the same Web Mercator camera the map uses. */
export function projector(size: Size, points: LngLat[], padding: Padding) {
  const { center, zoom } = fit(size, points, padding);
  const world = 512 * 2 ** zoom;
  const x = mercatorX(center[0]);
  const y = mercatorY(center[1]);
  return ([lon, lat]: LngLat): Point => [
    size.width / 2 + (mercatorX(lon) - x) * world,
    size.height / 2 + (mercatorY(lat) - y) * world,
  ];
}

export const line = (points: Point[], close = false) =>
  `M${points.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}${close ? "Z" : ""}`;

/** A closed smooth curve through the middles of an outline's edges. */
export function curve(points: Point[]) {
  const mid = (i: number) =>
    [0, 1]
      .map((k) =>
        ((points[i % points.length][k] + points[(i + 1) % points.length][k]) / 2).toFixed(1),
      )
      .join(" ");
  return `M${mid(0)}${points.map((_, i) => `Q${points[(i + 1) % points.length].join(" ")} ${mid(i + 1)}`).join("")}Z`;
}

const overlaps = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/**
 * The first free spot for a label around a point, kept inside the map and off what is already
 * `taken`. The box it takes is added to `taken`. Null when there is no room.
 */
export function placeLabel(size: Size, at: Point, width: number, taken: Box[]) {
  const directions = [
    [1, 0],
    [-1, 0],
    [0, -1],
    [0, 1],
    [1, -1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const reach of [16, 34, 60, 90, 130]) {
    for (const [dx, dy] of directions) {
      const x = at[0] + dx * reach + (dx * width) / 2;
      const y = at[1] + dy * reach;
      const box: Box = [x - width / 2, y - 10, x + width / 2, y + 10];
      const inside =
        box[0] >= 4 && box[1] >= 4 && box[2] <= size.width - 4 && box[3] <= size.height - 4;
      if (!inside || taken.some((other) => overlaps(box, other))) continue;
      taken.push(box);
      const leader: [Point, Point] | null =
        reach > 16 ? [at, [x - (dx * width) / 2, y - dy * 10]] : null;
      return { x, y, leader };
    }
  }
  return null;
}
