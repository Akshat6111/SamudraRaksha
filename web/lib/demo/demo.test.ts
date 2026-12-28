// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { crossings } from "@/lib/map/crossings";
import { inLoop, type LngLat } from "@/lib/map/geometry";

import { CASES, DEMO_NOW, listCases } from "./cases";
import type { DemoData } from "./data";
import { corners, driftAt, frameAt, hoursSinceFix } from "./view";

const data: DemoData = JSON.parse(
  readFileSync(join(__dirname, "../../public/demo/drift.json"), "utf8"),
);
const BOTH = { p50: true, p90: true };

describe("demo cases", () => {
  it("lists a region with late boats first", () => {
    const rows = listCases("andhra", "all", "");
    expect(rows.slice(0, 2).map((c) => c.status)).toEqual(["overdue", "overdue"]);
    expect(rows.every((c) => c.region === "andhra")).toBe(true);
  });

  it("filters by status and by boat or harbour", () => {
    expect(listCases("andhra", "safe", "").map((c) => c.id)).toEqual(["DEMO-005", "DEMO-015"]);
    expect(listCases("andhra", "all", "uppada").map((c) => c.id)).toEqual(["DEMO-012", "DEMO-015"]);
    expect(listCases("odisha", "overdue", "")).toEqual([]);
  });

  it("names only harbours the map knows", () => {
    const known = new Set(data.harbours.map((h) => h.name));
    for (const c of CASES) expect(known, c.id).toContain(c.port);
  });
});

describe("demo forecast", () => {
  it("is 8 hours past the last fix when the replay is stopped", () => {
    expect(hoursSinceFix(data.ai, DEMO_NOW)).toBe(8);
  });

  it("has a frame for every hour up to 72 in both kinds", () => {
    for (const f of [data.ai, data.physics]) {
      expect(frameAt(f, 72)).toBe(f.frames[f.frames.length - 1]);
    }
  });

  it("shows only the seen track at the last fix", () => {
    expect(driftAt(data.ai, 0, BOTH)).toEqual({ track: data.ai.track });
  });

  it("leaves out a level that is switched off", () => {
    const view = driftAt(data.ai, 30.5, { p50: false, p90: true });
    expect(view.inner).toBeUndefined();
    expect(view.outer).toHaveLength(data.ai.frames[30].ring90.length);
    expect(view.path?.[0]).toEqual(data.ai.fix);
  });

  it("blends the last hour without running past the data", () => {
    expect(driftAt(data.physics, 72, BOTH).inner).toEqual(
      data.physics.frames[data.physics.frames.length - 1].ring50,
    );
  });

  it("boxes points by two corners", () => {
    expect(
      corners([
        [2, 5],
        [1, 9],
        [3, 7],
      ]),
    ).toEqual([
      [1, 5],
      [3, 9],
    ]);
  });
});

/** The curve the canvas draws through a ring: quadratics from mid-point to mid-point. */
const drawn = (ring: LngLat[]) =>
  ring.flatMap((_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => ring[(i + k) % ring.length]);
    return [0, 0.5].map(
      (t) =>
        [0, 1].map(
          (d) =>
            ((1 - t) ** 2 * (a[d] + b[d])) / 2 +
            2 * t * (1 - t) * b[d] +
            (t * t * (b[d] + c[d])) / 2,
        ) as LngLat,
    );
  });

describe("demo outlines", () => {
  it("never cross themselves at any moment of playback", () => {
    for (const f of [data.ai, data.physics]) {
      for (let tenth = 5; tenth <= 720; tenth++) {
        const view = driftAt(f, tenth / 10, BOTH);
        for (const ring of [view.inner!, view.outer!]) {
          expect(crossings(drawn(ring)), `${f.mode} +${tenth / 10} h`).toBe(0);
        }
      }
    }
  });

  it("keep the 50% area inside the 90% one", () => {
    for (const f of [data.ai, data.physics]) {
      for (let tenth = 5; tenth <= 720; tenth++) {
        const view = driftAt(f, tenth / 10, BOTH);
        const outer = drawn(view.outer!);
        const out = drawn(view.inner!).filter((p) => !inLoop(p, outer)).length;
        expect(out, `${f.mode} +${tenth / 10} h`).toBe(0);
      }
    }
  });
});
