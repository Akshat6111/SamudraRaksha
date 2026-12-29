import { describe, expect, it } from "vitest";

import { box, nearestHarbours, onInset, SIZE } from "./locator";

describe("the locator inset", () => {
  it("puts north at the top and keeps the sea off Andhra inside it", () => {
    const [x, y] = onInset([84, 16]);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(SIZE.width);
    expect(onInset([84, 18])[1]).toBeLessThan(y);
  });

  it("draws a box that can still be seen round a single point", () => {
    const got = box([[84, 16]]);
    expect(got.width).toBeCloseTo(1.2);
    expect(got.height).toBeCloseTo(1.2);
  });

  it("names the nearest harbours first", () => {
    expect(nearestHarbours([83.4, 17.7]).map((h) => h.name)[0]).toBe("Visakhapatnam");
    expect(nearestHarbours([83.4, 17.7])).toHaveLength(2);
  });
});
