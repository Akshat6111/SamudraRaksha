// The harbour officer's page: the demo's made-up boats, then the demo officer's account on the
// live project with one late trip made for the test and removed after it.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

import { expect, type Page, test } from "@playwright/test";

import { DEMO_COOKIE } from "../lib/auth/demo";

function password(): string {
  try {
    return parseEnv(readFileSync(resolve("../.env"), "utf8")).DEMO_PASSWORD ?? "";
  } catch {
    return "";
  }
}

// nothing from a sign-in is recorded to disk
test.use({ trace: "off", screenshot: "off", video: "off" });

const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/harbour-${name}.png`, fullPage: true });
};
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("the demo officer sees today's boats and calls no database", async ({ page, context }) => {
  await context.addCookies([
    { name: DEMO_COOKIE, value: "harbour_officer", url: "http://localhost:3100" },
  ]);
  const calls: string[] = [];
  page.on("request", (request) => calls.push(request.url()));
  await page.goto("/harbour");
  await expect(page.getByRole("heading", { name: "Kakinada harbour" })).toBeAttached();
  for (const tab of ["Left today 6", "At sea 3", "Back 2", "Late 2"]) {
    await expect(page.getByRole("button", { name: tab })).toBeVisible();
  }
  await shot(page, "demo-1440");
  await page.getByRole("button", { name: "Late 2" }).click();
  await expect(page.getByRole("row", { name: /DEMO-007/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /DEMO-005/ })).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await shot(page, "demo-360");
  expect(calls.filter((url) => /supabase\.co/.test(url))).toEqual([]);
});

test.describe("the live project", () => {
  test.skip(!password(), "DEMO_PASSWORD is not in the root .env: the real page was NOT tested");
  const PYTHON = resolve("../api/.venv/Scripts/python");
  let tripId = "";
  let regNo = "";

  test.beforeAll(() => {
    const made = execFileSync(PYTHON, [
      resolve("../scripts/make_late_trip.py"),
      "6",
      "Visakhapatnam",
    ]);
    [tripId, regNo] = made.toString().trim().split(" ");
  });

  test.afterAll(() => {
    if (tripId) execFileSync(PYTHON, [resolve("../scripts/remove_test_trips.py"), tripId]);
  });

  test("the officer sees a late trip of their harbour and can change nothing", async ({ page }) => {
    await page.route("**/auth/v1/token?grant_type=password", (route) =>
      route.continue({ postData: { ...route.request().postDataJSON(), password: password() } }),
    );
    await page.goto("/signin");
    await page.getByRole("button", { name: "Officers and admin" }).click();
    await page.getByLabel("Email").fill("demo-officer@example.com");
    await page.getByLabel("Password").fill("stand-in");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/harbour$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Visakhapatnam harbour" })).toBeAttached();
    await page.getByRole("button", { name: /^Late \d/ }).click();
    const row = page.getByRole("row", { name: new RegExp(regNo) });
    await expect(row).toContainText("4 on board");
    await expect(row).toContainText("Last GPS fix");
    await expect(row).toContainText("17.200° N, 83.900° E");
    // read only: the tabs, the language and sign out are all there is to press
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await shot(page, "real-1440");
    await page.getByRole("button", { name: "Sign out" }).click();
  });
});
