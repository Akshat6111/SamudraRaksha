/* Frames a second and live maps, at normal speed and with the CPU slowed four times.

   Serve the folder first:  python -m http.server 8765 --directory design/final
   Then pass this function to Playwright (it takes `page`). */
async (page) => {
  const BASE = "http://127.0.0.1:8765/";
  const WAIT = { index: 15000, "control-room": 14000, phone: 8000, states: 8000 };
  const out = [];

  /* a WebGL canvas refuses a 2d context; the still pictures are ordinary 2d canvases */
  const liveMaps = () => {
    const count = (doc) => [...doc.querySelectorAll("canvas.maplibregl-canvas")]
      .filter((c) => !c.getContext("2d")).length +
      [...doc.querySelectorAll("iframe")].reduce((n, f) => n + (f.contentDocument ? count(f.contentDocument) : 0), 0);
    return count(document);
  };

  for (const rate of [1, 4]) {
    for (const name of ["index", "control-room", "phone", "states"]) {
      const view = await page.context().browser().newContext({ viewport: { width: 1440, height: 800 } });
      const tab = await view.newPage();
      const cdp = await view.newCDPSession(tab);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate });
      await tab.goto(`${BASE}${name}.html`);
      await tab.waitForTimeout(WAIT[name] * (rate > 1 ? 1.5 : 1));
      const measure = (scroll) => tab.evaluate(({ scroll, counter }) => new Promise((done) => {
        const live = new Function(`return (${counter})()`);
        let start;
        let last;
        let most = 0;
        const gaps = [];
        const tick = (t) => {
          start ??= t;
          if (last) gaps.push(t - last);
          last = t;
          const max = document.documentElement.scrollHeight - innerHeight;
          if (scroll && max > 0) {
            const d = ((t - start) * 0.9) % (2 * max);
            scrollTo({ top: d < max ? d : 2 * max - d, behavior: "instant" });
          }
          if (gaps.length % 30 === 0) most = Math.max(most, live());
          if (t - start < 8000) return requestAnimationFrame(tick);
          gaps.sort((a, b) => a - b);
          done({ fps: Math.round((1000 * gaps.length) / (t - start)),
            p95ms: Math.round(gaps[Math.floor(gaps.length * 0.95)]), mostLiveMaps: most });
        };
        requestAnimationFrame(tick);
      }), { scroll, counter: liveMaps.toString() });

      const row = { page: name, cpu: `${rate}x slower`.replace("1x slower", "normal") };
      if (name === "control-room") {
        await tab.click("[data-play]");
        row.playing = await measure(false);
      } else {
        row.firstScroll = await measure(true);
        row.secondScroll = await measure(true);
      }
      out.push(row);
      await view.close();
    }
  }
  return out;
}
