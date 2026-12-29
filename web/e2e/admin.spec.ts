import { expect, test } from "@playwright/test";

import { DEMO_COOKIE } from "../lib/auth/demo";

const SHOTS = process.env.SHOTS_DIR;

test("the demo admin adds, changes and disables, and nothing leaves the page", async ({
  page,
  context,
}) => {
  await context.addCookies([{ name: DEMO_COOKIE, value: "admin", url: "http://localhost:3100" }]);
  const calls: string[] = [];
  page.on("request", (request) => calls.push(request.url()));
  await page.goto("/admin");

  await page.getByRole("button", { name: "Boats 6" }).click();
  await page.getByRole("button", { name: "Add boat" }).click();
  await page.getByLabel("Boat", { exact: true }).fill("DEMO-099");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: /DEMO-099/ })).toContainText("Active");

  await page.getByRole("button", { name: "Disable DEMO-099" }).click();
  await expect(page.getByRole("row", { name: /DEMO-099/ })).toContainText("Disabled");
  await expect(page.getByRole("button", { name: "Boats 7" })).toBeVisible();

  await page.getByRole("button", { name: "Edit DEMO-007" }).click();
  await page.getByLabel("Owner").fill("Padma");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: /DEMO-007/ })).toContainText("Padma");

  await page.getByRole("searchbox", { name: "Search" }).fill("paradip");
  await expect(page.getByRole("row")).toHaveCount(2); // the head and one boat
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-1440.png` });

  await page.getByRole("searchbox").fill("");
  await page.setViewportSize({ width: 360, height: 740 });
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(sideways).toBeLessThanOrEqual(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/admin-360.png` });
  expect(calls.filter((url) => /supabase\.co/.test(url))).toEqual([]);
});
