// @vitest-environment node
import { describe, expect, it } from "vitest";

import { odiaDate, stamp } from "./stamp";

describe("stamp", () => {
  it("writes the day before the month, in Indian time", () => {
    expect(stamp("en", "2024-11-12T20:04:00Z")).toBe("13 Nov, 01:34");
    expect(stamp("en", "2024-11-12T20:04:00Z", false)).toBe("01:34");
  });

  it("writes Odia months itself, since Chrome cannot", () => {
    expect(stamp("or", "2024-11-12T20:04:00Z")).toBe("13 ନଭେମ୍ବର, 01:34");
    expect(stamp("or", "2024-11-12T20:04:00Z", false)).toBe("01:34");
    expect(odiaDate("2024-11-12T20:04:00Z", { withYear: true })).toBe("13 ନଭେମ୍ବର 2024, 01:34");
  });
});
