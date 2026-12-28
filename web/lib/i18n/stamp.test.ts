// @vitest-environment node
import { describe, expect, it } from "vitest";

import { stamp } from "./stamp";

describe("stamp", () => {
  it("writes the day before the month, in Indian time", () => {
    expect(stamp("en", "2024-11-12T20:04:00Z")).toBe("13 Nov, 01:34");
    expect(stamp("en", "2024-11-12T20:04:00Z", false)).toBe("01:34");
  });
});
