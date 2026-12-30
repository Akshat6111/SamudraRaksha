"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { LATE_BOAT } from "@/lib/landing/demo";
import { line } from "@/lib/landing/shapes";
import type { LngLat } from "@/lib/map/geometry";

import { callout, Pill } from "./overlay";
import { StillMap } from "./still-map";

const FISHING: LngLat[] = [
  [82.5, 17.0],
  [82.82, 16.92],
  [82.74, 16.62],
  [82.42, 16.72],
];
const FRAME: LngLat[] = [...FISHING, [82.15, 17.1]];
const PADDING = { top: 18, bottom: 18, side: 18 };
const STAGES = [
  ["tripNone", "tripStart"],
  ["tripSea", "tripBackButton"],
  ["tripDone", "tripNew"],
] as const;

/** A working miniature of the fisher's trip: start, back safe, again. */
export function TripRegister({ towns }: { towns: { name: string; at: LngLat }[] }) {
  const t = useTranslations("landing");
  const p = useTranslations("phone");
  const [stage, setStage] = useState(0);
  const [state, button] = STAGES[stage];
  const rows = [
    [p("boat"), LATE_BOAT],
    [p("crew"), "4"],
    [p("backBy"), "18:00"],
  ];
  return (
    <div className="grid flex-1 gap-5 lg:grid-cols-2">
      <div>
        {rows.map(([label, value]) => (
          <div key={label} className="border-line flex justify-between gap-3 border-b py-2.5">
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
        <p
          aria-live="polite"
          className={cn("mt-4 mb-2.5 font-semibold", stage === 2 && "text-safe")}
        >
          {t(state)}
        </p>
        <Button
          variant="dark"
          size="large"
          className="w-full"
          onClick={() => setStage((stage + 1) % 3)}
        >
          {t(button)}
        </Button>
      </div>
      <StillMap
        label={t("fishingLabel")}
        points={FRAME}
        padding={PADDING}
        className="h-[220px] rounded-xl lg:h-full lg:min-h-[300px]"
      >
        {(at, size) => {
          const centre = at([82.62, 16.81]);
          const taken: [number, number, number, number][] = [
            [centre[0] - 50, centre[1] - 12, centre[0] + 50, centre[1] + 12],
          ];
          return (
            <>
              <path
                className="fill-white-a12 stroke-white stroke-[1.2px] [stroke-dasharray:5_4]"
                d={line(FISHING.map(at), true)}
              />
              {towns.map((town) => callout(size, at(town.at), town.name, taken, true))}
              <Pill at={centre} text={t("fishingArea")} />
            </>
          );
        }}
      </StillMap>
    </div>
  );
}
