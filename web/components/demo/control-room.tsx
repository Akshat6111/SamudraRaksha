"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import { CaseList, useStatusLabel } from "@/components/control/case-list";
import { MapChip, RoomFrame } from "@/components/control/room-frame";
import { type Shown, Timeline } from "@/components/control/timeline";
import { usePlayback } from "@/components/control/use-playback";
import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { ListSkeleton, MapLoading, PanelSkeleton } from "@/components/states/loading";
import { OVER_MAP, StateCard } from "@/components/states/state-card";
import { DemoBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { StatusTag } from "@/components/ui/status-tag";
import { Tabs } from "@/components/ui/tabs";
import { CASES, countOf, DEMO_NOW, type DemoCase, listCases } from "@/lib/demo/cases";
import { type DemoData, loadDemo } from "@/lib/demo/data";
import { corners, driftAt, frameAt, hoursSinceFix, LAST_HOUR } from "@/lib/demo/view";
import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";
import type { LngLat } from "@/lib/map/geometry";

import { CasePanel, useCaseLine } from "./case-panel";
import { DemoAlerts, DemoLog, DemoPlanTab } from "./case-tabs";

type Region = DemoCase["region"];

const TOWNS: Record<Region, string[]> = {
  andhra: ["Kakinada", "Visakhapatnam", "Machilipatnam"],
  odisha: ["Paradip", "Gopalpur"],
};

/** Tells the screen which layout the frame is in; the map's markers and margins depend on it. */
function NarrowWatch({ narrow, onChange }: { narrow: boolean; onChange: (n: boolean) => void }) {
  useEffect(() => onChange(narrow), [narrow, onChange]);
  return null;
}

/** `leave` replaces the link home for a visitor who came through "Try as…". */
export function ControlRoom({ leave }: { leave?: ReactNode }) {
  const t = useTranslations();
  const locale = useLocale();
  const status = useStatusLabel();
  const line = useCaseLine();
  const [narrow, setNarrow] = useState(false);
  const [data, setData] = useState<DemoData>();
  const [failed, setFailed] = useState(false);
  const [region, setRegion] = useState<Region>("andhra");
  const [selected, setSelected] = useState(CASES[0].id);
  const [shown, setShown] = useState<Shown>({ p50: true, p90: true });
  const [drawn, setDrawn] = useState(false);
  const [tab, setTab] = useState("case");
  /** the made-up "nothing found" report from team A */
  const [searched, setSearched] = useState(false);
  const c = useTranslations("control");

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
  const { at, playing, play, scrub, reset } = usePlayback(LAST_HOUR, now);
  const h = Math.round(at);

  const select = useCallback(
    (id: string) => {
      reset();
      setSearched(false);
      setSelected(id);
    },
    [reset],
  );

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

  // on the search plan tab the recorded zones are drawn at the hour they were planned for
  const planning = tab === "plan" && forecast !== undefined && h === forecast.planHour;
  const after = planning && searched ? forecast.after : undefined;
  const plan = planning ? (after?.plan ?? forecast.plan) : undefined;
  const view = forecast
    ? {
        ...driftAt(forecast, at, shown),
        ...(after && { inner: shown.p50 ? after.ring50 : undefined }),
        ...(after && { outer: shown.p90 ? after.ring90 : undefined }),
        zones: plan?.teams.map((team) => ({
          ring: team.ring,
          letter: team.letter,
          searched: after !== undefined && team.letter === "A",
        })),
      }
    : undefined;

  const openTab = (next: string) => {
    setTab(next);
    if (next === "plan" && forecast) scrub(forecast.planHour);
  };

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
            area: after ? after.area50 : frameAt(forecast, h).area50,
            at: h === now ? null : stamp(locale, Date.parse(forecast.startUtc) + h * 3_600_000),
            fix: forecast.fix,
            fixTime,
          }
        : undefined,
    [forecast, after, h, now, fixTime, locale],
  );

  const clock = stamp(locale, DEMO_NOW);
  const updated = stamp(locale, DEMO_NOW, false);

  const rows = useMemo(
    () =>
      listCases(region, "all", "").map((c) => ({
        id: c.id,
        title: c.id,
        status: c.status,
        label: status(c.status),
        line: `${c.port} · ${line(c)}`,
      })),
    [region, status, line],
  );
  const mapLabel = t("room.mapLabel", { boat: item.id });

  return (
    <RoomFrame
      mapLabel={mapLabel}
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
      actions={
        <>
          <DemoBadge label={t("common.demo")} />
          <time className="font-semibold whitespace-nowrap max-lg:hidden">
            {t("room.clock", { time: clock })}
          </time>
          <Link href="/replay" className="font-semibold whitespace-nowrap underline max-xl:hidden">
            {t("replay.link")}
          </Link>
          {leave ?? (
            <Link href="/" className="font-semibold underline max-sm:hidden">
              {t("room.leave")}
            </Link>
          )}
        </>
      }
      list={({ closeDrawer }) =>
        data ? (
          <CaseList
            key={region}
            rows={rows}
            selected={selected}
            onSelect={(id) => {
              select(id);
              closeDrawer();
            }}
            onClose={closeDrawer}
            empty={t("room.none", { region: t(`room.${region}`) })}
            counts={{ overdue: countOf("overdue"), sea: countOf("sea"), safe: countOf("safe") }}
            note={t("room.updated", { time: updated })}
          />
        ) : (
          <ListSkeleton />
        )
      }
      map={(panes) => (
        <>
          <NarrowWatch narrow={panes.narrow} onChange={setNarrow} />
          {data && points.length > 0 ? (
            <SeaMap
              waitOnPhone
              label={mapLabel}
              unavailableLabel={t("common.noMap")}
              className="absolute! inset-0 max-lg:[&_.maplibregl-ctrl-group]:hidden max-lg:[&_.maplibregl-ctrl-top-right]:top-16"
              points={points}
              padding={padding}
              markers={markers}
              drift={view}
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
          <MapChip>
            <StatusDot
              tone={item.status === "overdue" ? "late" : item.status === "safe" ? "safe" : "idle"}
            />
            <b>{item.id}</b> · {status(item.status)}
            {forecast && (
              <span className="border-line text-grey ml-1.5 border-l pl-3 text-caption max-xl:hidden">
                {t(`room.${forecast.mode}`)}
              </span>
            )}
          </MapChip>
          {forecast && (
            <Timeline
              hour={at}
              now={now}
              playing={playing}
              shown={shown}
              onPlay={() => play()}
              onScrub={scrub}
              onShown={setShown}
              className={cn(
                "absolute right-4 bottom-4 left-4 max-lg:right-2 max-lg:bottom-[218px] max-lg:left-2",
                panes.sheet && "max-lg:invisible",
              )}
            />
          )}
        </>
      )}
      detail={({ sheet }) => {
        if (!data) return <PanelSkeleton />;
        const collapsed = narrow && !sheet;
        const caseFacts = <CasePanel item={item} forecast={facts} collapsed={collapsed} />;
        return (
          <>
            <header className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
              <h2 className="text-[1.375rem] font-semibold tracking-tight">{item.id}</h2>
              <StatusTag status={item.status} label={status(item.status)} pill />
            </header>
            {collapsed ? (
              caseFacts
            ) : (
              <Tabs
                label={t("room.caseDetails")}
                value={tab}
                onChange={openTab}
                tabs={[
                  { id: "case", label: c("tabCase"), content: caseFacts },
                  {
                    id: "plan",
                    label: c("tabPlan"),
                    content: (
                      <DemoPlanTab
                        forecast={forecast}
                        searched={searched}
                        onSearched={(next) => {
                          setSearched(next);
                          if (forecast) scrub(forecast.planHour);
                        }}
                      />
                    ),
                  },
                  { id: "alerts", label: c("tabAlerts"), content: <DemoAlerts item={item} /> },
                  {
                    id: "log",
                    label: c("tabLog"),
                    content: <DemoLog item={item} forecast={forecast} searched={searched} />,
                  },
                ]}
              />
            )}
          </>
        );
      }}
    />
  );
}
