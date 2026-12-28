"use client";

import { useEffect, useMemo, useState } from "react";

import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { type LngLat, middle } from "@/lib/map/geometry";

type Frame = { ring50: LngLat[]; ring90: LngLat[]; patches: LngLat[][]; beach: LngLat | null };
type Forecast = { fix: LngLat; track: LngLat[]; frames: Frame[] };

export function MapCheck() {
  const [forecast, setForecast] = useState<Forecast>();
  const [hour, setHour] = useState(24);
  // ?still checks the picture mode
  const [still] = useState(
    () => typeof window !== "undefined" && window.location.search.includes("still"),
  );
  useEffect(() => {
    fetch("/demo/drift.json")
      .then((reply) => reply.json())
      .then((data) => setForecast(data.ai));
  }, []);

  const frame = forecast?.frames[hour];
  const points = useMemo<LngLat[]>(
    () => (forecast ? [forecast.fix, ...forecast.frames[48].ring90, [82.27, 16.95]] : [[82.5, 16]]),
    [forecast],
  );
  const markers = useMemo<MapMarker[]>(
    () =>
      forecast
        ? [
            { kind: "town", text: "Kakinada", at: [82.27, 16.95], anchor: "right" },
            { kind: "water", text: "Bay of Bengal", at: [83.6, 15.7] },
            { kind: "boat", at: forecast.fix },
            { kind: "tag", text: "DEMO-007", at: forecast.fix, anchor: "left", offset: [14, 0] },
            ...(frame?.beach
              ? [{ kind: "beach" as const, text: "Possible beaching", at: frame.beach }]
              : []),
          ]
        : [],
    [forecast, frame],
  );

  return (
    <main className="flex h-dvh flex-col">
      <SeaMap
        label="Demo drift forecast"
        unavailableLabel="Map unavailable."
        className="min-h-0 flex-1"
        points={points}
        still={still}
        markers={markers}
        drift={
          forecast && frame
            ? {
                track: forecast.track,
                path: [
                  forecast.fix,
                  ...forecast.frames.slice(1, hour + 1).map((f) => middle(f.ring50)),
                ],
                inner: frame.ring50,
                outer: frame.ring90,
                patches: frame.patches,
              }
            : undefined
        }
      />
      <input
        type="range"
        aria-label="Hours after the last GPS fix"
        min={0}
        max={72}
        value={hour}
        onChange={(event) => setHour(Number(event.target.value))}
      />
    </main>
  );
}
