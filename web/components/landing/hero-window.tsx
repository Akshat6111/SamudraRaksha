"use client";

import { Check, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { Timeline, type Shown } from "@/components/control/timeline";
import { usePlayback } from "@/components/control/use-playback";
import { useMedia } from "@/components/control/use-media";
import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { cn } from "@/lib/cn";
import { type DemoData, loadDemo } from "@/lib/demo/data";
import { corners, driftAt, frameAt, LAST_HOUR } from "@/lib/demo/view";
import { stamp } from "@/lib/i18n/stamp";
import { HERO_CASES, HOME_KM } from "@/lib/landing/demo";
import type { LngLat } from "@/lib/map/geometry";

const OPEN_AT = 48;

/** a phone that is never touched still gets its map after this */
const PHONE_WAIT_MS = 8000;
const TOUCHES = ["pointerdown", "touchstart", "scroll", "keydown"] as const;

/**
 * True when the live map should start: after the page has settled on a laptop. On a phone the map
 * is mostly below the first screen and costs seconds of a slow processor, so it waits for the first
 * touch or scroll.
 */
function useWanted() {
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 900px)").matches;
    let timer: ReturnType<typeof setTimeout>;
    const go = () => setWanted(true);
    const wait = () => (timer = setTimeout(go, phone ? PHONE_WAIT_MS : 600));
    if (document.readyState === "complete") wait();
    else window.addEventListener("load", wait, { once: true });
    if (phone) TOUCHES.forEach((type) => window.addEventListener(type, go, { passive: true }));
    return () => {
      clearTimeout(timer);
      window.removeEventListener("load", wait);
      TOUCHES.forEach((type) => window.removeEventListener(type, go));
    };
  }, []);
  return wanted;
}

/** The control room in a window: the same map, drift and timeline as the demo. */
export function HeroWindow() {
  const t = useTranslations();
  const locale = useLocale();
  const narrow = useMedia("(max-width: 900px)");
  const wanted = useWanted();
  const [data, setData] = useState<DemoData>();
  const [shown, setShown] = useState<Shown>({ p50: true, p90: true });
  const { at, playing, play, scrub } = usePlayback(LAST_HOUR, OPEN_AT);
  const hour = Math.round(at);

  useEffect(() => {
    if (!wanted) return;
    loadDemo().then(setData, (error) => console.warn(error));
  }, [wanted]);

  const forecast = data?.ai;
  const home = data?.harbours.find((h) => h.name === "Kakinada")?.at;
  const points = useMemo<LngLat[]>(() => {
    if (!forecast || !home) return [];
    const rings = forecast.frames.flatMap((f) => f.ring90);
    return corners([...rings, forecast.fix, home, [forecast.fix[0] + 0.9, forecast.fix[1]]]);
  }, [forecast, home]);
  const padding = useMemo(
    () => (narrow ? { top: 40, bottom: 110, side: 30 } : { top: 24, bottom: 96, side: 60 }),
    [narrow],
  );
  const fixTime = forecast ? stamp(locale, forecast.startUtc) : "";
  const beach =
    forecast && shown.p90 && hour >= 1 ? frameAt(forecast, at).beach?.join() : undefined;
  const markers = useMemo<MapMarker[]>(() => {
    if (!data || !forecast) return [];
    const towns = data.harbours.filter((h) =>
      (narrow ? ["Kakinada"] : ["Kakinada", "Visakhapatnam"]).includes(h.name),
    );
    const out: MapMarker[] = [
      ...towns.map((h): MapMarker => ({
        kind: "town",
        text: h.name,
        at: h.at,
        anchor: "right",
        offset: [3, 0],
      })),
      { kind: "water", text: t("room.bay"), at: narrow ? [82.7, 15.9] : [83.8, 15.7] },
      { kind: "boat", at: forecast.fix },
      {
        kind: "tag",
        text: t("room.lastFixTag", { boat: "DEMO-007", time: fixTime }),
        at: forecast.fix,
        anchor: narrow ? "top-right" : "left",
        offset: narrow ? [10, 12] : [14, 0],
      },
    ];
    if (beach) {
      out.push({
        kind: "beach",
        text: t("room.beach"),
        at: beach.split(",").map(Number) as LngLat,
        anchor: "top",
        offset: [0, 4],
      });
    }
    return out;
  }, [data, forecast, narrow, beach, fixTime, t]);

  const atTime = forecast ? stamp(locale, Date.parse(forecast.startUtc) + hour * 3_600_000) : "—";
  const area = forecast ? frameAt(forecast, hour).area50.toLocaleString("en-US") : "—";

  return (
    <section
      aria-label={t("landing.windowLabel")}
      className="text-app flex flex-col overflow-hidden rounded-xl bg-white text-left lg:h-[clamp(500px,100svh-388px,700px)]"
    >
      <div className="border-line text-grey relative border-b px-4 py-2 text-center text-small">
        <span aria-hidden="true" className="absolute left-4 flex gap-[7px] max-lg:hidden">
          {[0, 1, 2].map((dot) => (
            <i key={dot} className="bg-window-dot mt-1 size-[11px] rounded-full" />
          ))}
        </span>
        {t("landing.controlRoom")}
      </div>
      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[minmax(290px,30%)_1fr]">
        <aside className="border-line flex min-h-0 flex-col max-lg:order-2 max-lg:border-t lg:border-r">
          <ul aria-label={t("landing.cases")} className="p-1.5 max-lg:hidden">
            {HERO_CASES.map((item, i) => (
              <li
                key={item.id}
                aria-current={i === 0 || undefined}
                className={cn(
                  "grid grid-cols-[1fr_auto] rounded-lg px-3 py-0.5 leading-[1.3]",
                  i === 0 && "bg-late-wash",
                )}
              >
                <b className="font-semibold">{item.id}</b>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-caption",
                    item.status === "overdue" && "text-accent-deep font-semibold",
                    item.status === "safe" && "text-safe",
                    item.status === "sea" && "text-soft",
                  )}
                >
                  {item.status === "overdue" && (
                    <TriangleAlert aria-hidden="true" className="size-3.5" />
                  )}
                  {item.status === "safe" && <Check aria-hidden="true" className="size-3.5" />}
                  {item.status === "overdue" ? t("room.overdue") : t(`status.${item.status}`)}
                </span>
                <small className="text-grey col-span-2 text-xs">
                  {t(item.status === "safe" ? "landing.inLine" : "landing.dueLine", {
                    port: item.port,
                    time: item.time,
                  })}
                </small>
              </li>
            ))}
          </ul>
          <div className="border-line mt-auto px-[18px] py-2.5 lg:border-t">
            <h2 className="text-body font-semibold">DEMO-007</h2>
            <dl className="mt-1 grid gap-1.5">
              <div>
                <dt className="text-grey text-caption">{t("room.lastFix")}</dt>
                <dd className="font-medium">
                  {forecast
                    ? t("landing.fixLine", { time: fixTime, km: HOME_KM, port: "Kakinada" })
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-grey text-caption">
                  {t("landing.likelyAt", { time: atTime })}
                </dt>
                <dd className="font-medium">
                  <b className="text-[1.75rem] leading-tight font-semibold tracking-tight">
                    {area}
                  </b>{" "}
                  km²
                </dd>
              </div>
            </dl>
            <p className="text-soft mt-1 text-caption">{t("landing.demoForecast")}</p>
          </div>
        </aside>
        <div className="bg-sea-map relative min-h-0 min-w-0 max-lg:order-1 max-lg:h-[max(440px,65svh)]">
          {forecast && points.length > 0 && (
            <SeaMap
              label={t("room.mapLabel", { boat: "DEMO-007" })}
              unavailableLabel={t("common.noMap")}
              className="absolute! inset-0 [&_.maplibregl-ctrl-group]:hidden"
              points={points}
              padding={padding}
              markers={markers}
              drift={driftAt(forecast, at, shown)}
              interactive={false}
            />
          )}
          <Timeline
            hour={at}
            now={OPEN_AT}
            markNow={false}
            playing={playing}
            shown={shown}
            onPlay={() => forecast && play()}
            onScrub={scrub}
            onShown={setShown}
            className="absolute right-3 bottom-2.5 left-3 max-lg:right-2 max-lg:left-2"
          />
        </div>
      </div>
    </section>
  );
}
