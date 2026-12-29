"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { type Box, line, type Point } from "@/lib/landing/shapes";
import type { LngLat } from "@/lib/map/geometry";

import { WINDOW } from "./layout";
import { callout, Cloud, Scale } from "./overlay";
import { StillMap } from "./still-map";

const LAST = 48;
const PADDING = { top: 30, bottom: 30, side: 30 };

export type BuoyProofData = {
  start: LngLat;
  past: LngLat[];
  /** the real buoy every few hours from the start to 48 h */
  truth: LngLat[];
  ring50: LngLat[][];
  ring90: LngLat[][];
};

/** Drag through what the buoy really did, over the 48 hour forecast. */
export function BuoyProof({ data }: { data: BuoyProofData }) {
  const t = useTranslations("landing");
  const [hour, setHour] = useState(LAST);
  const points = useMemo(() => [...data.ring90.flat(), ...data.truth, ...data.past], [data]);
  const position = (hour / LAST) * (data.truth.length - 1);
  const i = Math.min(data.truth.length - 2, Math.floor(position));
  const head = data.truth[i].map(
    (v, d) => v + (data.truth[i + 1][d] - v) * (position - i),
  ) as LngLat;
  return (
    <div data-reveal className={`${WINDOW} min-w-0`}>
      <StillMap
        label={t("replayLabel")}
        points={points}
        padding={PADDING}
        className="h-[420px] lg:h-[480px]"
      >
        {(at, size) => {
          const truth = [...data.truth.slice(0, i + 1), head];
          const [start, now] = [at(data.start), at(head)];
          // labels stay off both tracks, between the stored points too
          const taken: Box[] = [[8, size.height - 44, 24 + 60, size.height - 8]];
          const keep = ([x, y]: Point, r: number) => taken.push([x - r, y - r, x + r, y + r]);
          keep(start, 10);
          keep(now, 11);
          for (const track of [data.past.map(at), truth.map(at)]) {
            track.forEach((p, j) => {
              const next = track[j + 1] ?? p;
              for (const s of [0, 0.25, 0.5, 0.75]) {
                keep([p[0] + (next[0] - p[0]) * s, p[1] + (next[1] - p[1]) * s], 5);
              }
            });
          }
          const km = 50 / (111.2 * Math.cos((data.start[1] * Math.PI) / 180));
          return (
            <>
              <Cloud
                id="replay-cloud"
                inner={data.ring50.map((loop) => loop.map(at))}
                outer={data.ring90.map((loop) => loop.map(at))}
              />
              <path className="fill-none stroke-white stroke-2" d={line(data.past.map(at))} />
              <path
                className="fill-none stroke-white stroke-[3px] [stroke-dasharray:0.1_7] [stroke-linecap:round]"
                d={line(truth.map(at))}
              />
              <circle
                className="fill-ink stroke-white stroke-2"
                cx={start[0]}
                cy={start[1]}
                r={6}
              />
              <circle className="stroke-ink fill-white stroke-3" cx={now[0]} cy={now[1]} r={8} />
              {callout(size, start, t("forecastStarts"), taken)}
              {hour > 0 && callout(size, now, t("realBuoy", { hour }), taken)}
              <Scale
                size={size}
                width={at([data.start[0] + km, data.start[1]])[0] - start[0]}
                text="50 km"
              />
            </>
          );
        }}
      </StillMap>
      <label className="border-line flex items-center gap-4 border-t px-5 py-2">
        <span className="w-[52px] font-bold">+{hour} h</span>
        <input
          type="range"
          min={0}
          max={LAST}
          step={1}
          value={hour}
          onChange={(event) => setHour(Number(event.target.value))}
          aria-label={t("realHours")}
          className="accent-ink h-11 min-w-0 flex-1"
        />
      </label>
    </div>
  );
}
