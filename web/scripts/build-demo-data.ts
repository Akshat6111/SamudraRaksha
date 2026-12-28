// Make public/demo/drift.json from the data behind the approved mockups (design/final/data),
// which design/final/scripts builds with our drift engine. No number is typed by hand.
// Run from web/:  npm run demo-data
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { landTest, type LngLat, shore, smooth } from "../lib/map/geometry.ts";

type Loops = LngLat[][];
type Raw = { area50: number; ring50: Loops; ring90: Loops };

const DATA = join(import.meta.dirname, "../../design/final/data");
const read = (file: string) => {
  const text = readFileSync(join(DATA, file), "utf8");
  return JSON.parse(
    text
      .slice(text.indexOf("=") + 1)
      .trim()
      .replace(/;$/, ""),
  );
};

const landing = read("landing-data.js");
const physics = read("drift-data.js");
const onLand = landTest(landing.land);
const short = (value: number) => Math.round(value * 10_000) / 10_000;
const points = (ring: LngLat[]): LngLat[] => ring.map(([x, y]) => [short(x), short(y)]);

function frame({ area50, ring50, ring90 }: Raw) {
  const inner = smooth(ring50);
  const outer = smooth(ring90);
  const hits = ring90.flat().filter(onLand);
  const patches = ring90.filter((l) => l.length < 40 && l.filter(onLand).length >= 2);
  return {
    area50: Math.round(area50),
    ring50: points(inner),
    ring90: points(outer),
    patches: patches.map(points),
    /* where "possible beaching" goes, when the 90% area reaches land */
    beach: hits.length >= 2 ? points([shore([outer, ...patches], hits, onLand)])[0] : null,
  };
}

const c = landing.case;
const out = {
  harbours: landing.harbours.map((h: { name: string; lon: number; lat: number }) => ({
    name: h.name,
    at: points([[h.lon, h.lat]])[0],
  })),
  ai: {
    mode: "ai",
    stepHours: 1,
    fix: c.fix,
    track: c.track,
    startUtc: "2024-11-12T12:00:00Z",
    frames: c.frames.map((f: Raw) => frame(f)),
  },
  physics: {
    mode: "physics",
    stepHours: 3,
    fix: physics.lastFix,
    track: null,
    startUtc: physics.lastFixUtc,
    frames: physics.frames.map((f: { area50: number; levels: Record<string, Loops> }) =>
      frame({ area50: f.area50, ring50: f.levels["50"], ring90: f.levels["90"] }),
    ),
  },
};
const target = join(import.meta.dirname, "../public/demo/drift.json");
writeFileSync(target, `${JSON.stringify(out)}\n`);
console.log(`ai ${out.ai.frames.length} frames, physics ${out.physics.frames.length} frames`);
