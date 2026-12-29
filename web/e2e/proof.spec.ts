import { expect, test } from "@playwright/test";

test("the accuracy page is public and states its limits", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => calls.push(request.url()));
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/proof");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How accurate is it?");
  await expect(page.getByText("938 km²").first()).toBeVisible();
  await expect(page.getByText("4,674 km²").first()).toBeVisible();
  await expect(page.getByText("These are drifting buoys, not boats")).toBeVisible();
  await expect(page.getByText("the AI did not beat physics")).toBeVisible();
  expect(calls.filter((url) => /supabase\.co|onrender\.com/.test(url))).toEqual([]);
  // a link inside a link once broke hydration here
  expect(errors).toEqual([]);
});

test("it fits a narrow phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/proof");
  const extra = await page.evaluate(() => document.body.scrollWidth - window.innerWidth);
  expect(extra).toBeLessThanOrEqual(0);
});
