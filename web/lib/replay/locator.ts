import type { LngLat } from "@/lib/map/geometry";

import { EAST_COAST } from "./coast";

const [WEST, SOUTH, EAST, NORTH] = EAST_COAST.box;
/** a degree of longitude is this much shorter than one of latitude, mid-coast */
const SQUEEZE = Math.cos((((SOUTH + NORTH) / 2) * Math.PI) / 180);
/** a smaller box would not be seen on the inset */
const MIN_BOX = 1.2;

export const SIZE = { width: (EAST - WEST) * SQUEEZE, height: NORTH - SOUTH };

/** Where a point falls on the inset, in the inset's own units. */
export const onInset = ([lon, lat]: LngLat): [number, number] => [
  (lon - WEST) * SQUEEZE,
  NORTH - lat,
];

/** The rectangle that holds these points, never too small to see. */
export function box(points: LngLat[]) {
  const spots = points.map(onInset);
  const span = (values: number[]) => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const size = Math.max(high - low, MIN_BOX);
    return [(low + high - size) / 2, size];
  };
  const [x, width] = span(spots.map((p) => p[0]));
  const [y, height] = span(spots.map((p) => p[1]));
  return { x, y, width, height };
}

/** Enough to rank places along one coast; not a true distance. */
const apart = ([lon, lat]: LngLat, [toLon, toLat]: LngLat) =>
  Math.hypot((toLon - lon) * SQUEEZE, toLat - lat);

/** The harbours closest to a point, nearest first. */
export const nearestHarbours = (at: LngLat, count = 2) =>
  [...EAST_COAST.harbours].sort((a, b) => apart(at, a.at) - apart(at, b.at)).slice(0, count);
