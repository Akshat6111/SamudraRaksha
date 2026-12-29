import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";

import type { SeaForecast } from "@/lib/sea/risk";
import messages from "@/messages/en.json";

import { SeaForecastCard } from "./sea-card";

const HOUR = 3_600_000;
const start = Date.parse("2026-01-10T00:00:00Z");
const now = start + 6 * HOUR;
const forecast: SeaForecast = {
  madeAt: new Date(now - HOUR).toISOString(),
  startsAt: new Date(start).toISOString(),
  waveM: Array<number>(72).fill(1.4),
  windKmh: Array<number>(72).fill(22),
  gustKmh: Array<number>(72).fill(31),
};

const show = (given?: SeaForecast, at = now) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <SeaForecastCard forecast={given} now={at} />
    </NextIntlClientProvider>,
  );

const expectSources = () => {
  expect(screen.getByRole("link", { name: "INCOIS" })).toBeDefined();
  expect(screen.getByRole("link", { name: "IMD" })).toBeDefined();
  expect(screen.getAllByText(/Not an official warning/).length).toBeGreaterThan(0);
};

describe("SeaForecastCard", () => {
  it("shows the level, its figures and the official sources", () => {
    show(forecast);
    expect(screen.getByRole("status").textContent).toBe("CAREFUL");
    expect(screen.getByText("1.4")).toBeDefined();
    expect(screen.getByText("31")).toBeDefined();
    expect(screen.getByText("Next 24 hours")).toBeDefined();
    expect(screen.getByText(/^Updated /)).toBeDefined();
    expectSources();
  });

  it.each([
    ["no forecast", undefined, now],
    ["an old forecast", forecast, now + 12 * HOUR],
    ["a forecast with a hole", { ...forecast, waveM: [...forecast.waveM.slice(0, 20)] }, now],
  ])("shows no level for %s, only the sources", (_, given, at) => {
    show(given, at);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("Check the sea before you go")).toBeDefined();
    expectSources();
  });
});
