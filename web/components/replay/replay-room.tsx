"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";

import { usePlayback } from "@/components/control/use-playback";
import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { MapLoading } from "@/components/states/loading";
import { OVER_MAP, StateCard } from "@/components/states/state-card";
import { Button } from "@/components/ui/button";
import { TopBar } from "@/components/ui/top-bar";
import {
  LAST_HOUR,
  loadIndex,
  loadReplay,
  type Replay,
  type ReplayIndex,
  replayPoints,
  replayView,
} from "@/lib/replay/data";
import { nearestHarbours } from "@/lib/replay/locator";

import { useReplayTime } from "./replay-time";
import { Locator } from "./locator";
import { ResultPanel } from "./result-panel";

const PADDING = { top: 40, bottom: 110, side: 40 };
const NARROW_PADDING = { top: 30, bottom: 170, side: 24 };

export function ReplayRoom() {
  const t = useTranslations();
  const time = useReplayTime();
  const [index, setIndex] = useState<ReplayIndex>();
  const [picked, setPicked] = useState<string>();
  const [replay, setReplay] = useState<Replay>();
  const [failed, setFailed] = useState(false);
  const [ran, setRan] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const { at, play, scrub, reset } = usePlayback(LAST_HOUR, 0);
  const hour = Math.round(at);

  const fail = useCallback((error: unknown) => {
    console.warn(error);
    setFailed(true);
  }, []);
  const loadList = useCallback(() => {
    loadIndex().then((found) => {
      setIndex(found);
      setPicked((now) => now ?? found.buoys[0].buoy);
    }, fail);
  }, [fail]);
  useEffect(loadList, [loadList]);

  useEffect(() => {
    if (!picked) return;
    let gone = false;
    loadReplay(picked).then((found) => !gone && setReplay(found), fail);
    return () => {
      gone = true;
    };
  }, [picked, fail]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 899px)");
    const change = () => setNarrow(media.matches);
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  function choose(buoy: string) {
    reset();
    setRan(false);
    setRevealed(false);
    setFailed(false);
    setPicked(buoy);
  }

  const current = replay?.buoy === picked ? replay : undefined;
  const points = useMemo(
    () => (current ? replayPoints(current, revealed) : []),
    [current, revealed],
  );
  const view = useMemo(
    () => (current ? replayView(current, hour, ran, revealed) : undefined),
    [current, hour, ran, revealed],
  );
  const markers = useMemo<MapMarker[]>(
    () =>
      current
        ? [
            // the map hides a label that is not wholly in view
            ...nearestHarbours(current.start).map((harbour): MapMarker => ({
              kind: "town",
              text: harbour.name,
              at: harbour.at,
              anchor: "right",
              offset: [3, 0],
            })),
            { kind: "boat", at: current.start },
          ]
        : [],
    [current],
  );
  const beach = useMemo(() => {
    const exact = view?.exact;
    return exact
      ? { points: exact.outer.flat(), from: exact.centre, text: t("room.beach") }
      : undefined;
  }, [view, t]);

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <TopBar title={t("replay.title")}>
        <span className="bg-wash rounded-full px-3 py-1 text-caption font-semibold">
          {t("replay.badge")}
        </span>
        <Link href="/proof" className="font-semibold underline max-lg:sr-only">
          {t("proof.link")}
        </Link>
        <Link
          href="/"
          className="inline-flex items-center justify-center font-semibold underline touch:min-h-11 touch:min-w-11"
        >
          {t("replay.back")}
        </Link>
      </TopBar>
      <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[300px_1fr_340px]">
        <aside className="border-line order-2 p-5 max-lg:border-t lg:order-1 lg:overflow-y-auto lg:border-r">
          <h2 className="text-xl font-semibold">{t("replay.pick")}</h2>
          <p className="text-grey text-caption mt-1">{t("replay.about")}</p>
          <ul className="my-3">
            {index?.buoys.map((item) => (
              <li key={item.buoy}>
                <button
                  type="button"
                  aria-current={item.buoy === picked}
                  onClick={() => choose(item.buoy)}
                  className="hover:bg-wash aria-[current=true]:bg-late-wash block min-h-11 w-full rounded-lg px-3 py-2.5 text-left"
                >
                  <b className="block">{t("replay.buoy", { id: item.buoy.slice(-6) })}</b>
                  <span className="text-grey text-caption">{time(item.startUtc)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-grey text-caption">{t("replay.rule")}</p>
          <p className="mt-2">
            <Link href="/proof" className="inline-block py-2.5 font-semibold underline">
              {t("proof.link")}
            </Link>
          </p>
        </aside>

        <section className="relative order-1 h-[max(420px,62dvh)] flex-none lg:order-2 lg:h-auto">
          {current ? (
            <SeaMap
              waitOnPhone
              label={t("replay.map", { id: current.buoy })}
              unavailableLabel={t("common.noMap")}
              className="absolute! inset-0"
              points={points}
              padding={narrow ? NARROW_PADDING : PADDING}
              markers={markers}
              drift={view}
              beach={beach}
            />
          ) : (
            <div className="bg-sea absolute inset-0" />
          )}
          {current && <Locator points={points} label={t("replay.locator")} />}
          {!current && !failed && <MapLoading label={t("replay.loading")} />}
          {failed && (
            <StateCard
              tone="bad"
              icon={TriangleAlert}
              className={OVER_MAP}
              title={t("replay.failed")}
              text=""
              action={
                <Button
                  variant="dark"
                  size="large"
                  onClick={() => {
                    setFailed(false);
                    loadList();
                  }}
                >
                  {t("common.retry")}
                </Button>
              }
            />
          )}
          <div className="shadow-float absolute inset-x-2 bottom-2 z-10 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-[22px] bg-white p-2.5 lg:inset-x-4 lg:bottom-4 xl:flex-nowrap xl:rounded-full">
            <Button
              variant="dark"
              disabled={!current}
              onClick={() => {
                setRan(true);
                play(LAST_HOUR, 0);
              }}
            >
              {t("replay.run")}
            </Button>
            <input
              type="range"
              min={0}
              max={LAST_HOUR}
              step={3}
              value={hour - (hour % 3)}
              disabled={!ran}
              aria-label={t("replay.slider")}
              aria-valuetext={`+${hour} h`}
              onChange={(event) => scrub(Number(event.target.value))}
              className="scrub min-h-11 min-w-32 flex-1 disabled:cursor-default disabled:opacity-40"
              style={{ "--done": `${(hour / LAST_HOUR) * 100}%` } as React.CSSProperties}
            />
            <output className="w-12 font-bold">+{hour - (hour % 3)} h</output>
            <span className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
              <i className="bg-cloud-50 h-2.5 w-3.5 rounded-[3px]" />
              50%
              <i className="border-cloud-line ml-2 h-2.5 w-3.5 rounded-[3px] border-[1.5px] border-dashed" />
              90%
              <i className="bg-ink ml-2 h-[3px] w-3.5" />
              {t("replay.track")}
            </span>
          </div>
        </section>

        <aside className="border-line order-3 p-5 max-lg:border-t lg:overflow-y-auto lg:border-l">
          {current && index && (
            <ResultPanel
              replay={current}
              check={index.check}
              hour={hour - (hour % 3)}
              ran={ran}
              revealed={revealed}
              onReveal={() => {
                setRevealed(true);
                scrub(hour || LAST_HOUR);
              }}
            />
          )}
        </aside>
      </main>
    </div>
  );
}
