// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { Frames } from "@/lib/api/schemas";

import { caseLog } from "./log";
import { runsOf, toVessels, type TripRow } from "./rows";
import { hourAt, liveDrift, nearestFrame, withFrame } from "./view";

const point = (lon: number, lat: number) => ({
  type: "Point" as const,
  coordinates: [lon, lat] as [number, number],
});

function trip(id: string, boat: string, status: TripRow["status"], open = false): TripRow {
  const harbour = { name: "Kakinada", state: "Andhra Pradesh", geom: point(82.2, 16.9) };
  return {
    id,
    status,
    crew_count: 4,
    depart_at: `2026-01-0${id}T00:00:00Z`,
    expected_return_at: `2026-01-0${id}T10:00:00Z`,
    returned_at: null,
    boat: { id: boat, reg_no: boat, name: "", type: "", owner: null, harbour },
    harbour,
    trip_fixes: [],
    cases: open
      ? [
          {
            id: `case-${id}`,
            status: "open",
            opened_for: "overdue",
            opened_at: "2026-01-02T00:00:00Z",
            closed_at: null,
            family_reported_at: null,
            lkp: {
              type: "Polygon",
              coordinates: [
                [
                  [82, 16],
                  [83, 16],
                  [83, 17],
                  [82, 16],
                ],
              ],
            },
            lkp_time: "2026-01-02T00:00:00Z",
            drift_start_latest: null,
            lkp_source: "planned_area",
          },
        ]
      : [],
  };
}

describe("toVessels", () => {
  it("keeps one row a boat, the one with the open case", () => {
    const got = toVessels([trip("1", "A", "returned", true), trip("2", "A", "at_sea")]);
    expect(got.map((v) => [v.tripId, v.status])).toEqual([["1", "safe"]]);
    expect(got[0].search?.start).toEqual([
      [82, 16],
      [83, 16],
      [83, 17],
    ]);
  });

  it("puts late boats first, then open cases, then the rest", () => {
    const got = toVessels([
      trip("1", "back", "returned"),
      trip("2", "out", "at_sea"),
      trip("3", "concern", "at_sea", true),
      trip("4", "late", "overdue", true),
    ]);
    expect(got.map((v) => v.regNo)).toEqual(["late", "concern", "out", "back"]);
  });
});

describe("runsOf", () => {
  it("tells the newest run from the newest finished one", () => {
    const job = (id: string, status: "done" | "queued", minute: number, order: number) => ({
      id,
      status,
      error: null,
      createdAt: `2026-01-01T00:0${minute}:00Z`,
      finishedOrder: order,
    });
    const { latest, done } = runsOf([job("old", "done", 1, 1), job("new", "queued", 2, 0)]);
    expect([latest?.id, done?.id]).toEqual(["new", "old"]);
  });
});

const run: Frames = {
  job_id: "j",
  case_id: "c",
  hours: 2,
  mode: "physics",
  reason: null,
  warnings: [],
  frames: [0, 1, 2].map((hour) => ({
    hour,
    at: `2026-01-01T0${hour}:00:00Z`,
    centre: [85 + hour, 15],
    rings50: [[[85, 15]]],
    rings90: [[[86, 16]]],
    area50_km2: 4,
    area90_km2: 12,
  })),
};

describe("the live map's view", () => {
  it("keeps the hour inside the run", () => {
    expect(hourAt(run, Date.parse("2026-01-01T01:10:00Z"))).toBe(1);
    expect(hourAt(run, Date.parse("2026-02-01T00:00:00Z"))).toBe(2);
    expect(nearestFrame(run.frames, 9).hour).toBe(2);
  });

  it("draws the stored areas and leaves out a switched-off level", () => {
    const view = liveDrift(run, 2, { p50: false, p90: true });
    expect(view.exact?.inner).toEqual([]);
    expect(view.exact?.outer).toEqual(run.frames[2].rings90);
    expect(view.path).toHaveLength(3);
  });

  it("swaps in a refreshed frame", () => {
    const fresh = { ...run, warnings: ["x"], frames: [{ ...run.frames[1], area50_km2: 8 }] };
    const got = withFrame(run, fresh);
    expect(got.frames.map((f) => f.area50_km2)).toEqual([4, 8, 4]);
    expect(got.warnings).toEqual(["x"]);
  });
});

describe("caseLog", () => {
  it("lists what happened, newest first, one line for a plan", () => {
    const [vessel] = toVessels([trip("1", "A", "overdue", true)]);
    const zone = { createdAt: "2026-01-03T00:00:00Z" };
    const got = caseLog(vessel, {
      jobs: [],
      alerts: [],
      zones: [zone, zone] as never,
      reports: [],
      audit: [{ at: "2026-01-04T00:00:00Z", action: "reopen case", reason: "reopened", by: "C" }],
      teams: [],
      swept: [],
    });
    expect(got.map((e) => e.text)).toEqual(["logReopened", "logPlan", "logOpened", "logDeparted"]);
    expect(got[1].values).toEqual({ count: 2 });
  });
});
