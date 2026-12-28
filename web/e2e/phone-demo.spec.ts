import { expect, type Locator, type Page, test } from "@playwright/test";

/** Set SHOTS_DIR to keep a picture of each screen. */
const SHOTS = process.env.SHOTS_DIR;

const PHONES = [
  { width: 390, height: 844 },
  { width: 360, height: 640 },
];

/** Anything a demo must never do: read or write data, call the drift API, ask for push or GPS. */
async function watch(page: Page) {
  const reached: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    // the map's own public files also live in Supabase Storage, and are no one's data
    if (/\/storage\/v1\/object\/public\/map\//.test(url)) return;
    if (/supabase\.|onrender\.com|\/drift-api|push/.test(url)) reached.push(url);
  });
  await page.addInitScript(() => {
    const asked = () => ((window as unknown as { askedGps: boolean }).askedGps = true);
    navigator.geolocation.getCurrentPosition = asked;
    navigator.geolocation.watchPosition = () => (asked(), 0);
  });
  return async () => {
    expect(reached).toEqual([]);
    expect(await page.evaluate(() => (window as { askedGps?: boolean }).askedGps)).toBeFalsy();
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  };
}

async function tryAs(page: Page, role: "Fisherman" | "Family") {
  await page.goto("/signin");
  await page.getByText("Demo accounts").click();
  await page.getByRole("button", { name: role, exact: true }).click();
  await expect(page).toHaveURL(/\/phone$/);
}

async function shot(page: Page, name: string, badge = "Demo") {
  const { width } = page.viewportSize()!;
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide, `${name} scrolls sideways`).toBeLessThanOrEqual(width);
  await expect(page.getByText(badge, { exact: true })).toBeAttached();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${width}-${name}.png`, fullPage: true });
}

/** The main button is wholly on screen, and what is scrolled to the end sits above it. */
async function stickyClear(page: Page, button: string, last: Locator) {
  const main = page.getByRole("button", { name: button, exact: true });
  await expect(main).toBeInViewport({ ratio: 1 });
  await last.scrollIntoViewIfNeeded();
  await expect(main).toBeInViewport({ ratio: 1 });
  const [above, below] = [await last.boundingBox(), await main.boundingBox()];
  expect(above!.y + above!.height, `${button} covers the content`).toBeLessThanOrEqual(below!.y);
}

const drawn = (page: Page) =>
  expect(page.locator('[data-drawn="true"]')).toBeVisible({ timeout: 30_000 });

for (const viewport of PHONES) {
  test.describe(`at ${viewport.width} x ${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("the fisher's demo trip, start to back safe", async ({ page }) => {
      const stayedPrivate = await watch(page);
      await tryAs(page, "Fisherman");
      await expect(page.getByRole("status").filter({ hasText: "SAFE" })).toBeVisible();
      await page.getByRole("button", { name: "DANGER" }).click();
      await expect(page.getByText("3.2 m")).toBeVisible();
      await page.getByRole("button", { name: "SAFE", exact: true }).click();
      await shot(page, "fisher-1-home");

      await page.getByRole("button", { name: "Start trip" }).click();
      await page.getByRole("button", { name: "More" }).click();
      await page.getByRole("button", { name: "Tomorrow" }).click();
      await drawn(page);
      const map = page.getByRole("region", { name: "Map for choosing the fishing area" });
      await map.click({ position: { x: 220, y: 170 } });
      await expect(page.getByText("Area: 8 km around")).toBeVisible();
      await page.getByRole("button", { name: "Bigger area" }).click();
      await expect(page.getByText("Area: 10 km around")).toBeVisible();
      await page.waitForTimeout(500);
      await shot(page, "fisher-2-start");
      await stickyClear(page, "Confirm trip", page.getByRole("button", { name: "Bigger area" }));
      await shot(page, "fisher-2b-start-end");
      await page.getByRole("button", { name: "Confirm trip" }).click();

      await expect(page.getByText("Location sent 2 min ago")).toBeVisible();
      await drawn(page);
      await page.context().grantPermissions(["screen-wake-lock"]);
      const screenOn = page.getByRole("switch", { name: /Keep screen on/ });
      await expect(screenOn).toHaveAttribute("aria-checked", "false");
      await shot(page, "fisher-3-at-sea");
      await screenOn.click();
      // a refused lock turns the switch off again and says so, so wait before believing it
      await page.waitForTimeout(500);
      await expect(screenOn).toHaveAttribute("aria-checked", "true");
      await expect(
        page.getByText("The screen could not be kept on.", { exact: false }),
      ).toHaveCount(0);
      await screenOn.click();
      await expect(screenOn).toHaveAttribute("aria-checked", "false");
      await stickyClear(
        page,
        "I’m back safe",
        page.getByRole("group", { name: "Demo only: show" }),
      );
      await shot(page, "fisher-3b-at-sea-end");
      await page.getByRole("button", { name: "No signal" }).click();
      await expect(page.getByText("No signal — will send when back")).toBeVisible();

      await page.getByRole("button", { name: "I’m back safe" }).click();
      await page.getByRole("button", { name: "Not yet" }).click();
      await expect(page.getByText("Location", { exact: false }).first()).toBeVisible();
      await page.getByRole("button", { name: "I’m back safe" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "I’m back safe" }).click();
      await expect(page.getByRole("heading", { name: "Welcome back, Ravi" })).toBeVisible();
      await expect(page.getByText(/^\d\d:\d\d$/)).toBeInViewport({ ratio: 1 });
      await shot(page, "fisher-4-back");
      await page.getByRole("button", { name: "New trip" }).click();
      await expect(page.getByRole("button", { name: "Start trip" })).toBeVisible();
      await stayedPrivate();
    });

    test("the family's demo: at sea, a report, late and back safe", async ({ page }) => {
      const stayedPrivate = await watch(page);
      await tryAs(page, "Family");
      await expect(page.getByRole("heading", { name: "At sea" })).toBeVisible();
      await shot(page, "family-1-sea");

      await page.getByRole("button", { name: "Report a problem" }).click();
      const dialog = page.getByRole("dialog");
      const send = dialog.getByRole("button", { name: "Send report" });
      await expect(send).toBeDisabled();
      await dialog.getByLabel("Other").check();
      await expect(send).toBeDisabled();
      await dialog.getByLabel("Tell us in a few words").fill("Engine trouble");
      await expect(send).toBeEnabled();
      await shot(page, "family-2-report");
      await send.click();
      await expect(page.getByText(/^Problem reported ·/)).toBeVisible();
      await expect(page.getByRole("heading", { name: "At sea" })).toBeVisible();
      await shot(page, "family-3-reported");

      await page.getByRole("button", { name: "Late", exact: true }).click();
      await expect(page.getByText(/^Search started · .*\d\d:\d\d$/)).toBeVisible();
      await expect(page.getByRole("button", { name: /Report a problem|Not back yet/ })).toHaveCount(
        0,
      );
      await page.getByRole("button", { name: "Add information" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
      for (const row of await page.getByRole("listitem").locator("time").all()) {
        await expect(row).toHaveText(/^\d{1,2} \w{3}, \d\d:\d\d$/);
      }
      await page.getByRole("button", { name: "Call Coast Guard 1554" }).click();
      await expect(page.getByText("Demo: no call is made.")).toBeVisible();
      await shot(page, "family-4-late");

      await page.getByRole("button", { name: "Back safe", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Back safe" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Report|Not back/ })).toHaveCount(0);
      await shot(page, "family-5-safe");

      await page.getByRole("button", { name: "తెలుగు" }).click();
      await expect(page.getByRole("heading", { name: "క్షేమంగా వచ్చారు" })).toBeVisible();
      await shot(page, "family-6-telugu", "డెమో");
      await stayedPrivate();
    });
  });
}
