// The only place the app decides a sea-risk level. The limits and their sources are in
// docs/DECISIONS.md. This is not an official warning.

import limits from "./thresholds.json";

export type SeaLevel = "safe" | "careful" | "danger";

/** One harbour's forecast, one value an hour from `startsAt`. */
export type SeaForecast = {
  madeAt: string;
  startsAt: string;
  waveM: (number | null)[];
  windKmh: (number | null)[];
  gustKmh: (number | null)[];
};

/** The worst of the next 24 hours, rounded as it is shown, and the level it gives. */
export type Outlook = {
  level: SeaLevel;
  waveM: number;
  windKmh: number;
  gustKmh: number;
  madeAt: string;
};

const HOUR = 3_600_000;
/** How far ahead of this phone's clock a forecast may be dated before it is not trusted. */
const CLOCK_SLACK = 10 * 60_000;

/** Rounds up, so the figure on screen is never below the forecast's. */
const roundUp = (value: number, places: number) =>
  Math.ceil(value * 10 ** places - 1e-9) / 10 ** places;

/** The highest value of the hours asked for, or null unless every one is there and believable. */
function highest(values: (number | null)[], first: number, last: number, most: number) {
  let top = 0;
  for (let i = first; i <= last; i++) {
    const value = values[i];
    if (typeof value !== "number" || !(value >= 0 && value <= most)) return null;
    top = Math.max(top, value);
  }
  return top;
}

export function levelOf(waveM: number, windKmh: number, gustKmh: number): SeaLevel {
  const wave = roundUp(waveM, 1);
  const wind = roundUp(Math.max(windKmh, gustKmh), 0);
  if (wave >= limits.danger.waveM || wind >= limits.danger.windKmh) return "danger";
  if (wave >= limits.careful.waveM || wind >= limits.careful.windKmh) return "careful";
  return "safe";
}

/**
 * The outlook for the 24 hours from `now`, or null when there is nothing to trust: no forecast,
 * one that is too old or does not reach far enough, or any hour missing. Null shows no level.
 */
export function assess(forecast: SeaForecast | null | undefined, now: number): Outlook | null {
  if (!forecast) return null;
  const made = Date.parse(forecast.madeAt);
  const start = Date.parse(forecast.startsAt);
  const age = now - made;
  if (!(age >= -CLOCK_SLACK && age <= limits.maxAgeHours * HOUR)) return null;
  const first = Math.floor((now - start) / HOUR);
  const last = Math.ceil((now - start) / HOUR) + limits.windowHours;
  const { waveM, windKmh, gustKmh } = forecast;
  if (!(first >= 0 && last < Math.min(waveM.length, windKmh.length, gustKmh.length))) return null;

  const wave = highest(waveM, first, last, limits.believable.waveM);
  const wind = highest(windKmh, first, last, limits.believable.windKmh);
  const gust = highest(gustKmh, first, last, limits.believable.windKmh);
  if (wave === null || wind === null || gust === null) return null;
  return {
    level: levelOf(wave, wind, gust),
    waveM: roundUp(wave, 1),
    windKmh: roundUp(wind, 0),
    gustKmh: roundUp(gust, 0),
    madeAt: forecast.madeAt,
  };
}
