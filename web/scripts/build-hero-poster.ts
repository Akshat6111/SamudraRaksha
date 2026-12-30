// Makes public/art/hero-map.webp, the still map a phone sees until the live one is drawn: the
// hero window's own map at phone size, without labels. Needs the site running and the network:
//   npm run build && npm run start -- --port 3100
//   node --experimental-strip-types scripts/build-hero-poster.ts
import { chromium } from "@playwright/test";
import sharp from "sharp";

const URL = process.env.SITE_URL ?? "http://localhost:3100";
const OUT = "public/art/hero-map.webp";

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
  reducedMotion: "reduce",
});
await page.goto(URL);
const hero = page.getByRole("region", { name: "Control room, demo" });
const map = hero.getByRole("region", { name: /Drift forecast map/ });
// the map waits for a touch on a phone, or starts by itself after a few seconds
await map.and(page.locator("[data-drawn]")).waitFor({ timeout: 60_000 });
await page.waitForTimeout(3_000);
await page.addStyleTag({
  content: `.mk:not(.mk-boat), .maplibregl-control-container, [data-poster] { display: none !important }
    header { visibility: hidden }`,
});
// hide the timeline, which lies over the map
await map.evaluate((node) => {
  const holder = node.parentElement!;
  for (const other of holder.parentElement!.children) {
    if (other !== holder) (other as HTMLElement).style.visibility = "hidden";
  }
});
const shot = await map.screenshot();
await browser.close();
const { size } = await sharp(shot).webp({ quality: 72 }).toFile(OUT);
console.log(`${OUT}: ${(size / 1024).toFixed(0)} kB`);
