"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import { WakingNotice } from "@/components/api/waking-notice";
import { CaseList, useStatusLabel } from "@/components/control/case-list";
import { MapChip, RoomFrame } from "@/components/control/room-frame";
import { type Shown, Timeline } from "@/components/control/timeline";
import { usePlayback } from "@/components/control/use-playback";
import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { ListSkeleton, MapLoading, PanelSkeleton } from "@/components/states/loading";
import { OVER_MAP, StateCard } from "@/components/states/state-card";
import { Button } from "@/components/ui/button";
import { StatusDot } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { StatusTag } from "@/components/ui/status-tag";
import { Tabs } from "@/components/ui/tabs";
import { browserApi } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import {
  closeCase,
  loadCase,
  loadFleet,
  loadNotices,
  ownerPhone,
  reopenCase,
} from "@/lib/control/data";
import { runsOf } from "@/lib/control/rows";
import type { Region, Vessel } from "@/lib/control/types";
import { useRealtime, type Watched } from "@/lib/control/use-realtime";
import { useRun } from "@/lib/control/use-run";
import { extent, hourAt, liveDrift, nearestFrame } from "@/lib/control/view";
import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";
import { corners, type LngLat, middle } from "@/lib/map/geometry";
import { useLive } from "@/lib/phone/use-live";
import { useNow } from "@/lib/phone/use-now";

import { NoticeBell } from "./bell";
import { type CaseAction, CaseTab } from "./case-tab";
import { AlertList, CaseLog } from "./feed";
import { PlanTab, type Preview } from "./plan-tab";
import { useProblemText } from "./problem";

/** The opening globe is shown once per browser session. */
const SEEN_KEY = "room-seen";

function firstVisit(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(SEEN_KEY) !== "1";
  } catch {
    return false;
  }
}

/** Tells the screen which layout the frame is in; the map's markers and margins depend on it. */
function NarrowWatch({ narrow, onChange }: { narrow: boolean; onChange: (n: boolean) => void }) {
  useEffect(() => onChange(narrow), [narrow, onChange]);
  return null;
}

export function LiveControlRoom({
  userId,
  start,
  account,
}: {
  userId: string;
  /** the server's clock, so both renders agree */
  start: number;
  /** the name and the sign-out button */
  account: ReactNode;
}) {
  const t = useTranslations();
  const c = useTranslations("control");
  const locale = useLocale();
  const status = useStatusLabel();
  const problemText = useProblemText();
  const now = useNow(start);

  const fleet = useLive(loadFleet);
  const [region, setRegion] = useState<Region>();
  const [picked, setPicked] = useState("");
  const [tab, setTab] = useState("case");
  const [narrow, setNarrow] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [shown, setShown] = useState<Shown>({ p50: true, p90: true });
  const [flyIn] = useState(firstVisit);
  const [arrived, setArrived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [runError, setRunError] = useState<{ caseId: string; error: ApiError } | null>(null);
  const [phones, setPhones] = useState<Record<string, string | null>>({});

  const vessels = useMemo(() => fleet.data?.vessels ?? [], [fleet.data]);
  const shownRegion = region ?? vessels[0]?.harbour.region ?? "andhra";
  const inRegion = useMemo(
    () => vessels.filter((v) => v.harbour.region === shownRegion),
    [vessels, shownRegion],
  );
  const vessel: Vessel | null = inRegion.find((v) => v.boatId === picked) ?? inRegion[0] ?? null;
  // hold on to the choice, so a new late boat at the top does not take over the screen
  if (vessel && !picked) setPicked(vessel.boatId);
  const caseId = vessel?.search?.id ?? null;

  const loadDetail = useCallback(
    async () => ({ caseId, detail: caseId ? await loadCase(caseId) : null }),
    [caseId],
  );
  const loaded = useLive(loadDetail);
  const detail = loaded.data?.caseId === caseId ? loaded.data.detail : null;
  const { latest, done } = runsOf(detail?.jobs ?? []);
  const reports = detail
    ? detail.reports
        .map((r) => `${r.id}:${r.withdrawnAt ?? ""}`)
        .sort()
        .join()
    : null;
  const drift = useRun(done?.id ?? null, reports);
  const run = drift.run;

  const notices = useLive(useCallback(() => loadNotices(userId), [userId]));

  const nowHour = run ? hourAt(run, now) : 0;
  const last = run?.hours ?? 72;
  const playback = usePlayback(last, nowHour);
  const hour = run ? nearestFrame(run.frames, playback.at).hour : 0;

  const reloadFleet = fleet.reload;
  const reloadDetail = loaded.reload;
  const reloadNotices = notices.reload;
  const loadRun = drift.load;
  useRealtime(
    useCallback(
      (tables: Set<Watched>) => {
        const all = tables.size === 0;
        if (tables.has("search_sorties") || tables.has("sightings")) void loadRun(hour);
        if (all || tables.has("cases") || tables.has("trips") || tables.has("trip_fixes")) {
          void reloadFleet();
        }
        if (all || tables.has("alerts")) void reloadNotices();
        void reloadDetail();
      },
      [hour, loadRun, reloadFleet, reloadDetail, reloadNotices],
    ),
  );

  // while a run is waiting or running, look more often than the live channel might say
  const working = latest?.status === "queued" || latest?.status === "running";
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(reloadDetail, 3_000);
    return () => clearInterval(timer);
  }, [working, reloadDetail]);

  const boatId = vessel?.boatId;
  useEffect(() => {
    if (!boatId) return;
    let gone = false;
    ownerPhone(boatId).then(
      (phone) => !gone && setPhones((all) => ({ ...all, [boatId]: phone })),
      (error) => console.warn(error),
    );
    return () => {
      gone = true;
    };
  }, [boatId]);

  const reset = playback.reset;
  const select = useCallback(
    (id: string) => {
      reset();
      setFailed(false);
      setPicked(id);
    },
    [reset],
  );

  async function startRun() {
    if (!caseId) return;
    setBusy(true);
    setRunError(null);
    try {
      await browserApi().startDrift({ case_id: caseId });
      await reloadDetail();
    } catch (error) {
      setRunError({ caseId, error: error instanceof ApiError ? error : new ApiError("failed") });
    }
    setBusy(false);
  }

  async function act(action: CaseAction) {
    if (!caseId) return;
    setBusy(true);
    setFailed(false);
    const saved = action === "reopen" ? await reopenCase(caseId) : await closeCase(caseId, action);
    await Promise.all([reloadFleet(), reloadDetail()]);
    setFailed(!saved);
    setBusy(false);
  }

  // one view per run, holding all of it, so the map never moves during playback or on a report
  const [box, setBox] = useState<{ job: string; points: LngLat[] } | null>(null);
  if (run && box?.job !== run.job_id) {
    setBox({ job: run.job_id, points: corners(extent(run)) });
  }
  const harbours = fleet.data?.harbours;
  const points = useMemo<LngLat[]>(() => {
    if (!vessel) {
      const towns = (harbours ?? []).filter((h) => h.region === shownRegion).map((h) => h.at);
      return towns.length ? corners(towns) : [];
    }
    const home = vessel.harbour.at;
    const place = vessel.search?.start ?? (vessel.lastFix ? [vessel.lastFix.position] : []);
    if (box && box.job === done?.id) return corners([...box.points, home, ...place]);
    return corners([[home[0] - 0.55, home[1] - 0.45], [home[0] + 0.55, home[1] + 0.35], ...place]);
  }, [vessel, harbours, shownRegion, box, done?.id]);

  const padding = useMemo(
    () =>
      narrow
        ? { top: 80, bottom: run ? 300 : 240, side: 36 }
        : { top: 70, bottom: run ? 110 : 48, side: 56 },
    [narrow, run],
  );

  const frame = run ? nearestFrame(run.frames, hour) : null;
  const beach = useMemo(
    () =>
      frame && shown.p90 && frame.hour > 0
        ? { points: frame.rings90.flat(), from: frame.centre, text: t("room.beach") }
        : undefined,
    [frame, shown.p90, t],
  );

  const markers = useMemo<MapMarker[]>(() => {
    if (!harbours) return [];
    const near = harbours.filter((h) => h.region === shownRegion);
    // a narrow map has room for the home harbour only
    const others = narrow && vessel ? [] : near.filter((h) => h.name !== vessel?.harbour.name);
    const names = vessel ? [vessel.harbour, ...others.slice(0, 2)] : others.slice(0, 3);
    const out: MapMarker[] = names.map((h) => ({
      kind: "town",
      text: h.name,
      at: h.at,
      anchor: "right",
      offset: [3, 0],
    }));
    const water: LngLat = shownRegion === "odisha" ? [86.6, 18.9] : [83.6, 15.7];
    out.push({ kind: "water", text: t("room.bay"), at: narrow ? [82.7, 15.9] : water });
    if (!vessel) return out;
    const start = vessel.search?.start;
    const place = start ? middle(start) : vessel.lastFix?.position;
    if (!place) return out;
    const fromFix = vessel.search ? vessel.search.startSource === "last_fix" : true;
    const time = vessel.search?.startTime ?? vessel.lastFix?.at;
    out.push({ kind: "boat", at: place });
    out.push({
      kind: "tag",
      text:
        fromFix && time
          ? t("room.lastFixTag", { boat: vessel.regNo, time: stamp(locale, time) })
          : vessel.regNo,
      at: place,
      anchor: narrow ? "top-right" : "left",
      offset: narrow ? [10, 12] : [14, 0],
    });
    return out;
  }, [harbours, shownRegion, narrow, vessel, locale, t]);

  // zones belong to the search plan tab; sightings are always on the map
  const shownPreview = preview?.caseId === caseId ? preview : null;
  const zones =
    tab !== "plan"
      ? []
      : shownPreview
        ? shownPreview.assignments.map((a, i) => ({
            ring: a.area.map(([lat, lon]): LngLat => [lon, lat]),
            letter: String.fromCharCode(65 + i),
            searched: false,
          }))
        : (detail?.zones ?? []).map((z) => ({
            ring: z.corners,
            letter: z.letter,
            searched: z.searched,
          }));
  const sightings = (detail?.reports ?? [])
    .filter((r) => r.kind === "sighting" && !r.withdrawnAt)
    .map((r) => r.points[0]);
  const swept = detail?.swept;
  const view = run ? { ...liveDrift(run, hour, shown), zones, sightings, swept } : undefined;
  const area = vessel?.search && vessel.search.start.length > 2 ? vessel.search.start : undefined;

  const arrive = () => {
    setArrived(true);
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      // storage is blocked: the globe turns again next time
    }
  };

  const rows = useMemo(
    () =>
      inRegion.map((v) => {
        let time: string;
        if (v.status === "safe" && v.returnedAt) {
          time = c("back", { time: stamp(locale, v.returnedAt) });
        } else if (v.status === "cancelled") {
          time = t("room.tripCancelled");
        } else {
          time = t("room.due", { time: stamp(locale, v.dueAt) });
        }
        const extra =
          v.search?.open && v.status !== "overdue"
            ? v.search.openedFor === "family_concern" && v.status === "sea"
              ? c("concern")
              : c("caseOpen")
            : "";
        return {
          id: v.boatId,
          title: v.regNo,
          status: v.status,
          label: status(v.status),
          line: [v.harbour.name, time, extra].filter(Boolean).join(" · "),
        };
      }),
    [inRegion, locale, c, t, status],
  );

  const count = (wanted: Vessel["status"]) => vessels.filter((v) => v.status === wanted).length;
  const stale = fleet.failed && fleet.updatedAt;
  const title = vessel?.regNo ?? "";
  const mapLabel = c("mapLabel", { boat: title });
  const phone = boatId ? phones[boatId] : undefined;
  const problem = runError?.caseId === caseId && runError ? problemText(runError.error) : null;
  // shown above the tabs, so a failed load is seen from every one of them
  const loadProblems = [
    drift.problem && {
      id: "map",
      text: run
        ? c("notRefreshed", { why: problemText(drift.problem) })
        : problemText(drift.problem),
      again: () => void drift.load(),
    },
    loaded.failed && { id: "case", text: c("caseLoadFailed"), again: () => void reloadDetail() },
  ].filter((item) => !!item);

  return (
    <RoomFrame
      mapLabel={mapLabel}
      lead={
        <Segmented<Region>
          label={t("room.region")}
          value={shownRegion}
          onChange={(next) => {
            setRegion(next);
            select("");
          }}
          options={[
            { value: "andhra", label: t("room.andhra") },
            { value: "odisha", label: t("room.odisha") },
          ]}
        />
      }
      actions={
        <>
          <time className="font-semibold whitespace-nowrap max-lg:hidden">
            {t("room.clock", { time: stamp(locale, now) })}
          </time>
          <Link href="/replay" className="font-semibold whitespace-nowrap underline max-xl:hidden">
            {t("replay.link")}
          </Link>
          <NoticeBell
            notices={notices.data ?? []}
            onPick={(id) => {
              const found = vessels.find((v) => v.search?.id === id);
              if (!found) return;
              setRegion(found.harbour.region);
              select(found.boatId);
            }}
          />
          {account}
        </>
      }
      list={({ closeDrawer }) =>
        fleet.data ? (
          <CaseList
            key={shownRegion}
            rows={rows}
            selected={vessel?.boatId ?? ""}
            onSelect={(id) => {
              select(id);
              closeDrawer();
            }}
            onClose={closeDrawer}
            empty={
              rows.length ? t("room.none", { region: t(`room.${shownRegion}`) }) : c("noBoats")
            }
            counts={{ overdue: count("overdue"), sea: count("sea"), safe: count("safe") }}
            note={
              stale
                ? c("staleData", { time: stamp(locale, fleet.updatedAt!) })
                : c("summaryNote", { time: stamp(locale, fleet.updatedAt ?? now, false) })
            }
          />
        ) : (
          <ListSkeleton />
        )
      }
      map={(panes) => (
        <div
          className="contents"
          // what is on the map now, for the tests that time an update
          data-cloud={
            frame ? `${frame.hour}:${frame.area50_km2}:${frame.centre.join(",")}` : undefined
          }
        >
          <NarrowWatch narrow={panes.narrow} onChange={setNarrow} />
          {points.length > 0 ? (
            <SeaMap
              label={mapLabel}
              unavailableLabel={t("common.noMap")}
              className="absolute! inset-0 max-lg:[&_.maplibregl-ctrl-group]:hidden max-lg:[&_.maplibregl-ctrl-top-right]:top-16"
              points={points}
              padding={padding}
              flyIn={flyIn}
              onArrive={arrive}
              markers={arrived ? markers : undefined}
              drift={arrived ? view : undefined}
              area={arrived ? area : undefined}
              beach={beach}
              onDrawn={() => setDrawn(true)}
            />
          ) : (
            <div className="bg-sea absolute inset-0" />
          )}
          {!drawn && !fleet.failed && <MapLoading label={t("room.loadingMap")} />}
          {fleet.failed && !fleet.data && (
            <StateCard
              tone="bad"
              icon={TriangleAlert}
              className={OVER_MAP}
              title={c("loadFailed")}
              text={c("actionFailed")}
              action={
                <Button variant="dark" size="large" onClick={() => void reloadFleet()}>
                  {t("common.retry")}
                </Button>
              }
            />
          )}
          {vessel && (
            <MapChip>
              <StatusDot
                tone={
                  vessel.status === "overdue" ? "late" : vessel.status === "safe" ? "safe" : "idle"
                }
              />
              <b>{vessel.regNo}</b> · {status(vessel.status)}
              {run && (
                <span className="border-line text-grey ml-1.5 border-l pl-3 text-caption max-xl:hidden">
                  {t(run.mode === "ai" ? "room.ai" : "room.physics")}
                </span>
              )}
            </MapChip>
          )}
          {run && (
            <Timeline
              hour={playback.at}
              now={nowHour}
              last={last}
              playing={playback.playing}
              shown={shown}
              onPlay={() => playback.play()}
              onScrub={playback.scrub}
              onShown={setShown}
              className={cn(
                "absolute right-4 bottom-4 left-4 max-lg:right-2 max-lg:bottom-[218px] max-lg:left-2",
                panes.sheet && "max-lg:invisible",
              )}
            />
          )}
        </div>
      )}
      detail={({ sheet }) => {
        if (!fleet.data) return <PanelSkeleton />;
        if (!vessel) return <p className="text-grey px-5 py-4">{c("noBoats")}</p>;
        const collapsed = narrow && !sheet;
        const caseTab = (
          <CaseTab
            key={vessel.boatId}
            vessel={vessel}
            now={now}
            run={run}
            hour={hour}
            job={latest}
            runProblem={problem}
            phone={phone}
            busy={busy}
            failed={failed}
            collapsed={collapsed}
            onRun={startRun}
            onAction={act}
          />
        );
        const noCase = <p className="text-grey px-5 py-4">{c("noCase")}</p>;
        const waiting = <PanelSkeleton />;
        return (
          <>
            <header className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
              <h2 className="text-[1.375rem] font-semibold tracking-tight">{vessel.regNo}</h2>
              <StatusTag status={vessel.status} label={status(vessel.status)} pill />
            </header>
            <div className="px-5 empty:hidden">
              <WakingNotice />
              {loadProblems.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center gap-2 py-1">
                  <p role="alert" className="text-accent-deep">
                    {item.text}
                  </p>
                  <Button size="small" onClick={item.again}>
                    {t("common.retry")}
                  </Button>
                </div>
              ))}
            </div>
            {collapsed ? (
              caseTab
            ) : (
              <Tabs
                label={t("room.caseDetails")}
                value={tab}
                onChange={setTab}
                tabs={[
                  { id: "case", label: c("tabCase"), content: caseTab },
                  {
                    id: "plan",
                    label: c("tabPlan"),
                    content: !caseId ? (
                      noCase
                    ) : detail ? (
                      <PlanTab
                        key={caseId}
                        caseId={caseId}
                        detail={detail}
                        frame={frame}
                        preview={shownPreview}
                        onPreview={setPreview}
                        onChanged={async () => {
                          await Promise.all([reloadDetail(), loadRun(hour)]);
                        }}
                      />
                    ) : (
                      waiting
                    ),
                  },
                  {
                    id: "alerts",
                    label: c("tabAlerts"),
                    content: !caseId ? noCase : detail ? <AlertList detail={detail} /> : waiting,
                  },
                  {
                    id: "log",
                    label: c("tabLog"),
                    content: !caseId ? (
                      noCase
                    ) : detail ? (
                      <CaseLog vessel={vessel} detail={detail} />
                    ) : (
                      waiting
                    ),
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
