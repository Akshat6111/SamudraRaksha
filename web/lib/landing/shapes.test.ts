import { describe, expect, it } from "vitest";

import { type Box, placeLabel, projector } from "./shapes";

const SIZE = { width: 400, height: 300 };
const PAD = { top: 20, bottom: 20, side: 20 };

describe("still-map shapes", () => {
  it("frames the points inside the padding, north up", () => {
    const at = projector(
      SIZE,
      [
        [80, 15],
        [82, 17],
      ],
      PAD,
    );
    const south = at([80, 15]);
    const north = at([82, 17]);
    expect(north[1]).toBeCloseTo(20, 0);
    expect(south[1]).toBeCloseTo(280, 0);
    expect((south[0] + north[0]) / 2).toBeCloseTo(200, 0);
  });

  it("puts a second label somewhere else, and gives up when there is no room", () => {
    const taken: Box[] = [];
    const first = placeLabel(SIZE, [200, 150], 60, taken);
    const second = placeLabel(SIZE, [200, 150], 60, taken);
    expect(second).not.toBeNull();
    expect([second?.x, second?.y]).not.toEqual([first?.x, first?.y]);
    expect(placeLabel({ width: 20, height: 20 }, [10, 10], 60, [])).toBeNull();
  });
});
