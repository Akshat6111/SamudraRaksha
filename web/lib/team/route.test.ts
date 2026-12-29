// @vitest-environment node
import { describe, expect, it } from "vitest";

import { sweepRoute } from "./route";
import { addPoint } from "./track";

// about 21 km west to east and 11 km south to north
const zone: [number, number][] = [
  [85, 15],
  [85.2, 15],
  [85.2, 15.1],
  [85, 15.1],
];

describe("sweepRoute", () => {
  const effort = { speedKmh: 20, hours: 4, widthKm: 1 };

  it("runs lanes along the longer side, there and back", () => {
    const route = sweepRoute(zone, effort);
    expect(route).toHaveLength(8); // 80 km of sailing over 21.5 km lanes
    expect([route[0][0], route[1][0], route[2][0], route[3][0]]).toEqual([85, 85.2, 85.2, 85]);
    expect(route[0][1]).toBeCloseTo(15.0125);
  });

  it("does not put lanes closer than the sweep width, and always gives one", () => {
    expect(sweepRoute(zone, { speedKmh: 20, hours: 100, widthKm: 4 })).toHaveLength(6);
    expect(sweepRoute(zone, { speedKmh: 1, hours: 1, widthKm: 1 })).toHaveLength(2);
  });
});

describe("addPoint", () => {
  it("leaves out a point that says nothing new", () => {
    const track = addPoint([], [85, 15, 0]);
    expect(addPoint(track, [85, 15.0001, 5])).toBe(track);
    expect(addPoint(track, [85, 15.001, 5])[0]).toHaveLength(2);
  });

  it("starts a new piece after a silence, so the gap is not drawn as a path", () => {
    expect(addPoint(addPoint([], [85, 15, 0]), [85.1, 15, 600])).toHaveLength(2);
  });
});
