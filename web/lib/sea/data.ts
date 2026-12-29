// The harbours' forecasts, read as the signed-in person. Only the scheduled job writes them.

import { browserClient } from "@/lib/supabase/client";

import type { SeaForecast } from "./risk";

type Row = {
  harbour_id: string;
  made_at: string;
  starts_at: string;
  wave_m: number[];
  wind_kmh: number[];
  gust_kmh: number[];
};

/** Every harbour's forecast, by harbour id. */
export async function loadSea(): Promise<Map<string, SeaForecast>> {
  const { data, error } = await browserClient()
    .from("sea_forecasts")
    .select("harbour_id, made_at, starts_at, wave_m, wind_kmh, gust_kmh");
  if (error) throw new Error(error.message);
  return new Map(
    (data as unknown as Row[]).map((row) => [
      row.harbour_id,
      {
        madeAt: row.made_at,
        startsAt: row.starts_at,
        waveM: row.wave_m,
        windKmh: row.wind_kmh,
        gustKmh: row.gust_kmh,
      },
    ]),
  );
}
