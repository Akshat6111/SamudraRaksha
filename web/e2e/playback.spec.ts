import { expect, type Page, test } from "@playwright/test";

import { crossings } from "../lib/map/crossings";

type Ring = [number, number][];
type Drawn = { inner: Ring; outer: Ring };

/** Keep a copy of the curves the drift canvas really draws, as screen points. */
function record() {
  const context = CanvasRenderingContext2D.prototype;
  const { beginPath, moveTo, quadraticCurveTo, fill, stroke } = context;
  const drawn = { inner: [] as number[][], outer: [] as number[][] };
  let path: number[][] = [];
  Object.assign(window, { drawn });
  context.beginPath = function () {
    path = [];
    beginPath.call(this);
  };
  context.moveTo = function (x, y) {
    path.push([x, y]);
    moveTo.call(this, x, y);
  };
  context.quadraticCurveTo = function (cx, cy, x, y) {
    const [fx, fy] = path[path.length - 1];
    for (const t of [0.5, 1]) {
      const u = 1 - t;
      path.push([u * u * fx + 2 * u * t * cx + t * t * x, u * u * fy + 2 * u * t * cy + t * t * y]);
    }
    quadraticCurveTo.call(this, cx, cy, x, y);
  };
  // the 50% area is the only gradient fill, the 90% one the first 5-4 dashed stroke after it
  let wantsOuter = false;
  context.fill = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    if (this.fillStyle instanceof CanvasGradient) {
      drawn.inner = path.slice(0, -1);
      wantsOuter = true;
    }
    (fill as (...a: unknown[]) => void).apply(this, args);
  };
  context.stroke = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    if (wantsOuter && this.getLineDash().join() === "5,4") {
      drawn.outer = path.slice(0, -1);
      wantsOuter = false;
    }
    (stroke as (...a: unknown[]) => void).apply(this, args);
  };
}

/** How far the outline turns inwards in all, in degrees: a new hook or dent makes it jump. */
function dent(ring: Ring) {
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const [a, b, c] = [0, 1, 2].map((k) => ring[(i + k) % ring.length]);
    const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    const turn = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    if (turn > 0) total += turn; // screen y points down, so inward turns are positive
  }
  return (total * 180) / Math.PI;
}

const whereIsTheMap = async (page: Page) => {
  const box = await page.locator(".mk-tag").boundingBox();
  return `${box?.x.toFixed(1)},${box?.y.toFixed(1)}`;
};

async function open(page: Page, boat: string) {
  await page.addInitScript(record);
  await page.goto("/demo");
  await expect(page.locator("[data-drawn]")).toBeVisible({ timeout: 45_000 });
  await page.getByRole("button", { name: new RegExp(boat) }).click();
  await page.waitForTimeout(1500); // the one camera move, to the chosen boat
}

const frameDrawn = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Drawn>((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => done((window as unknown as { drawn: Drawn }).drawn)),
        ),
      ),
  );

for (const boat of ["DEMO-007", "DEMO-011"]) {
  test(`${boat}: every half hour of drift is a clean shape and the map stays still`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await open(page, boat);
    const slider = page.getByRole("slider");
    await slider.evaluate((input) => input.setAttribute("step", "0.5"));
    const camera = await whereIsTheMap(page);
    const faults: string[] = [];
    let before: { inner: number; outer: number } | undefined;
    let biggest = 0;
    for (let half = 1; half <= 144; half++) {
      await slider.fill("0"); // so that the same rounded value still counts as a change
      await slider.fill(String(half / 2));
      const { inner, outer } = await frameDrawn(page);
      const hour = `+${half / 2} h`;
      if (crossings(inner) || crossings(outer)) faults.push(`${hour}: an outline crosses itself`);
      const now = { inner: dent(inner), outer: dent(outer) };
      if (before && half > 4) {
        const jump = Math.max(
          Math.abs(now.inner - before.inner),
          Math.abs(now.outer - before.outer),
        );
        biggest = Math.max(biggest, jump);
        if (jump > 25) faults.push(`${hour}: the shape jumps by ${Math.round(jump)} degrees`);
      }
      before = now;
      if ((await whereIsTheMap(page)) !== camera) faults.push(`${hour}: the map moved`);
    }
    console.log(`${boat}: largest change in inward turning per half hour ${biggest.toFixed(1)}°`);
    expect(faults).toEqual([]);
  });
}

test("the map does not move while the drift plays", async ({ page }) => {
  await open(page, "DEMO-007");
  const camera = await whereIsTheMap(page);
  await page.getByRole("button", { name: "Play" }).click();
  const seen = new Set<string>();
  while (await page.getByRole("button", { name: "Pause" }).isVisible()) {
    seen.add(await whereIsTheMap(page));
    await page.waitForTimeout(150);
  }
  expect([...seen]).toEqual([camera]);
});

test("the demo control room has a search plan, alerts and a log, with no database call", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on(
    "request",
    (r) => /\/rest\/|\/auth\/|\/realtime\/|drift-api/.test(r.url()) && calls.push(r.url()),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/demo");
  await page.getByRole("tab", { name: "Search plan" }).click();
  await expect(page.getByText(/chance that any team finds the boat/)).toBeVisible();
  await page.getByRole("button", { name: "Nothing found in A" }).click();
  await expect(page.getByText(/Before the report it was 4[12]%/)).toBeVisible();
  await page.waitForTimeout(2_000);
  const shots = process.env.SHOTS_DIR;
  if (shots) await page.screenshot({ path: `${shots}/demo-plan.png` });
  await page.getByRole("tab", { name: "Alerts" }).click();
  await expect(page.getByText(/Overdue · Push sent/).first()).toBeVisible();
  await page.getByRole("tab", { name: "Log" }).click();
  await expect(page.getByText("Searched, nothing found")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1_500);
  if (shots) await page.screenshot({ path: `${shots}/demo-390.png` });
  expect(calls).toEqual([]);
});
