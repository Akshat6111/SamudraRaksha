// Make public/demo/drift.json from the data behind the approved mockups (design/final/data),
// which design/final/scripts builds with our drift engine. No number is typed by hand.
// Run from web/:  npm run demo-data
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  align,
  contain,
  landTest,
  type LngLat,
  shore,
  sizedLike,
  smooth,
  steady,
} from "../lib/map/geometry.ts";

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

/* how many hours of neighbours each outline is averaged with (a Gaussian's sigma) */
const STEADY_HOURS = 2;

/*
 * Outlines for every hour that can be blended into one another: each starts where it best matches
 * the hour before, and its shape is steadied over the neighbouring hours.
 */
function outlines(loops: Loops[], stepHours: number) {
  const aligned: LngLat[][] = [];
  for (const ring of loops) {
    const even = smooth(ring);
    aligned.push(aligned.length ? align(even, aligned[aligned.length - 1]) : even);
  }
  return steady(aligned, STEADY_HOURS / stepHours).map((ring, i) => sizedLike(ring, loops[i]));
}

function frames(raw: Raw[], stepHours: number) {
  const inner = outlines(
    raw.map((f) => f.ring50),
    stepHours,
  );
  const outer = contain(
    outlines(
      raw.map((f) => f.ring90),
      stepHours,
    ),
    inner,
  );
  return raw.map((f, i) => frame(f, inner[i], outer[i]));
}

function frame({ area50, ring90 }: Raw, inner: LngLat[], outer: LngLat[]) {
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

/* the recorded search plan, its zones as corners */
type RawTeam = {
  letter?: string;
  name: string;
  hours: number;
  pod: number;
  success: number;
  south: number;
  west: number;
  north: number;
  east: number;
};
const plan = (raw: { success: number; teams: RawTeam[] }) => ({
  success: raw.success,
  teams: raw.teams
    .map((t, i) => ({
      letter: t.letter ?? "ABC"[i],
      name: t.name,
      hours: t.hours,
      pod: t.pod,
      success: t.success,
      ring: points([
        [t.west, t.north],
        [t.east, t.north],
        [t.east, t.south],
        [t.west, t.south],
      ]),
    }))
    .sort((a, b) => a.letter.localeCompare(b.letter)),
});

const c = landing.case;
/* after team A's report: the areas at the hour the zones were planned for */
const after = {
  area50: Math.round(c.after.area50),
  ring50: points(smooth(c.after.ring50)),
  ring90: points(contain([smooth(c.after.ring90)], [smooth(c.after.ring50)])[0]),
  plan: plan(c.after.plan),
};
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
    frames: frames(c.frames, 1),
    planHour: c.searchHour,
    plan: plan(c.before.plan),
    after,
  },
  physics: {
    mode: "physics",
    stepHours: 3,
    fix: physics.lastFix,
    track: null,
    startUtc: physics.lastFixUtc,
    planHour: physics.searchHour,
    plan: plan(physics.plan),
    frames: frames(
      physics.frames.map((f: { area50: number; levels: Record<string, Loops> }) => ({
        area50: f.area50,
        ring50: f.levels["50"],
        ring90: f.levels["90"],
      })),
      3,
    ),
  },
};
const target = join(import.meta.dirname, "../public/demo/drift.json");
writeFileSync(target, `${JSON.stringify(out)}\n`);
console.log(`ai ${out.ai.frames.length} frames, physics ${out.physics.frames.length} frames`);
