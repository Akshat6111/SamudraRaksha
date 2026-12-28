// Behaviour checks for the control room and landing page (serve design/final on 8765 first).
async (page) => {
  const context = await page.context().browser().newContext({ reducedMotion: "reduce" });
  const tab = await context.newPage();
  const errors = [];
  tab.on("pageerror", (e) => errors.push(e.message));
  const out = {};
  const room = "http://127.0.0.1:8765/control-room.html";
  const active = () => tab.evaluate(() => {
    const a = document.activeElement;
    return a.dataset.do || a.dataset.id || a.dataset.tab || a.getAttribute("aria-label") || a.tagName;
  });
  for (const [width, height] of [[1440, 900], [900, 800], [390, 844], [320, 700], [844, 390]]) {
    await tab.setViewportSize({ width, height });
    await tab.goto(room);
    await tab.waitForTimeout(2500);
    out[`${width}x${height}`] = await tab.evaluate(() => ({
      sideways: document.documentElement.scrollWidth - innerWidth,
      offRight: [...document.querySelectorAll(".topbar > *")]
        .filter((n) => n.getBoundingClientRect().right > innerWidth).length,
      menu: getComputedStyle(document.querySelector(".drawer-button")).display !== "none",
    }));
    if (width <= 900) {
      await tab.click("[data-drawer=open]");
      await tab.waitForTimeout(500);
      out[`${width}x${height}`].drawer = {
        rows: await tab.locator("[data-cases] li:visible").count(), focus: await active(),
      };
      await tab.screenshot({ path: `.playwright-mcp-output/review-drawer-${width}.png` });
      await tab.click('[data-id="DEMO-011"]');
      await tab.waitForTimeout(500);
      out[`${width}x${height}`].drawer.after = await active();
    }
  }
  await tab.setViewportSize({ width: 1440, height: 900 });
  await tab.goto(room);
  await tab.waitForTimeout(2500);
  out.room = await tab.evaluate(() => ({
    clock: document.querySelector("[data-clock]").textContent,
    summary: document.querySelector("[data-summary]").textContent,
    late: document.querySelector("[data-late]").textContent,
    panel: document.querySelector("[data-panel]").innerText,
  }));
  await tab.click("[data-do=safe]");
  await tab.click("dialog .yes");
  await tab.waitForTimeout(400);
  out.closed = { focus: await active(), bell: await tab.getAttribute("[popovertarget=bell]", "aria-label"),
    said: await tab.textContent("[data-say]") };
  await tab.click("[data-do=reopen]");
  await tab.waitForTimeout(400);
  out.reopened = { focus: await active(), bell: await tab.getAttribute("[popovertarget=bell]", "aria-label") };
  await tab.focus("#tab-case");
  await tab.keyboard.press("ArrowRight");
  out.arrow = await active();
  await tab.click("[data-do=search]");
  out.search = { focus: await active(), panel: await tab.innerText("[data-panel]") };
  await tab.locator('[data-id="DEMO-012"]').focus();
  await tab.keyboard.press("Enter");
  out.listFocus = await active();

  await tab.goto("http://127.0.0.1:8765/index.html");
  await tab.waitForTimeout(2500);
  await tab.locator("[data-scrub]").evaluate((n) => {
    n.value = 23.4567;
    n.dispatchEvent(new Event("input", { bubbles: true }));
  });
  out.scrub = await tab.textContent("[data-scrub-out]");
  out.teams = await tab.locator("[data-teams] li i").allTextContents();
  await tab.locator(".verdict").screenshot({ path: ".playwright-mcp-output/review-verdict.png" });

  await tab.route("**/maplibre-gl.js", (r) => r.abort());
  await tab.goto(room);
  await tab.waitForTimeout(1500);
  out.noMap = await tab.evaluate(() => [document.querySelector("[data-hour]").textContent,
    document.querySelector("[data-area]").textContent, document.querySelector("[data-play]").disabled]);
  out.errors = errors;
  await context.close();
  return out;
}
