import { expect, type Page, test } from "@playwright/test";

/** Elements the motion has hidden and not yet brought in. */
const hidden = (page: Page) =>
  page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter(
        (node) => node.style.opacity === "0",
      ).length,
  );

async function scrollThrough(page: Page) {
  const height = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < height; y += 500) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(120);
  }
}

test("every section is there and the small demos work", async ({ page }) => {
  await page.goto("/");
  for (const name of [
    "From harbour to rescue",
    "Checked against a buoy that really drifted",
    "Try it on a demo case",
  ]) {
    await expect(page.getByRole("heading", { name })).toBeAttached();
  }

  await page.getByRole("button", { name: "Start trip" }).click();
  await expect(page.getByRole("button", { name: "I’m back safe" })).toBeVisible();

  await page.getByRole("button", { name: "Back safe", exact: true }).click();
  await expect(page.getByText("Ravi is back safe")).toBeVisible();
  await page.getByRole("button", { name: "తెలుగు" }).first().click();
  await expect(page.getByText("రవి క్షేమంగా తిరిగొచ్చారు")).toBeVisible();

  const before = page.getByText("42% chance that any team finds the boat.");
  await expect(before).toBeVisible();
  await page.getByRole("button", { name: "Nothing found in A" }).click();
  await expect(page.getByText(/42% before, \d+% now/)).toBeVisible();

  const slider = page.getByRole("slider", { name: "Hours of the real drift" });
  await slider.fill("12");
  await expect(page.getByText("+12 h", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "All the test results" })).toHaveAttribute(
    "href",
    "/proof",
  );
});

test("the hero window plays the demo drift", async ({ page }) => {
  await page.goto("/");
  const window = page.getByRole("region", { name: "Control room, demo" });
  await expect(window.locator("[data-drawn]")).toBeVisible({ timeout: 45_000 });
  await expect(window.getByRole("heading", { name: "Sri Lakshmi" })).toBeVisible();
  await expect(window.getByText("Sample data")).toBeVisible();
  await expect(page.getByText(/DEMO-\d/)).toHaveCount(0);
  await window.getByRole("slider").fill("24");
  await expect(window.getByText("Likely area (50%) at 13 Nov, 17:30")).toBeVisible();
});

test("there is only ever one live map, and the small ones become pictures", async ({ page }) => {
  await page.goto("/");
  await scrollThrough(page);
  await expect(page.locator("[data-drawn]")).toHaveCount(5, { timeout: 45_000 });
  // a live MapLibre canvas has a WebGL context; a frozen picture does not
  const live = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLCanvasElement>("canvas.maplibregl-canvas")].filter(
          (canvas) => canvas.tabIndex >= 0,
        ).length,
    );
  await expect.poll(live, { timeout: 30_000 }).toBeLessThanOrEqual(1);
});

test("sections rise in as they are reached and the number lands on 938", async ({ page }) => {
  await page.goto("/");
  await expect.poll(() => hidden(page)).toBeGreaterThan(5);
  await scrollThrough(page);
  await expect.poll(() => hidden(page)).toBe(0);
  await expect(page.locator("[data-count]")).toHaveText("938");
});

test("reduced motion hides nothing and counts nothing", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(await hidden(page)).toBe(0);
  await expect(page.locator("[data-count]")).toHaveText("938");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe(
    "auto",
  );
  await context.close();
});

test("without JavaScript the whole page can be read", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator("[data-count]")).toHaveText("938");
  await expect(page.getByText("Patrol boat A")).toBeVisible();
  await expect(page.getByText("16.5 km")).toBeVisible();
  await context.close();
});

test("with no map tiles the page and its shapes still show", async ({ page }) => {
  await page.route("**/storage/v1/object/public/map/**", (route) => route.abort());
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await scrollThrough(page);
  await expect(page.getByText("Circle 4,674")).toBeVisible();
  await expect(page.getByText("Fishing area", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a phone opens the sections from a menu, and the keyboard lights a bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Page sections" }).click();
  await page
    .getByRole("navigation", { name: "Page sections" })
    .getByRole("link", { name: "Proof" })
    .click();
  await expect(page).toHaveURL(/#proof$/);
  await expect(page.locator("#sections")).toBeHidden();
  const bar = page.locator("[tabindex='0']").filter({ hasText: "SamudraRaksha AI" });
  await bar.focus();
  await expect(bar).toBeFocused();
});

test("on a phone the live map waits for the first touch", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto("/");
  const hero = page.getByRole("region", { name: "Control room, demo" });
  await page.waitForTimeout(2500);
  await expect(hero.locator("[data-drawn]")).toHaveCount(0);
  // a still picture stands in until then
  await expect(hero.locator("[data-poster]")).toBeVisible();
  await hero.scrollIntoViewIfNeeded();
  await page.touchscreen.tap(200, 700);
  await expect(hero.locator("[data-drawn]")).toBeVisible({ timeout: 45_000 });
  await expect(hero.locator("[data-poster]")).toHaveCount(0);
  await context.close();
});

test("a phone keeps the still picture when the map tiles cannot be had", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.route("**/storage/v1/object/public/map/**", (route) => route.abort());
  await page.goto("/");
  const hero = page.getByRole("region", { name: "Control room, demo" });
  await hero.scrollIntoViewIfNeeded();
  await page.touchscreen.tap(200, 700);
  await expect(hero.locator("[data-drawn]")).toBeVisible({ timeout: 45_000 });
  await expect(hero.locator("[data-poster]")).toBeVisible();
  await context.close();
});
