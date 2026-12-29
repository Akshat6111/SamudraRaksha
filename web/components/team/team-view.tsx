"use client";

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useMemo, useState } from "react";

import { SeaMap } from "@/components/map/sea-map";
import { KeepScreenOn } from "@/components/phone/keep-screen-on";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TopBar } from "@/components/ui/top-bar";
import type { TeamZone } from "@/lib/control/team";
import { stamp } from "@/lib/i18n/stamp";
import { corners, type LngLat } from "@/lib/map/geometry";
import { SAVED_MIN_ZOOM, savedBox } from "@/lib/map/saved-tiles";
import { type SightingKind, unsent } from "@/lib/team/outbox";
import { sweepRoute } from "@/lib/team/route";
import { lines } from "@/lib/team/track";
import type { NewReport, Reports } from "@/lib/team/use-reports";
import type { Tracker } from "@/lib/team/use-tracker";

import { ReportList } from "./report-list";
import { place, SightingForm, type SightingValues } from "./sighting-form";

type Props = {
  /** sign out, or the demo's badge and leave button */
  account: ReactNode;
  zone: TeamZone | null;
  /** what to say while there is no zone */
  empty: string;
  /** the zone replaced an earlier one while the team was out */
  moved: boolean;
  /** when the zone was last read from the server */
  checkedAt: number | null;
  /** what is kept for offline use, in words */
  status: string;
  queue: Reports;
  tracker: Tracker;
  mapReady: boolean;
  extra?: ReactNode;
};

type Panel =
  { open: "actions" } | { open: "list" } | { open: "sighting"; kind: SightingKind; at: number };

/** A search team's screen. It knows nothing of where reports go, so the demo can share it. */
export function TeamView(props: Props) {
  const { account, zone, empty, moved, checkedAt, status, queue, tracker, mapReady, extra } = props;
  const t = useTranslations("team");
  const root = useTranslations();
  const locale = useLocale();
  const [panel, setPanel] = useState<Panel>({ open: "actions" });
  const [tapped, setTapped] = useState<LngLat | null>(null);
  const [asking, setAsking] = useState<"nothing" | "found" | null>(null);
  const [failed, setFailed] = useState(false);
  const [closedMove, setClosedMove] = useState<string | null>(null);

  const shape = zone ? JSON.stringify(zone.corners) : "";
  // made again only when the zone itself changes, so the camera stays where the searcher put it
  const view = useMemo(() => {
    if (!shape) return null;
    const ring = JSON.parse(shape) as LngLat[];
    const around = ring.flatMap(([lon, lat]): LngLat[] => [
      [lon - 0.15, lat - 0.12],
      [lon + 0.15, lat + 0.12],
    ]);
    return { points: corners(around), bounds: savedBox(ring) };
  }, [shape]);
  const route = zone?.effort ? sweepRoute(zone.corners, zone.effort) : undefined;
  const track = tracker.sweep ? lines(tracker.sweep.track) : [];

  const area = zone?.corners.map(([lon, lat]): [number, number] => [lat, lon]);
  // a "nothing found" already made for this zone, and not yet reflected in what we read
  const reported = queue.reports.find(
    (r) =>
      r.body.kind === "nothing" &&
      JSON.stringify(r.body.area) === JSON.stringify(area) &&
      (r.state === "waiting" ||
        r.state === "refused" ||
        (r.state === "sent" && r.createdAt > (checkedAt ?? 0))),
  );
  const searched = Boolean(zone?.searched) || reported?.state === "sent";

  const waiting = unsent(queue.reports);
  const refused = waiting.filter((r) => r.state === "refused").length;

  async function add(items: NewReport[]) {
    setFailed(false);
    try {
      await queue.add(items);
    } catch {
      // the phone could not keep it: the searcher must know now
      setFailed(true);
    }
  }

  function nothing() {
    if (!zone || !area) return;
    void add([
      {
        id: crypto.randomUUID(),
        body: {
          kind: "nothing",
          caseId: zone.caseId,
          letter: zone.letter,
          area,
          pod: zone.pod,
          at: new Date().toISOString(),
        },
      },
    ]);
  }

  function sighting({ seen, position, jpeg, at }: SightingValues) {
    if (!zone) return;
    const id = crypto.randomUUID();
    const items: NewReport[] = [
      { id, body: { kind: "sighting", caseId: zone.caseId, seen, position, at } },
    ];
    if (jpeg) {
      items.push({
        id: crypto.randomUUID(),
        body: { kind: "photo", caseId: zone.caseId, after: id, jpeg, at },
      });
    }
    void add(items);
    setPanel({ open: "actions" });
  }

  function finishSweep() {
    const done = tracker.finish();
    if (!zone || !done) return;
    // a single point is not a path
    if (done.track.some((piece) => piece.length > 1)) {
      void add([
        {
          id: crypto.randomUUID(),
          body: {
            kind: "sweep",
            caseId: done.caseId,
            letter: done.letter,
            assignmentId: done.assignmentId,
            teamId: done.teamId,
            startedAt: done.startedAt,
            at: new Date().toISOString(),
            track: done.track,
          },
        },
      ]);
    }
    // only for the zone that was swept, not one that has replaced it
    if (done.assignmentId === zone.id && !searched && !reported) setAsking("nothing");
  }

  function openSighting(kind: SightingKind) {
    setTapped(null);
    setPanel({ open: "sighting", kind, at: Date.now() });
  }

  const mine = tracker.position;

  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col">
      <TopBar title={root("screens.team")}>{account}</TopBar>
      <div className="relative min-h-0 flex-1">
        {zone && view && mapReady ? (
          <SeaMap
            key={shape}
            label={t("map")}
            unavailableLabel={root("common.noMap")}
            className="absolute! inset-0 [&_.maplibregl-ctrl-group]:hidden [&_.maplibregl-ctrl-top-right]:top-24"
            points={view.points}
            padding={{ top: 90, bottom: 40, side: 40 }}
            limit={{ bounds: view.bounds, minZoom: SAVED_MIN_ZOOM }}
            globe={false}
            onTap={panel.open === "sighting" ? setTapped : undefined}
            markers={mine ? [{ kind: "me", at: mine.at }] : []}
            drift={{
              zones: [{ ring: zone.corners, letter: zone.letter, searched }],
              route,
              swept: track,
              sightings: panel.open === "sighting" && tapped ? [tapped] : [],
            }}
          />
        ) : (
          <div className="bg-sea absolute inset-0" />
        )}
        {zone && (
          <header className="shadow-float rounded-dialog absolute inset-x-3 top-3 bg-white px-4 py-3">
            <b className="block text-lg font-semibold">{zone.team}</b>
            <span className="text-grey">{t("zone", { letter: zone.letter, boat: zone.boat })}</span>
            {zone.searchAt && (
              <span className="text-grey block text-caption">
                {t("searchAt", { time: stamp(locale, zone.searchAt) })}
              </span>
            )}
          </header>
        )}
        {zone && moved && closedMove !== zone.id && (
          <div role="status" className="absolute inset-x-3 top-28">
            <button
              type="button"
              onClick={() => setClosedMove(zone.id)}
              className="bg-late-screen rounded-card w-full px-4 py-3 text-left text-white"
            >
              <b className="block">{t("movedTitle")}</b>
              {t("movedText")}
            </button>
          </div>
        )}
      </div>
      <section className="border-line grid max-h-[62dvh] flex-none gap-3 overflow-y-auto border-t bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {failed && (
          <p role="alert" className="text-accent-deep font-semibold">
            {t("storeFailed")}
          </p>
        )}
        {!zone && panel.open !== "list" && (
          <p role="status" className="text-lead">
            {empty}
          </p>
        )}
        {zone && panel.open === "actions" && (
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-grey text-small">{t("sweepTime")}</dt>
              <dd className="font-figure text-3xl font-light">
                {zone.effort ? t("hours", { hours: zone.effort.hours }) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-grey text-small">{t("chance")}</dt>
              <dd className="font-figure text-3xl font-light">{Math.round(100 * zone.success)}%</dd>
            </div>
          </dl>
        )}
        {zone && panel.open === "actions" && (
          <>
            <p className="text-grey text-caption">
              {tracker.denied
                ? t("gpsOff")
                : mine
                  ? t("gpsAt", { position: place(mine.at), time: stamp(locale, mine.time, false) })
                  : t("gpsNone")}
            </p>
            {tracker.sweep && (
              <div>
                <p className="text-grey text-caption">
                  {t("sweeping", { time: stamp(locale, tracker.sweep.startedAt, false) })}
                  {track.length > 1 && ` · ${t("gaps", { count: track.length - 1 })}`}
                  <br />
                  {t("screenNote")}
                </p>
                <KeepScreenOn />
              </div>
            )}
          </>
        )}
        {/* a live region around the button, so that the button keeps its own words */}
        {panel.open !== "list" && (
          <div role="status" className="grid">
            <button
              type="button"
              className="border-line rounded-card min-h-11 border px-3 py-2 text-left text-small"
              onClick={() => setPanel({ open: "list" })}
            >
              <span>
                {status}
                {waiting.length - refused > 0 &&
                  ` · ${t("statusWaiting", { count: waiting.length - refused })}`}
              </span>
              {refused > 0 && (
                <b className="text-accent-deep block">{t("statusRefused", { count: refused })}</b>
              )}
              {waiting.length - refused > 0 && (
                <span className="text-grey block text-caption">{t("openOnly")}</span>
              )}
            </button>
          </div>
        )}
        {panel.open === "list" && (
          <ReportList
            reports={queue.reports}
            sendingId={queue.sendingId}
            onRetry={queue.retry}
            onRadio={queue.toldByRadio}
            onClose={() => setPanel({ open: "actions" })}
          />
        )}
        {zone && panel.open === "sighting" && (
          <SightingForm
            firstKind={panel.kind}
            position={mine}
            tapped={tapped}
            openedAt={panel.at}
            onClearTap={() => setTapped(null)}
            onSend={sighting}
            onCancel={() => setPanel({ open: "actions" })}
          />
        )}
        {zone && panel.open === "actions" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="large"
                onClick={
                  tracker.sweep
                    ? finishSweep
                    : () =>
                        tracker.start({
                          assignmentId: zone.id,
                          caseId: zone.caseId,
                          teamId: zone.teamId,
                          letter: zone.letter,
                        })
                }
              >
                {t(tracker.sweep ? "finishSweep" : "startSweep")}
              </Button>
              <Button size="large" onClick={() => openSighting("debris")}>
                {t("sighting")}
              </Button>
            </div>
            <Button
              variant="dark"
              size="tall"
              disabled={searched || Boolean(reported)}
              onClick={() => setAsking("nothing")}
            >
              {searched ? t("sent") : reported ? t("waiting") : t("nothing")}
            </Button>
            <Button variant="safe" size="tall" onClick={() => setAsking("found")}>
              {t("found")}
            </Button>
          </>
        )}
        {extra}
      </section>
      <ConfirmDialog
        open={asking === "nothing"}
        title={t("confirmTitle", { letter: zone?.letter ?? "" })}
        cancelLabel={t("notYet")}
        confirmLabel={t("confirm")}
        onClose={(confirmed) => {
          setAsking(null);
          if (confirmed) nothing();
        }}
      >
        {t("confirmText")}
      </ConfirmDialog>
      <ConfirmDialog
        open={asking === "found"}
        title={t("foundTitle")}
        cancelLabel={t("notYet")}
        confirmLabel={t("foundYes")}
        onClose={(confirmed) => {
          setAsking(null);
          // the form asks where, and sends it
          if (confirmed) openSighting("boat");
        }}
      >
        {t("foundText")}
      </ConfirmDialog>
    </div>
  );
}
