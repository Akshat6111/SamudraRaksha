import saved from "./results.json";

/** A value with the low and high ends of its 95% interval. */
export type Interval = [number, number, number];
export type Lead = "24" | "48" | "72";
export type MethodId = "circle" | "current" | "physics" | "persistence" | "ai";

export const LEADS: Lead[] = ["24", "48", "72"];

type Coverage = {
  cases: number;
  buoys: number;
  leads: Record<Lead, { inside50: Interval; inside90: Interval }>;
};

/** results.json, written by ml/09_proof_data.py from the saved test results. */
export type Proof = {
  modelsCommit: string;
  cases: number;
  buoys: number;
  foundKm2: number[];
  methods: { id: MethodId; areaKm2: Record<Lead, Interval>; found: Record<Lead, number[]> }[];
  calibration: { ai: Coverage; aiUndrogued: Coverage; physics: Coverage };
  noTrack: {
    cases: number;
    areaKm2: number;
    physicsAreaKm2: number;
    differenceKm2: Interval;
    passed: boolean;
  };
  replay: {
    cases: number;
    buoys: number;
    passed: boolean;
    leads: Record<Lead, { inside90: Interval; expected90: number }>;
  };
};

export const proof = saved as unknown as Proof;

export const km2 = (value: number) => Math.round(value).toLocaleString("en-US");
export const percent = (value: number) => `${Math.round(100 * value)}%`;
