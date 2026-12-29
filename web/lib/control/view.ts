// What the map draws from the API's frames. Nothing is blended between stored hours: the areas
// shown are exactly the engine's.

import type { Frame, Frames } from "@/lib/api/schemas";
import type { DriftView } from "@/lib/map/drift-layer";
import type { LngLat } from "@/lib/map/geometry";

const HOUR_MS = 3_600_000;

/** The stored frame nearest to this many hours after the start. */
export function nearestFrame(frames: Frame[], hour: number): Frame {
  return frames.reduce((best, frame) =>
    Math.abs(frame.hour - hour) < Math.abs(best.hour - hour) ? frame : best,
  );
}

/** Hours from the run's start to a moment, kept within the run. */
export function hourAt(run: Frames, moment: number): number {
  const started = Date.parse(run.frames[0].at) - run.frames[0].hour * HOUR_MS;
  return Math.min(run.hours, Math.max(0, Math.round((moment - started) / HOUR_MS)));
}

/** Put a refreshed frame in the place of the old one of the same hour. */
export function withFrame(run: Frames, fresh: Frames): Frames {
  const [frame] = fresh.frames;
  return {
    ...run,
    warnings: fresh.warnings,
    frames: run.frames.map((old) => (old.hour === frame.hour ? frame : old)),
  };
}

export function liveDrift(
  run: Frames,
  hour: number,
  shown: { p50: boolean; p90: boolean },
): DriftView {
  const frame = nearestFrame(run.frames, hour);
  if (frame.hour === 0) return {};
  return {
    path: run.frames.filter((f) => f.hour <= frame.hour).map((f) => f.centre),
    exact: {
      centre: frame.centre,
      inner: shown.p50 ? frame.rings50 : [],
      outer: shown.p90 ? frame.rings90 : [],
    },
  };
}

/** Everything the camera should hold: all the areas of the run, so it never moves in playback. */
export function extent(run: Frames): LngLat[] {
  return run.frames.flatMap((frame) => frame.rings90.flat());
}
