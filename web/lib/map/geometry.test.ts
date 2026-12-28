// @vitest-environment node
import { describe, expect, it } from "vitest";

import { fit, landTest, LOOP_POINTS, type LngLat, middle, shore, smooth } from "./geometry";

const square = (x: number, y: number, r: number): LngLat[] => [
  [x - r, y - r],
  [x + r, y - r],
  [x + r, y + r],
  [x - r, y + r],
  [x - r, y - r],
];

describe("smooth", () => {
  it("keeps the largest loop, with a fixed number of points from the east", () => {
    const out = smooth([square(0, 0, 0.1), square(10, 10, 1)]);
    expect(out).toHaveLength(LOOP_POINTS);
    const [x, y] = middle(out);
    expect(x).toBeCloseTo(10, 1);
    expect(y).toBeCloseTo(10, 1);
    expect(out[0][0]).toBe(Math.max(...out.map((p) => p[0])));
  });
});

describe("fit", () => {
  it("centres the camera on the points and respects the zoom limit", () => {
    const size = { width: 800, height: 600 };
    const none = { top: 0, bottom: 0, side: 0 };
    const view = fit(
      size,
      [
        [80, 16],
        [84, 16],
      ],
      none,
    );
    expect(view.center[0]).toBeCloseTo(82);
    expect(view.center[1]).toBeCloseTo(16);
    expect(fit(size, [[82, 16]], none).zoom).toBe(9);
  });

  it("gives numbers for a map that is not laid out yet", () => {
    const view = fit(
      { width: 0, height: 0 },
      [
        [80, 14],
        [84, 18],
      ],
      { top: 40, bottom: 40, side: 40 },
    );
    expect(view.center.every(Number.isFinite)).toBe(true);
    expect(Number.isFinite(view.zoom)).toBe(true);
  });

  it("moves the centre south when the top margin is larger", () => {
    const size = { width: 800, height: 600 };
    const points: LngLat[] = [
      [80, 14],
      [84, 18],
    ];
    const even = fit(size, points, { top: 50, bottom: 50, side: 0 });
    const topHeavy = fit(size, points, { top: 100, bottom: 0, side: 0 });
    expect(topHeavy.center[1]).toBeGreaterThan(even.center[1]);
  });
});

describe("land", () => {
  const onLand = landTest([square(0, 0, 1)]);

  it("tells land from sea", () => {
    expect(onLand([0.5, 0.5])).toBe(true);
    expect(onLand([2, 0])).toBe(false);
  });

  it("puts the beaching label on the coast", () => {
    const outline = square(1, 0, 0.5);
    const at = shore([outline], [[0.6, 0]], onLand);
    expect(at[0]).toBeCloseTo(1, 1);
    expect(onLand(at)).toBe(false);
  });
});
