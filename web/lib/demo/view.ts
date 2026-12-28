import type { DriftView } from "@/lib/map/drift-layer";
import { blend, type LngLat, middle } from "@/lib/map/geometry";

import type { ForecastData } from "./data";

export const LAST_HOUR = 72;

/** The stored frame nearest to this many hours after the last fix. */
export const frameAt = (f: ForecastData, hour: number) =>
  f.frames[Math.min(f.frames.length - 1, Math.round(hour / f.stepHours))];

/** Hours from the last fix to a moment, kept within the forecast. */
export const hoursSinceFix = (f: ForecastData, at: number) =>
  Math.min(LAST_HOUR, Math.max(0, Math.round((at - Date.parse(f.startUtc)) / 3_600_000)));

/** What the drift canvas draws at this hour, blending between the two stored frames around it. */
export function driftAt(
  f: ForecastData,
  hour: number,
  shown: { p50: boolean; p90: boolean },
): DriftView {
  const track = f.track ?? undefined;
  if (hour < 0.5) return { track };
  const x = hour / f.stepHours;
  const low = Math.min(f.frames.length - 1, Math.floor(x));
  const high = Math.min(f.frames.length - 1, low + 1);
  const inner = blend(f.frames[low].ring50, f.frames[high].ring50, x - low);
  const outer = blend(f.frames[low].ring90, f.frames[high].ring90, x - low);
  const passed = f.frames.slice(1, low + 1).map((frame) => middle(frame.ring50));
  return {
    track,
    path: [f.fix, ...passed, middle(inner)],
    inner: shown.p50 ? inner : undefined,
    outer: shown.p90 ? outer : undefined,
    patches: frameAt(f, hour).patches,
  };
}

/** Two opposite corners holding every point: all the camera needs. */
export function corners(points: LngLat[]): [LngLat, LngLat] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}
