// The replay page: the whole flow on a laptop and a phone, with the verdicts checked against the
// data file, and no database or drift API call.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test } from "@playwright/test";

import type { Replay, ReplayIndex } from "../lib/replay/data";

const read = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve("public/replay", `${name}.json`), "utf8"));

const index = read<ReplayIndex>("index");
const SHOTS = process.env.SHOTS_DIR;

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`a buoy is run, then revealed, at ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const calls: string[] = [];
    page.on("request", (request) => {
      const url = request.url();
      // the map's own tiles are public files; everything else of Supabase's is data
      if (url.includes("/storage/v1/object/public/map/")) return;
      if (/supabase\.co|\/drift-api\//.test(url)) calls.push(url);
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto("/replay");
    await expect(page.locator("[data-drawn]")).toBeAttached({ timeout: 30_000 });
    await expect(page.getByRole("img", { name: /east coast/ })).toBeVisible();
    // the worst forecast is on the list, so a miss is shown too
    const worst = index.buoys[index.buoys.length - 1].buoy;
    for (const buoy of [index.buoys[0].buoy, worst]) {
      const data = read<Replay>(buoy);
      await page.getByRole("button", { name: new RegExp(`Buoy ${buoy.slice(-6)}`) }).click();
      await expect(page.getByRole("heading", { name: `Buoy ${buoy}` })).toBeVisible();
      const reveal = page.getByRole("button", { name: "Reveal the real track" });
      await expect(reveal).toBeDisabled();
      await expect(page.getByRole("cell")).toHaveCount(0);
      await page.getByRole("button", { name: "Run forecast" }).click();
      await reveal.click();
      // the slider is moved to the end, so the big figure is the 72 h one
      await page.getByRole("slider").fill("72");
      const last = data.frames[data.frames.length - 1];
      await expect(page.getByText("at +72 h")).toBeVisible();
      await expect(
        page.getByText(`${last.inside90 ? "Inside" : "Outside"} the 90% area`, { exact: true }),
      ).toBeVisible();
      for (const hour of [24, 48, 72]) {
        const frame = data.frames.find((item) => item.hour === hour)!;
        const row = page.getByRole("row", { name: new RegExp(`^${hour} h`) });
        await expect(row.locator("[data-inside50]")).toHaveText(
          frame.inside50 ? "Inside" : "Outside",
        );
        await expect(row.locator("[data-inside90]")).toHaveText(
          frame.inside90 ? "Inside" : "Outside",
        );
        await expect(row.getByRole("cell").first()).toHaveText(
          `${new Intl.NumberFormat("en").format(frame.errorKm)} km`,
        );
      }
      if (SHOTS) {
        await page.waitForTimeout(1_500);
        await page.screenshot({ path: `${SHOTS}/replay-${width}-${buoy.slice(-6)}.png` });
      }
    }
    expect(calls).toEqual([]);
    expect(errors).toEqual([]);
  });
}
