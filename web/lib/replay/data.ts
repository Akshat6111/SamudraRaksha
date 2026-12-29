import type { DriftView } from "@/lib/map/drift-layer";
import type { LngLat } from "@/lib/map/geometry";

/** public/replay/, written by ml/08_replays.py. Nothing in these files is typed by hand. */
export type ReplayFrame = {
  hour: number;
  /** closed loops along the engine's cells */
  ring50: LngLat[][];
  ring90: LngLat[][];
  centre: LngLat;
  area90: number;
  /** where the buoy really was */
  truth: LngLat;
  errorKm: number;
  inside50: boolean;
  inside90: boolean;
};

export type Replay = {
  buoy: string;
  startUtc: string;
  start: LngLat;
  /** the day of positions before the start */
  past: LngLat[];
  frames: ReplayFrame[];
};

export type ReplayIndex = {
  /** the check on 200 test cases: share inside the 90% area, by hour */
  check: { cases: number; inside90: Record<"24" | "48" | "72", number> };
  buoys: { buoy: string; startUtc: string; percentile: number }[];
};

export const LAST_HOUR = 72;
export const LEADS = [24, 48, 72];

async function get<T>(file: string): Promise<T> {
  const reply = await fetch(`/replay/${file}.json`);
  if (!reply.ok) throw new Error(`replay ${file}: HTTP ${reply.status}`);
  return reply.json();
}

export const loadIndex = () => get<ReplayIndex>("index");
export const loadReplay = (buoy: string) => get<Replay>(buoy);

/** The last computed frame at or before this hour; none before the first one. */
export const frameAt = (replay: Replay, hour: number): ReplayFrame | undefined =>
  replay.frames.findLast((frame) => frame.hour <= hour);

/** What the map draws. The forecast appears only once run, the real track only once revealed. */
export function replayView(
  replay: Replay,
  hour: number,
  ran: boolean,
  revealed: boolean,
): DriftView {
  const frame = ran ? frameAt(replay, hour) : undefined;
  if (!frame) return { track: replay.past };
  const passed = replay.frames.filter((item) => item.hour <= frame.hour);
  return {
    track: replay.past,
    path: [replay.start, ...passed.map((item) => item.centre)],
    exact: { centre: frame.centre, inner: frame.ring50, outer: frame.ring90 },
    truth: revealed ? [replay.start, ...passed.map((item) => item.truth)] : undefined,
  };
}

/** The camera holds the whole forecast; the real track widens it only once it is shown. */
export const replayPoints = (replay: Replay, revealed: boolean): LngLat[] => [
  replay.start,
  ...replay.past,
  ...replay.frames.flatMap((frame) => frame.ring90.flat()),
  ...(revealed ? replay.frames.map((frame) => frame.truth) : []),
];
