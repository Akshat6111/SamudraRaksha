/* Full checks for the final design, run in a Playwright browser. `problems` must come back empty.

   Serve the folder first:  python -m http.server 8765 --directory design/final
   Then pass this function to Playwright (it takes `page`). To run one width or one part, open
   about:blank#390 (or #1440, #1024, #360, #reduced, #nomap) before calling it. */
async (page) => {
  const BASE = "http://127.0.0.1:8765/";
  const SHOTS = "design/final/screenshots";
  const only = page.url().split("#")[1];
  const PAGES = ["index", "control-room", "phone", "signin", "team", "harbour", "admin", "replay",
    "states", "404"];
  const BOARDS = ["phone", "states"];
  const MAPS = ["index", "control-room", "phone", "team", "replay", "states"];
  const SIZES = { 1440: 900, 1024: 768, 390: 844, 360: 780 };
  const SETTLE = { index: 14000, "control-room": 13000, phone: 9000, states: 4000, replay: 6000,
    team: 6000 };
  const problems = [];
  const notes = [];

  /* boxes that collide, spill off the screen, are cut off, or are too small to tap */
  const layout = ({ board, touch }) => {
    const found = [];
    const box = (e) => e.getBoundingClientRect();
    const seen = (e) => box(e).width > 0 && box(e).height > 0 &&
      e.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }) &&
      !e.closest(".sr");
    const name = (e) => `${e.tagName.toLowerCase()}.${e.getAttribute("class") || ""} ` +
      e.textContent.trim().replace(/\s+/g, " ").slice(0, 30);
    const scrolls = (e) => {
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(p).overflow)) return true;
      }
      return false;
    };
    const skip = "svg, .map, [data-map], .seamap, .mini, .skip, .sr, .art canvas, .drawer:not(.open), .scrim";
    if (!board && document.documentElement.scrollWidth > innerWidth) found.push("sideways scroll");
    for (const e of document.querySelectorAll("body *")) {
      if (e.closest(skip) || !seen(e)) continue;
      const style = getComputedStyle(e);
      if (!board && !scrolls(e) && (box(e).right > innerWidth + 1 || box(e).left < -1)) {
        found.push(`off screen: ${name(e)}`);
      }
      /* only what hides its overflow, or text that runs out of its own box; a badge or a bleeding
         panel is meant to stick out */
      if (e.clientWidth && style.display !== "inline" && !e.matches("input") &&
        (/hidden|clip/.test(style.overflowX) || e.matches("button, a, label, p, h1, h2, h3, dt, dd, li")) &&
        e.scrollWidth > e.clientWidth + 1 && !e.matches(".phone, .lap, .mob, .art, .family, body, .icon-button")) {
        found.push(`clipped sideways: ${name(e)}`);
      }
      if (e.clientHeight && style.overflowY === "hidden" && e.scrollHeight > e.clientHeight + 1 &&
        !e.matches(".phone, .lap, .mob, .art, .family, body, .app, .panel")) {
        found.push(`clipped below: ${name(e)}`);
      }
    }
    for (const parent of document.querySelectorAll("body, body *")) {
      if (parent.closest(skip)) continue;
      const kids = [...parent.children].filter((k) => seen(k) &&
        !/absolute|fixed/.test(getComputedStyle(k).position) &&
        getComputedStyle(k).display !== "inline" && !k.matches("svg, br"));
      kids.forEach((a, i) => kids.slice(i + 1).forEach((b) => {
        const x = Math.min(box(a).right, box(b).right) - Math.max(box(a).left, box(b).left);
        const y = Math.min(box(a).bottom, box(b).bottom) - Math.max(box(a).top, box(b).top);
        /* the search team's sheet is drawn over the bottom of its map on purpose */
        if (x > 1.5 && y > 1.5 && !b.matches(".deck")) found.push(`overlap: ${name(a)} / ${name(b)}`);
      }));
    }
    /* floating controls over a map */
    const floating = [...document.querySelectorAll(
      ".drawer-button, .chip-card, .room .timeline, .room .detail, .float-head, .notice, .deck")]
      .filter(seen);
    floating.forEach((a, i) => floating.slice(i + 1).forEach((b) => {
      const x = Math.min(box(a).right, box(b).right) - Math.max(box(a).left, box(b).left);
      const y = Math.min(box(a).bottom, box(b).bottom) - Math.max(box(a).top, box(b).top);
      if (x > 1.5 && y > 1.5) found.push(`floating overlap: ${name(a)} / ${name(b)}`);
    }));
    if (touch) {
      const targets = "a[href], button, input:not([type=hidden]), select, summary, [tabindex='0']";
      for (let e of document.querySelectorAll(targets)) {
        if (!seen(e) || e.matches(".maplibregl-canvas")) continue;
        /* a link inside a sentence is exempt (WCAG 2.5.8); it cannot grow without moving text */
        if (e.matches("a") && getComputedStyle(e).display === "inline" &&
          e.parentElement.textContent.trim().length > e.textContent.trim().length + 8) continue;
        if (e.matches("input") && e.closest("label")) e = e.closest("label");
        if (box(e).height < 43.5 || box(e).width < 43.5) {
          found.push(`small target: ${name(e)} ${Math.round(box(e).width)}x${Math.round(box(e).height)}`);
        }
      }
    }
    return [...new Set(found)];
  };

  /* place names, tags and dots on maps: apart from each other, and inside their map */
  const labels = () => {
    const found = [];
    const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const check = (map, items) => {
      const frame = map.getBoundingClientRect();
      items.forEach((a, i) => {
        if (a.text && hit(a.box, frame) && (a.box.left < frame.left - 1 || a.box.right > frame.right + 1 ||
          a.box.top < frame.top - 1 || a.box.bottom > frame.bottom + 1)) {
          found.push(`label outside map: ${a.name}`);
        }
        items.slice(i + 1).forEach((b) => {
          if ((a.text || b.text) && hit(a.box, b.box)) found.push(`label collision: ${a.name} / ${b.name}`);
        });
      });
    };
    const item = (n, text) => ({ name: n.textContent || n.getAttribute("class"), text,
      box: n.getBoundingClientRect() });
    for (const map of document.querySelectorAll(".maplibregl-map")) {
      check(map, [...map.querySelectorAll(".maplibregl-marker")]
        .filter((n) => n.checkVisibility({ checkVisibilityCSS: true }) && +getComputedStyle(n).opacity)
        .map((n) => item(n, Boolean(n.textContent))));
    }
    for (const svg of document.querySelectorAll(".seamap svg")) {
      check(svg, [...svg.querySelectorAll("text")].filter((n) => !n.matches(".badge-text"))
        .map((n) => item(n, true))
        .concat([...svg.querySelectorAll("circle")].map((n) => item(n, false))));
    }
    return [...new Set(found)];
  };

  const context = page.context();
  const run = async (name, width, options, after) => {
    const view = await context.browser().newContext({
      viewport: { width, height: SIZES[width] }, hasTouch: width < 900,
      reducedMotion: options.reduced ? "reduce" : "no-preference",
    });
    const tab = await view.newPage();
    const errors = [];
    tab.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
    tab.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
    tab.on("response", (r) => r.url().startsWith(BASE) && r.status() >= 400 &&
      errors.push(`missing file: ${r.url()}`));
    await options.before?.(tab);
    await tab.goto(`${BASE}${name}.html`);
    await tab.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    await tab.waitForTimeout(options.wait ?? SETTLE[name] ?? 2500);
    await after(tab, errors);
    await view.close();
  };
  const tag = (name, width, list) => list.forEach((p) => problems.push(`${name} @${width}: ${p}`));

  for (const width of [1440, 1024, 390, 360]) {
    if (only && only !== String(width)) continue;
    for (const name of PAGES) {
      await run(name, width, {}, async (tab, errors) => {
        /* walk down the page so lazy pictures, reveals and frames all happen */
        for (let y = 0; y < await tab.evaluate(() => document.documentElement.scrollHeight); y += 500) {
          await tab.evaluate((to) => scrollTo({ top: to, behavior: "instant" }), y);
          await tab.waitForTimeout(name === "states" ? 1500 : 250);
        }
        await tab.waitForTimeout(MAPS.includes(name) ? 5000 : 800);
        await tab.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
        await tab.waitForTimeout(1200);
        const args = { board: BOARDS.includes(name), touch: width < 900 && !BOARDS.includes(name) };
        tag(name, width, await tab.evaluate(layout, args));
        tag(name, width, await tab.evaluate(labels));
        if (BOARDS.includes(name)) {
          /* the screens inside the frames, at their real size */
          for (const frame of tab.frames().slice(1)) {
            const narrow = await frame.evaluate(() => innerWidth < 900).catch(() => false);
            const inner = await frame.evaluate(layout, { board: false, touch: narrow }).catch(() => []);
            tag(`${name} frame ${frame.url().split("/").pop()}`, width, inner);
          }
        }
        const file = width === 1440 || width === 390 ? `${SHOTS}/${name}-${width}.png` : null;
        if (file) await tab.screenshot({ path: file, fullPage: true });
        tag(name, width, errors);
      });
    }
    /* the phone layout of the control room: drawer and sheet open */
    if (width < 900) {
      await run("control-room", width, {}, async (tab, errors) => {
        await tab.click("[data-sheet]");
        await tab.waitForTimeout(800);
        tag("control-room sheet", width, await tab.evaluate(layout, { board: false, touch: true }));
        if (width === 390) await tab.screenshot({ path: `${SHOTS}/control-room-390-sheet.png` });
        await tab.click("[data-sheet]");
        await tab.click("[data-drawer=open]");
        await tab.waitForTimeout(800);
        const inDrawer = await tab.evaluate(layout, { board: false, touch: true });
        tag("control-room drawer", width, inDrawer.filter((p) => !p.startsWith("floating")));
        if (width === 390) await tab.screenshot({ path: `${SHOTS}/control-room-390-drawer.png` });
        tag("control-room drawer", width, errors);
      });
    }
  }

  if (!only || only === "reduced") {
    for (const name of PAGES) {
      await run(name, 1440, { reduced: true }, async (tab, errors) => {
        const running = await tab.evaluate(() => document.getAnimations()
          .filter((a) => a.playState === "running" && a.effect.getTiming().iterations === Infinity)
          .map((a) => a.animationName || a.constructor.name));
        /* loading spinners and skeletons on the states board are stopped by its own CSS */
        if (running.length) tag(name, "reduced motion", [`still animating: ${running}`]);
        const hidden = await tab.evaluate(() => [...document.querySelectorAll("main *")]
          .filter((e) => e.style.opacity === "0").length);
        if (hidden) tag(name, "reduced motion", [`${hidden} elements left invisible`]);
        tag(name, "reduced motion", errors);
      });
    }
  }

  if (!only || only === "nomap") {
    const fails = {
      "library blocked": (tab) => tab.route(/maplibre-gl\.js/, (route) => route.abort()),
      "no WebGL": (tab) => tab.addInitScript(() => {
        const real = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
          return /webgl/.test(kind) ? null : real.call(this, kind, ...rest);
        };
      }),
    };
    for (const [how, before] of Object.entries(fails)) {
      for (const name of MAPS) {
        await run(name, 1440, { before, wait: 5000 }, async (tab, errors) => {
          const said = await tab.evaluate(() => /map unavailable/i.test(document.body.innerText) ||
            [...document.querySelectorAll("iframe")].length > 0);
          if (!said) tag(name, how, ["no 'Map unavailable' message"]);
          /* the deliberate failure itself logs errors; a crash of our own script does not count */
          tag(name, how, errors.filter((e) => e.startsWith("page error")));
          notes.push(`${name} ${how}: message ${said ? "shown" : "missing"}`);
        });
      }
    }
  }
  return { count: problems.length, problems, notes };
}
