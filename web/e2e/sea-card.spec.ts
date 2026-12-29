// The fisher's sea card on a real demo account, with the forecast reply made up here: the
// database is only read, and every write is blocked.

import { expect, type Page, test } from "@playwright/test";

import { password, signIn } from "./live";

test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(!password(), "DEMO_PASSWORD is not in the root .env: the sea card was NOT tested");

const HOUR = 3_600_000;
const SHOTS = process.env.SHOTS_DIR;

/** The same forecast for every harbour, made `age` hours ago. */
function rows(ids: string[], age: number, waveM: number) {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  return ids.map((harbour_id) => ({
    harbour_id,
    made_at: new Date(Date.now() - age * HOUR).toISOString(),
    starts_at: start.toISOString(),
    wave_m: Array<number>(72).fill(waveM),
    wind_kmh: Array<number>(72).fill(20),
    gust_kmh: Array<number>(72).fill(28),
  }));
}

async function answer(page: Page, ids: string[], reply: { age: number; waveM: number } | null) {
  await page.unroute("**/rest/v1/sea_forecasts*");
  await page.route("**/rest/v1/sea_forecasts*", (route) =>
    reply
      ? route.fulfill({ json: rows(ids, reply.age, reply.waveM) })
      : route.fulfill({ status: 404, json: { message: "no such table" } }),
  );
  await page.reload();
}

test("a level only from a fresh forecast, and always the official sources", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.route("**/rest/v1/**", (route) =>
    route.request().method() === "GET" ? route.fallback() : route.abort(),
  );
  const page = await signIn(context, "fisher1", /\/phone$/);
  const card = page.getByText("Sea today", { exact: false });
  await expect(card).toBeVisible({ timeout: 30_000 });
  // the harbours of this fisher's boats, as the page reads them
  const ids: string[] = [];
  const boats = page.waitForResponse((r) => r.url().includes("/rest/v1/boats"));
  await page.reload();
  for (const boat of (await (await boats).json()) as { harbour: { id: string } }[])
    ids.push(boat.harbour.id);

  const sources = async () => {
    await expect(page.getByRole("link", { name: "INCOIS" })).toBeVisible();
    await expect(page.getByRole("link", { name: "IMD" })).toBeVisible();
    await expect(page.getByText(/Not an official warning —/)).toBeVisible();
  };

  for (const [waveM, word] of [
    [0.6, "SAFE"],
    [1.6, "CAREFUL"],
    [3.1, "DANGER"],
  ] as const) {
    await answer(page, ids, { age: 1, waveM });
    await expect(page.getByRole("status").filter({ hasText: word })).toBeVisible({
      timeout: 30_000,
    });
    await sources();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/sea-${word}.png`, fullPage: true });
  }

  // the longest words on the smallest phone: nothing may spill sideways
  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByRole("button", { name: "తెలుగు" }).click();
  await expect(page.getByText("రాబోయే 24 గంటలు")).toBeVisible({ timeout: 30_000 });
  const spill = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(spill).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sea-telugu.png` });
  await page.getByRole("button", { name: "English" }).click();

  for (const reply of [{ age: 13, waveM: 0.6 }, null]) {
    await answer(page, ids, reply);
    await expect(page.getByText("Check the sea before you go")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/^(SAFE|CAREFUL|DANGER)$/)).toHaveCount(0);
    await sources();
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/sea-links.png`, fullPage: true });
});
