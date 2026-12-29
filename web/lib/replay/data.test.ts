import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { frameAt, LEADS, type Replay, type ReplayIndex, replayView } from "./data";

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve("public/replay", `${name}.json`), "utf8"));

const index = read<ReplayIndex>("index");
const replay = read<Replay>(index.buoys[0].buoy);

describe("the written replays", () => {
  it("have a frame every 3 hours to 72, for every buoy listed", () => {
    for (const { buoy } of index.buoys) {
      const hours = read<Replay>(buoy).frames.map((frame) => frame.hour);
      expect(hours, buoy).toEqual(Array.from({ length: 24 }, (_, i) => (i + 1) * 3));
    }
  });

  it("never put a buoy inside the 50% area but outside the 90% one", () => {
    for (const { buoy } of index.buoys) {
      for (const frame of read<Replay>(buoy).frames) {
        expect(!frame.inside50 || frame.inside90, `${buoy} +${frame.hour}`).toBe(true);
      }
    }
  });

  it("carry the check for each lead time", () => {
    for (const lead of LEADS) {
      expect(index.check.inside90[`${lead}` as "24"]).toBeGreaterThan(0.5);
    }
  });
});

describe("replayView", () => {
  it("picks the last frame reached", () => {
    expect(frameAt(replay, 2)).toBeUndefined();
    expect(frameAt(replay, 5)?.hour).toBe(3);
    expect(frameAt(replay, 72)?.hour).toBe(72);
  });

  it("shows no forecast before the run and no truth before the reveal", () => {
    expect(replayView(replay, 24, false, false).exact).toBeUndefined();
    const hidden = replayView(replay, 24, true, false);
    expect(hidden.exact).toBeDefined();
    expect(hidden.truth).toBeUndefined();
    expect(replayView(replay, 24, true, true).truth).toHaveLength(9);
  });
});
