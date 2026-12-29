import { z } from "zod";

/**
 * What the drift API returns, checked as it arrives. It mirrors api/service/routes.py and
 * geojson.py; extra fields are dropped, so the API can add some without breaking this app.
 */

const lngLat = z.tuple([z.number(), z.number()]);
const time = z.iso.datetime();

const cells = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(
    z.object({
      type: z.literal("Feature"),
      geometry: z.object({ type: z.literal("Polygon"), coordinates: z.array(z.array(lngLat)) }),
      properties: z.object({ p: z.number() }),
    }),
  ),
});

const outline = z.object({
  type: z.literal("Feature"),
  geometry: z.object({
    type: z.literal("MultiLineString"),
    coordinates: z.array(z.array(lngLat)),
  }),
  properties: z.object({}),
});

const mapShape = {
  hour: z.number(),
  at: time,
  mode: z.string(),
  reason: z.string().nullable(),
  warnings: z.array(z.string()),
  cells,
  outline50: outline,
  outline90: outline,
  area50_km2: z.number(),
  area90_km2: z.number(),
};

export const liveSchema = z.object({ status: z.literal("ok") });

const span = z.tuple([time, time]);

export const healthSchema = z.object({
  status: z.literal("ok"),
  forcing: z.object({ current: span, wind: span, made_at: time.optional() }).nullable(),
  worker_alive: z.boolean(),
  queue_length: z.number(),
});

export const driftStartedSchema = z.object({
  job_id: z.string(),
  status: z.enum(["queued", "running", "done", "failed"]),
  hours: z.number(),
});

const job = { job_id: z.string(), case_id: z.string(), hours: z.number() };

export const driftSchema = z.discriminatedUnion("status", [
  z.object({
    ...job,
    status: z.enum(["queued", "running", "failed"]),
    error: z.string().nullable(),
  }),
  z.object({ ...job, status: z.literal("done"), ...mapShape }),
]);

export const planSchema = z.object({
  job_id: z.string(),
  at: time,
  assignments: z.array(
    z.object({
      team: z.string(),
      area: z.array(z.tuple([z.number(), z.number()])), // (lat, lon), as /search/update takes them
      pod: z.number(),
      success: z.number(),
    }),
  ),
  success: z.number(),
  warnings: z.array(z.string()),
});

// asked without the map: both screens that report read the new areas themselves
export const updateSchema = z.object({
  job_id: z.string(),
  withdrawn: z.array(z.string()),
  warnings: z.array(z.string()),
});

export const withdrawSchema = z.object({ job_id: z.string(), ...mapShape });

const lngLats = z.array(lngLat);

export const framesSchema = z.object({
  job_id: z.string(),
  case_id: z.string(),
  hours: z.number(),
  mode: z.string(),
  reason: z.string().nullable(),
  warnings: z.array(z.string()),
  frames: z.array(
    z.object({
      hour: z.number(),
      at: time,
      centre: lngLat,
      // closed loops along the engine's cells; holes are loops of their own (even-odd fill)
      rings50: z.array(lngLats),
      rings90: z.array(lngLats),
      area50_km2: z.number(),
      area90_km2: z.number(),
    }),
  ),
});

export type Frames = z.infer<typeof framesSchema>;
export type Frame = Frames["frames"][number];
export type Health = z.infer<typeof healthSchema>;
export type DriftStarted = z.infer<typeof driftStartedSchema>;
export type Drift = z.infer<typeof driftSchema>;
export type Plan = z.infer<typeof planSchema>;
export type SearchUpdate = z.infer<typeof updateSchema>;
export type Withdrawn = z.infer<typeof withdrawSchema>;

export type TeamIn = { name: string; speed_kmh: number; hours: number; sweep_width_km: number };
export type SortieIn = {
  /** Made by the caller, so a report sent twice is not counted twice. */
  id: string;
  area: [number, number][];
  pod: number;
  done_at: string;
};
export type SightingIn = {
  id: string;
  lat: number;
  lon: number;
  seen_at: string;
  kind: "debris" | "boat" | "other";
};
