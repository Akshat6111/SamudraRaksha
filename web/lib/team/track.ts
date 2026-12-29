// The path recorded during a sweep, in unbroken pieces: where the phone had no position (locked,
// or the page closed) the pieces are not joined up.

import type { LngLat } from "@/lib/map/geometry";

import type { TrackPoint } from "./outbox";

/** A silence longer than this starts a new piece. */
const GAP_S = 180;
/** Closer than this, and sooner than this, says nothing new. */
const NEAR_M = 30;
const NEAR_S = 30;

const metres = (a: TrackPoint, b: TrackPoint) =>
  Math.hypot((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 111_000;

export function addPoint(track: TrackPoint[][], point: TrackPoint): TrackPoint[][] {
  const piece = track[track.length - 1];
  const last = piece?.[piece.length - 1];
  if (!last || point[2] - last[2] > GAP_S) return [...track, [point]];
  if (metres(last, point) < NEAR_M && point[2] - last[2] < NEAR_S) return track;
  return [...track.slice(0, -1), [...piece, point]];
}

export const lines = (track: TrackPoint[][]): LngLat[][] =>
  track.map((piece) => piece.map(([lon, lat]): LngLat => [lon, lat]));
