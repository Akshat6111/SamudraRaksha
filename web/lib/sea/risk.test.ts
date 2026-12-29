import { describe, expect, it } from "vitest";

import cases from "./cases.json";
import { assess, levelOf, type SeaForecast } from "./risk";

const HOUR = 3_600_000;
const start = Date.parse("2026-01-10T00:00:00Z");
const now = start + 5.5 * HOUR;

const hours = (value: number, n = 72) => Array<number | null>(n).fill(value);
const forecast = (over: Partial<SeaForecast> = {}): SeaForecast => ({
  madeAt: new Date(start + 3 * HOUR).toISOString(),
  startsAt: new Date(start).toISOString(),
  waveM: hours(0.6),
  windKmh: hours(12),
  gustKmh: hours(18),
  ...over,
});
const spike = (at: number, value: number | null, base = 0.6) => {
  const all = hours(base);
  all[at] = value;
  return all;
};

describe("levelOf", () => {
  it.each(cases)("$waveM m, $windKmh and $gustKmh km/h is $level", (c) => {
    expect(levelOf(c.waveM, c.windKmh, c.gustKmh)).toBe(c.level);
  });
});

describe("assess", () => {
  it("gives the worst of the next 24 hours", () => {
    expect(assess(forecast({ waveM: spike(20, 1.83) }), now)).toEqual({
      level: "careful",
      waveM: 1.9,
      windKmh: 12,
      gustKmh: 18,
      madeAt: forecast().madeAt,
    });
  });

  it("counts both ends of the window and nothing outside it", () => {
    const level = (at: number) => assess(forecast({ waveM: spike(at, 3) }), now)?.level;
    expect(level(5)).toBe("danger");
    expect(level(30)).toBe("danger");
    expect(level(4)).toBe("safe");
    expect(level(31)).toBe("safe");
  });

  it("shows no level for a forecast that is missing or old", () => {
    expect(assess(null, now)).toBeNull();
    expect(assess(undefined, now)).toBeNull();
    expect(assess(forecast(), start + 15 * HOUR)?.level).toBe("safe");
    expect(assess(forecast(), start + 15 * HOUR + 1)).toBeNull();
  });

  it("shows no level for a forecast dated ahead of the clock or with bad dates", () => {
    expect(assess(forecast(), start + 2 * HOUR)).toBeNull();
    expect(assess(forecast({ madeAt: "soon" }), now)).toBeNull();
    expect(assess(forecast({ startsAt: "" }), now)).toBeNull();
  });

  it("shows no level unless the next 24 hours are all there", () => {
    expect(assess(forecast({ waveM: hours(0.6, 30) }), now)).toBeNull();
    expect(assess(forecast({ gustKmh: hours(18, 31) }), now)?.level).toBe("safe");
    expect(assess(forecast({ startsAt: new Date(now + HOUR).toISOString() }), now)).toBeNull();
  });

  it.each([null, Number.NaN, -1, 31])("shows no level when an hour reads %s", (bad) => {
    expect(assess(forecast({ waveM: spike(10, bad) }), now)).toBeNull();
  });
});
