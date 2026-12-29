"use client";

import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";

import { WakingNotice } from "@/components/api/waking-notice";
import { useProblemText } from "@/components/control/live/problem";
import { SeaMap } from "@/components/map/sea-map";
import { OfflineBanner } from "@/components/states/offline-banner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { TopBar } from "@/components/ui/top-bar";
import { ApiError } from "@/lib/api/errors";
import { loadTeamZone, reportNothing } from "@/lib/control/team";
import { useRealtime } from "@/lib/control/use-realtime";
import { stamp } from "@/lib/i18n/stamp";
import { corners } from "@/lib/map/geometry";
import { useLive } from "@/lib/phone/use-live";

/** A search team's zone and one report. Online only: offline use comes with Step 3.5. */
export function TeamScreen({ account }: { account: ReactNode }) {
  const t = useTranslations("team");
  const root = useTranslations();
  const locale = useLocale();
  const problemText = useProblemText();
  const { data, failed, reload } = useLive(loadTeamZone);
  useRealtime(useCallback(() => void reload(), [reload]));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  // a report sent again after a doubtful answer must be the very same report
  const attempts = useRef(new Map<string, { id: string; at: string }>());

  const zone = data?.zone ?? null;
  // room around the zone, so the coast is in view when it is near
  const points = useMemo(
    () =>
      zone
        ? corners(
            zone.corners.flatMap(([lon, lat]): [number, number][] => [
              [lon - 0.25, lat - 0.2],
              [lon + 0.25, lat + 0.2],
            ]),
          )
        : null,
    [zone],
  );

  async function send() {
    if (!zone) return;
    setBusy(true);
    setProblem("");
    const attempt = attempts.current.get(zone.id) ?? {
      id: `${zone.id}-${Date.now().toString(36)}`,
      at: new Date().toISOString(),
    };
    attempts.current.set(zone.id, attempt);
    try {
      await reportNothing(zone, attempt.id, attempt.at);
      await reload();
    } catch (error) {
      setProblem(error instanceof ApiError ? problemText(error) : t("failed"));
    }
    setBusy(false);
  }

  return (
    <div className="flex h-dvh flex-col">
      <TopBar title={root("screens.team")}>{account}</TopBar>
      <OfflineBanner />
      <div className="relative min-h-0 flex-1">
        {zone && points ? (
          <SeaMap
            key={zone.id}
            label={t("map")}
            unavailableLabel={root("common.noMap")}
            className="absolute! inset-0 [&_.maplibregl-ctrl-group]:hidden [&_.maplibregl-ctrl-top-right]:top-24"
            points={points}
            padding={{ top: 90, bottom: 40, side: 56 }}
            globe={false}
            drift={{
              zones: [{ ring: zone.corners, letter: zone.letter, searched: zone.searched }],
            }}
          />
        ) : (
          <div className="bg-sea absolute inset-0" />
        )}
        {zone && (
          <header className="shadow-float rounded-dialog absolute inset-x-3 top-3 mx-auto max-w-md bg-white px-4 py-3">
            <b className="block text-lg font-semibold">{zone.team}</b>
            <span className="text-grey">{t("zone", { letter: zone.letter, boat: zone.boat })}</span>
          </header>
        )}
      </div>
      <section className="border-line mx-auto grid w-full max-w-md gap-3 border-t bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {!zone && (
          <p role="status" className="text-lead">
            {data ? t("none") : failed ? t("needsSignal") : t("loading")}
          </p>
        )}
        {zone && (
          <>
            <dl className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-grey text-small">{t("searchAt")}</dt>
                <dd className="text-lead font-semibold">
                  {zone.searchAt ? stamp(locale, zone.searchAt) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-grey text-small">{t("chance")}</dt>
                <dd className="font-figure text-3xl font-light">
                  {Math.round(100 * zone.success)}%
                </dd>
              </div>
            </dl>
            <WakingNotice />
            {problem && (
              <p role="alert" className="text-accent-deep">
                {problem}
              </p>
            )}
            <Button
              variant="dark"
              size="tall"
              disabled={busy || zone.searched}
              onClick={() => setAsking(true)}
            >
              {zone.searched ? t("sent") : t("nothing")}
            </Button>
            <p className="text-grey text-caption">{t("needsSignal")}</p>
          </>
        )}
      </section>
      <ConfirmDialog
        open={asking}
        title={t("confirmTitle", { letter: zone?.letter ?? "" })}
        cancelLabel={t("notYet")}
        confirmLabel={t("confirm")}
        onClose={(confirmed) => {
          setAsking(false);
          if (confirmed) void send();
        }}
      >
        {t("confirmText")}
      </ConfirmDialog>
    </div>
  );
}
