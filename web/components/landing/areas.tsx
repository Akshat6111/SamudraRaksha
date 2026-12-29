"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { cn } from "@/lib/cn";
import { line } from "@/lib/landing/shapes";
import type { LngLat } from "@/lib/map/geometry";
import { km2, type MethodId, proof } from "@/lib/proof/data";

import { HALO, Pill } from "./overlay";
import { StillMap } from "./still-map";

const CENTRE: LngLat = [82.75, 16.55];
const KM_LAT = 111.2;
const KM_LON = KM_LAT * Math.cos((CENTRE[1] * Math.PI) / 180);
const offset = (km: number, degrees: number): LngLat => [
  CENTRE[0] + (km * Math.cos((degrees * Math.PI) / 180)) / KM_LON,
  CENTRE[1] + (km * Math.sin((degrees * Math.PI) / 180)) / KM_LAT,
];
const FRAME = [offset(46, 0), offset(46, 90), offset(46, 180), offset(46, 270)];
const PADDING = { top: 8, bottom: 8, side: 8 };

const SHAPES = [
  { id: "circle", pill: "pillCircle", angle: 90, look: "" },
  { id: "physics", pill: "pillPhysics", angle: 150, look: "[stroke-dasharray:6_4]" },
  {
    id: "persistence",
    pill: "pillLast",
    angle: 25,
    look: "[stroke-dasharray:1.5_4] stroke-2 [stroke-linecap:round]",
  },
  { id: "ai", pill: "pillAi", angle: -90, look: "fill-cloud-core stroke-cloud-lit" },
] as const;

const value = (id: MethodId) => proof.methods.find((m) => m.id === id)!.areaKm2["48"][0];

/** Four search areas to one scale, and the same four as bars. Pointing at a bar lights its ring. */
export function Areas() {
  const t = useTranslations();
  const [lit, setLit] = useState<MethodId>();
  const widest = Math.max(...SHAPES.map((s) => value(s.id)));
  return (
    <div className="mx-auto grid max-w-[1120px] items-center gap-5 text-left lg:grid-cols-[7fr_5fr] lg:gap-14">
      <figure data-reveal className="min-w-0">
        <StillMap
          label={t("landing.areasLabel")}
          points={FRAME}
          padding={PADDING}
          className="h-[340px] rounded-2xl lg:h-[440px]"
        >
          {(at, size) => {
            const centre = at(CENTRE);
            return (
              <>
                {SHAPES.map((s) => (
                  <path
                    key={s.id}
                    className={cn(
                      "stroke-white stroke-[1.2px]",
                      s.id !== "ai" && "fill-none",
                      s.look,
                      lit === s.id && "stroke-cloud-lit stroke-3",
                      lit === s.id && s.id !== "ai" && "fill-white-a14",
                    )}
                    d={line(
                      Array.from({ length: 90 }, (_, i) =>
                        at(offset(Math.sqrt(value(s.id) / Math.PI), i * 4)),
                      ),
                      true,
                    )}
                  />
                ))}
                {SHAPES.map((s) => (
                  <Pill
                    key={s.id}
                    lit={lit === s.id}
                    text={`${t(`landing.${s.pill}`)} ${km2(value(s.id))}`}
                    at={at(offset(s.id === "ai" ? 0 : Math.sqrt(value(s.id) / Math.PI), s.angle))}
                  />
                ))}
                <path
                  className="stroke-white stroke-2"
                  d={`M14 ${size.height - 16}h${at(offset(20, 0))[0] - centre[0]}`}
                />
                <text className={HALO} x={14} y={size.height - 24}>
                  20 km
                </text>
              </>
            );
          }}
        </StillMap>
        <figcaption className="text-grey mt-2.5 text-caption">
          {t("landing.areasCaption")}
        </figcaption>
      </figure>
      <dl className="grid gap-1">
        {SHAPES.map((s) => (
          <div
            key={s.id}
            data-reveal
            tabIndex={0}
            onPointerEnter={() => setLit(s.id)}
            onPointerLeave={() => setLit(undefined)}
            onFocus={() => setLit(s.id)}
            onBlur={() => setLit(undefined)}
            className={cn(
              "hover:bg-wash focus-visible:bg-wash grid grid-cols-[1fr_auto] gap-2.5 rounded-[10px] px-3 py-3.5",
              s.id === "ai" && "font-bold",
            )}
          >
            <dt className={cn(s.id !== "ai" && "text-soft")}>{t(`proof.${s.id}`)}</dt>
            <dd className={cn(s.id !== "ai" && "font-medium")}>{km2(value(s.id))} km²</dd>
            <dd aria-hidden="true" className="bg-bar-track col-span-2 h-1 rounded-sm">
              <i
                data-bar
                className={cn(
                  "block h-1 origin-left rounded-sm",
                  s.id === "ai" ? "bg-accent" : "bg-bar",
                )}
                style={{ width: `${(100 * value(s.id)) / widest}%` }}
              />
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
