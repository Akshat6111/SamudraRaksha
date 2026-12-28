// @vitest-environment node
import { describe, expect, it } from "vitest";

import { backAt, canSend, circle, familyState, firstBackChoice, timeline } from "./logic";
import type { Trip } from "./types";

const at = (iso: string) => Date.parse(iso);
// 13:30 in India on 5 Jan 2027
const NOW = at("2027-01-05T08:00:00Z");

const trip: Trip = {
  id: "t",
  boatId: "b",
  status: "at_sea",
  crew: 4,
  departAt: "2027-01-05T01:00:00Z",
  dueAt: "2027-01-05T12:30:00Z",
  returnedAt: null,
  lastFix: { at: "2027-01-05T07:00:00Z", position: [82.6, 16.8] },
};

describe("back-by time", () => {
  it("is a clock time in India, on the chosen day", () => {
    expect(backAt(NOW, 0, "18:00")).toBe("2027-01-05T12:30:00.000Z");
    expect(backAt(NOW, 1, "06:15")).toBe("2027-01-06T00:45:00.000Z");
  });

  it("uses the Indian date when it is already tomorrow there", () => {
    // 01:00 on 6 Jan in India
    expect(backAt(at("2027-01-05T19:30:00Z"), 0, "18:00")).toBe("2027-01-06T12:30:00.000Z");
  });

  it("refuses what is not a time", () => {
    for (const bad of ["", "24:00", "6:00", "18:60"]) expect(backAt(NOW, 0, bad)).toBeNull();
  });

  it("starts on the first preset still ahead", () => {
    expect(firstBackChoice(NOW)).toEqual({ days: 0, time: "16:00" });
    expect(firstBackChoice(at("2027-01-05T16:00:00Z"))).toEqual({ days: 1, time: "16:00" });
  });
});

describe("fishing area", () => {
  it("is a circle of the asked size in kilometres", () => {
    const ring = circle([83, 16], 10);
    expect(ring).toHaveLength(32);
    const [east, north] = [ring[0], ring[8]];
    expect((north[1] - 16) * 111.32).toBeCloseTo(10, 5);
    expect((east[0] - 83) * 111.32 * Math.cos((16 * Math.PI) / 180)).toBeCloseTo(10, 5);
  });
});

describe("family view", () => {
  it("calls a boat late only once the trip is overdue", () => {
    expect(familyState(null)).toBe("none");
    expect(familyState(trip)).toBe("sea");
    expect(familyState({ ...trip, status: "overdue" })).toBe("late");
    expect(familyState({ ...trip, status: "returned" })).toBe("safe");
    expect(familyState({ ...trip, status: "cancelled" })).toBe("cancelled");
  });

  it("lists what happened in order, and marks what is still to come", () => {
    const search = { openedAt: "2027-01-05T07:30:00Z", reportedAt: "2027-01-05T07:30:00Z" };
    expect(timeline(trip, search, NOW).map((e) => [e.kind, e.ahead])).toEqual([
      ["left", false],
      ["position", false],
      ["reported", false],
      ["caseOpened", false],
      ["due", true],
    ]);
  });
});

describe("a report", () => {
  it("needs a reason, and words for 'other'", () => {
    expect(canSend({ reason: null, note: "" })).toBe(false);
    expect(canSend({ reason: "bad_weather", note: "" })).toBe(true);
    expect(canSend({ reason: "other", note: "  " })).toBe(false);
    expect(canSend({ reason: "other", note: "engine" })).toBe(true);
    expect(canSend({ reason: "no_contact", note: "x".repeat(201) })).toBe(false);
  });
});

describe("a position timed just before the trip", () => {
  it("still comes after leaving", () => {
    const trip: Trip = {
      id: "t",
      boatId: "b",
      status: "at_sea",
      crew: 4,
      departAt: "2027-01-01T04:00:10Z",
      dueAt: "2027-01-01T10:00:00Z",
      returnedAt: null,
      lastFix: { at: "2027-01-01T04:00:00Z", position: [83.4, 17.6] },
    };
    const kinds = timeline(trip, null, Date.parse(trip.departAt)).map((event) => event.kind);
    expect(kinds).toEqual(["left", "position", "due"]);
  });
});
