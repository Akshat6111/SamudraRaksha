"use client";

import { Menu, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { ListSkeleton, MapLoading, PanelSkeleton } from "@/components/states/loading";
import { OfflineBanner } from "@/components/states/offline-banner";
import { OVER_MAP, StateCard } from "@/components/states/state-card";
import { DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { TopBar } from "@/components/ui/top-bar";
import { CASES, DEMO_NOW, type DemoCase, listCases } from "@/lib/demo/cases";
import { type DemoData, loadDemo } from "@/lib/demo/data";
import { corners, driftAt, frameAt, hoursSinceFix, LAST_HOUR } from "@/lib/demo/view";
import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";
import type { LngLat } from "@/lib/map/geometry";

import { CaseList, useStatusLabel } from "./case-list";
import { CasePanel } from "./case-panel";
import { type Shown, Timeline } from "./timeline";
import { useMedia } from "./use-media";

type Region = DemoCase["region"];

const TOWNS: Record<Region, string[]> = {
  andhra: ["Kakinada", "Visakhapatnam", "Machilipatnam"],
  odisha: ["Paradip", "Gopalpur"],
};
const HOURS_PER_SECOND = 9;

/** `leave` replaces the link home for a visitor who came through "Try as…". */
export function ControlRoom({ leave }: { leave?: ReactNode }) {
  const t = useTranslations();
  const locale = useLocale();
  const status = useStatusLabel();
  const narrow = useMedia("(max-width: 900px)");

  const [data, setData] = useState<DemoData>();
  const [failed, setFailed] = useState(false);
  const [region, setRegion] = useState<Region>("andhra");
  const [selected, setSelected] = useState(CASES[0].id);
  const [hour, setHour] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState<Shown>({ p50: true, p90: true });
  const [drawn, setDrawn] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const frame = useRef(0);
  const list = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);

  const load = useCallback(() => {
    loadDemo().then(setData, (error) => {
      console.warn(error);
      setFailed(true);
    });
  }, []);
  useEffect(load, [load]);

  const item = CASES.find((c) => c.id === selected)!;
  const forecast = data && item.forecast ? data[item.forecast] : undefined;
  const now = forecast ? hoursSinceFix(forecast, DEMO_NOW) : 0;
  const at = hour ?? now;
  const h = Math.round(at);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    setPlaying(false);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function play() {
    if (playing) return stop();
    const from = at >= LAST_HOUR ? 0 : at;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setHour(LAST_HOUR);
    const started = performance.now();
    setPlaying(true);
    const step = (time: number) => {
      const next = from + (Math.max(0, time - started) / 1000) * HOURS_PER_SECOND;
      setHour(Math.min(LAST_HOUR, next));
      if (next >= LAST_HOUR) setPlaying(false);
      else frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }

  const select = useCallback(
    (id: string) => {
      stop();
      setSelected(id);
      setHour(undefined);
      setDrawer(false);
    },
    [stop],
  );
  const closeDrawer = useCallback(() => setDrawer(false), []);

  // the open drawer takes the keyboard, closes on Escape and hands focus back
  const hidden = drawer && narrow;
  useEffect(() => {
    if (!hidden) return;
    const opener = menu.current;
    list.current?.querySelector("button")?.focus();
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("keydown", escape);
      opener?.focus();
    };
  }, [hidden]);

  const home = data?.harbours.find((harbour) => harbour.name === item.port)?.at;
  // one view per case, holding all 72 hours, so the map never moves during playback
  const points = useMemo<LngLat[]>(() => {
    if (!home) return [];
    if (forecast) {
      const rings = forecast.frames.flatMap((f) => f.ring90);
      // room to the east for the last-fix tag
      return corners([...rings, forecast.fix, home, [forecast.fix[0] + 0.9, forecast.fix[1]]]);
    }
    return corners([
      [home[0] - 0.55, home[1] - 0.45],
      [home[0] + 0.55, home[1] + 0.35],
      item.at ?? home,
    ]);
  }, [forecast, home, item]);

  const padding = useMemo(
    () =>
      narrow
        ? { top: 80, bottom: forecast ? 300 : 240, side: 36 }
        : { top: 70, bottom: forecast ? 110 : 48, side: 56 },
    [narrow, forecast],
  );

  const beach = forecast && shown.p90 && h >= 1 ? frameAt(forecast, at).beach : null;
  const beachKey = beach?.join();
  const fixTime = forecast ? stamp(locale, forecast.startUtc) : "";
  const markers = useMemo<MapMarker[]>(() => {
    if (!data) return [];
    const names = narrow ? [item.port] : [...new Set([...TOWNS[item.region], item.port])];
    const out: MapMarker[] = data.harbours
      .filter((harbour) => names.includes(harbour.name))
      .map((harbour) => ({
        kind: "town",
        text: harbour.name,
        at: harbour.at,
        anchor: "right",
        offset: [3, 0],
      }));
    const water: Record<Region, LngLat> = {
      andhra: narrow ? [82.7, 15.9] : [83.6, 15.7],
      odisha: [86.6, 18.9],
    };
    out.push({ kind: "water", text: t("room.bay"), at: water[item.region] });
    const place = forecast?.fix ?? item.at;
    if (place) {
      out.push({ kind: "boat", at: place });
      out.push({
        kind: "tag",
        text: forecast
          ? t("room.lastFixTag", { boat: item.id, time: fixTime })
          : t("room.lastPosition", { boat: item.id }),
        at: place,
        anchor: narrow ? "top-right" : "left",
        offset: narrow ? [10, 12] : [14, 0],
      });
    }
    if (beachKey) {
      out.push({
        kind: "beach",
        text: t("room.beach"),
        at: beachKey.split(",").map(Number) as LngLat,
        anchor: narrow ? "top" : "top-left", // the sea lies below the coast
        offset: [0, 4],
      });
    }
    return out;
  }, [data, item, forecast, narrow, beachKey, fixTime, t]);

  const facts = useMemo(
    () =>
      forecast
        ? {
            kind: forecast.mode,
            area: frameAt(forecast, h).area50,
            at: h === now ? null : stamp(locale, Date.parse(forecast.startUtc) + h * 3_600_000),
            fix: forecast.fix,
            fixTime,
          }
        : undefined,
    [forecast, h, now, fixTime, locale],
  );

  const clock = stamp(locale, DEMO_NOW);
  const updated = stamp(locale, DEMO_NOW, false);

  return (
    <div className="text-app flex h-dvh flex-col overflow-hidden">
      <div inert={hidden}>
        <TopBar
          title={t("screens.control")}
          lead={
            <Segmented<Region>
              label={t("room.region")}
              value={region}
              onChange={(next) => {
                setRegion(next);
                select(listCases(next, "all", "")[0].id);
              }}
              options={[
                { value: "andhra", label: t("room.andhra") },
                { value: "odisha", label: t("room.odisha") },
              ]}
            />
          }
        >
          <DemoBadge label={t("common.demo")} />
          <time className="font-semibold whitespace-nowrap max-lg:hidden">
            {t("room.clock", { time: clock })}
          </time>
          {leave ?? (
            <Link href="/" className="font-semibold underline max-sm:hidden">
              {t("room.leave")}
            </Link>
          )}
        </TopBar>
        <OfflineBanner />
      </div>

      <main className="relative grid min-h-0 flex-1 grid-cols-[250px_1fr_300px] xl:grid-cols-[300px_1fr_340px] max-lg:block max-lg:overflow-hidden">
        <aside
          ref={list}
          aria-label={t("room.cases")}
          className={cn(
            "border-line flex min-h-0 flex-col border-r bg-white max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:w-[min(316px,88%)] max-lg:rounded-r-card",
            !drawer && "max-lg:invisible max-lg:-translate-x-full",
          )}
        >
          {data ? (
            <CaseList
              key={region}
              region={region}
              selected={selected}
              onSelect={select}
              onClose={closeDrawer}
              updated={updated}
            />
          ) : (
            <ListSkeleton />
          )}
        </aside>

        {hidden && (
          <button
            type="button"
            aria-label={t("room.closeList")}
            onClick={closeDrawer}
            className="bg-scrim-a45 absolute inset-0 z-20"
          />
        )}

        <section
          inert={hidden}
          aria-label={t("room.mapLabel", { boat: item.id })}
          className="relative min-w-0 max-lg:absolute max-lg:inset-0"
        >
          {data && points.length > 0 ? (
            <SeaMap
              label={t("room.mapLabel", { boat: item.id })}
              unavailableLabel={t("common.noMap")}
              className="absolute! inset-0 max-lg:[&_.maplibregl-ctrl-group]:hidden max-lg:[&_.maplibregl-ctrl-top-right]:top-16"
              points={points}
              padding={padding}
              markers={markers}
              drift={forecast ? driftAt(forecast, at, shown) : undefined}
              onDrawn={() => setDrawn(true)}
            />
          ) : (
            <div className="bg-sea absolute inset-0" />
          )}
          {!drawn && !failed && <MapLoading label={t("room.loadingMap")} />}
          {failed && (
            <StateCard
              tone="bad"
              icon={TriangleAlert}
              className={OVER_MAP}
              title={t("states.demoErrorTitle")}
              text={t("states.demoErrorText")}
              action={
                <Button
                  variant="dark"
                  size="large"
                  onClick={() => {
                    setFailed(false);
                    load();
                  }}
                >
                  {t("common.retry")}
                </Button>
              }
            />
          )}
          <button
            ref={menu}
            type="button"
            aria-label={t("room.openList")}
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
            className="shadow-float absolute top-3 left-3 z-10 hidden size-[46px] place-items-center rounded-full bg-white max-lg:grid"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          <div className="border-line shadow-float absolute top-3.5 left-3.5 z-10 flex items-center gap-2 rounded-xl border bg-white px-3.5 py-2.5 font-medium whitespace-nowrap max-lg:top-3 max-lg:left-[68px] max-lg:min-h-[46px]">
            <StatusDot
              tone={item.status === "overdue" ? "late" : item.status === "safe" ? "safe" : "idle"}
            />
            <b>{item.id}</b> · {status(item.status)}
            {forecast && (
              <span className="border-line text-grey ml-1.5 border-l pl-3 text-caption max-xl:hidden">
                {t(`room.${forecast.mode}`)}
              </span>
            )}
          </div>
          {forecast && (
            <Timeline
              hour={at}
              now={now}
              playing={playing}
              shown={shown}
              onPlay={play}
              onScrub={(value) => {
                stop();
                setHour(value);
              }}
              onShown={setShown}
              className={cn(
                "absolute right-4 bottom-4 left-4 max-lg:right-2 max-lg:bottom-[218px] max-lg:left-2",
                sheet && "max-lg:invisible",
              )}
            />
          )}
        </section>

        <aside
          inert={hidden}
          aria-label={t("room.caseDetails")}
          className={cn(
            "border-line flex min-h-0 flex-col border-l bg-white",
            "max-lg:shadow-sheet max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-20 max-lg:rounded-t-card max-lg:border-0",
            sheet ? "max-lg:h-[min(560px,82%)]" : "max-lg:h-52",
          )}
        >
          <button
            type="button"
            aria-expanded={sheet}
            aria-label={sheet ? t("room.hideDetails") : t("room.showDetails")}
            onClick={() => setSheet(!sheet)}
            className="hidden h-11 w-full flex-none place-items-center max-lg:grid"
          >
            <i className="bg-handle h-[5px] w-10 rounded-full" />
          </button>
          <div className={cn("min-h-0 flex-1 overflow-auto", !sheet && "max-lg:overflow-hidden")}>
            {data ? (
              <CasePanel item={item} forecast={facts} collapsed={narrow && !sheet} />
            ) : (
              <PanelSkeleton />
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
