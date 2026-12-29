import type { LngLat } from "@/lib/map/geometry";

/** public/demo/drift.json, written by scripts/build-demo-data.ts from our own drift engine. */
export type Frame = {
  area50: number;
  ring50: LngLat[];
  ring90: LngLat[];
  patches: LngLat[][];
  beach: LngLat | null;
};

export type DemoPlan = {
  success: number;
  teams: {
    letter: string;
    name: string;
    hours: number;
    pod: number;
    success: number;
    ring: LngLat[];
  }[];
};

export type ForecastData = {
  /** the recorded search plan, for this many hours after the last fix */
  planHour: number;
  plan: DemoPlan;
  /** the same hour after team A found nothing; only the AI replay has it */
  after?: { area50: number; ring50: LngLat[]; ring90: LngLat[]; plan: DemoPlan };
  mode: "ai" | "physics";
  stepHours: number;
  fix: LngLat;
  track: LngLat[] | null;
  startUtc: string;
  frames: Frame[];
};

export type DemoData = {
  harbours: { name: string; at: LngLat }[];
  ai: ForecastData;
  physics: ForecastData;
};

export async function loadDemo(): Promise<DemoData> {
  const reply = await fetch("/demo/drift.json");
  if (!reply.ok) throw new Error(`demo data: HTTP ${reply.status}`);
  return reply.json();
}
