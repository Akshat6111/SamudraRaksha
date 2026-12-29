import { expect, test } from "@playwright/test";

/** Set SHOTS_DIR to keep a picture of each screen. */
const SHOTS = process.env.SHOTS_DIR;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("the demo search team works without a server", async ({ page }) => {
  const reached: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    // the map's own public files also live in Supabase Storage, and are no one's data
    if (/\/storage\/v1\/object\/public\/map\//.test(url)) return;
    if (/supabase\.|onrender\.com|\/drift-api/.test(url)) reached.push(url);
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const asked = () => ((window as unknown as { askedGps: boolean }).askedGps = true);
    navigator.geolocation.watchPosition = () => (asked(), 0);
  });
  const shot = async (name: string) => {
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide, `${name} scrolls sideways`).toBeLessThanOrEqual(390);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/team-demo-${name}.png` });
  };

  await page.goto("/signin");
  await page.getByText("Demo accounts").click();
  await page.getByRole("button", { name: "Search team", exact: true }).click();
  await expect(page.getByText("Zone A · DEMO-007")).toBeVisible();
  await expect(page.getByText("Demo", { exact: true })).toBeVisible();
  await expect(page.locator("[data-drawn]")).toBeAttached({ timeout: 30_000 });
  await shot("1-zone");

  // no signal: the sighting and the finished sweep wait
  await page.getByRole("button", { name: "No signal" }).click();
  await page.getByRole("button", { name: "Start sweep" }).click();
  await page.waitForTimeout(4_000);
  await shot("2-sweeping");
  await page.getByRole("button", { name: "Finish sweep" }).click();
  await page.getByRole("button", { name: "Yes, send" }).click();
  await expect(page.getByRole("button", { name: "Report waiting to send" })).toBeDisabled();
  await page.getByRole("button", { name: "Report sighting" }).click();
  await shot("3-sighting");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("3 waiting to send")).toBeVisible();

  await page.getByRole("button", { name: /3 waiting to send/ }).click();
  await expect(page.getByText("Waiting to send", { exact: true })).toHaveCount(3);
  await shot("4-waiting");
  await page.getByRole("button", { name: "Signal", exact: true }).click();
  await expect(page.getByText("Sent", { exact: true })).toHaveCount(3, { timeout: 15_000 });
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Report sent" })).toBeDisabled();
  await shot("5-sent");

  expect(reached).toEqual([]);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => (window as { askedGps?: boolean }).askedGps)).toBeFalsy();
});
