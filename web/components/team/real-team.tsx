"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";

import { SignOutButton } from "@/components/auth/sign-out-button";
import { useOnline } from "@/components/states/offline-banner";
import { loadTeamZone } from "@/lib/control/team";
import { useRealtime } from "@/lib/control/use-realtime";
import { stamp } from "@/lib/i18n/stamp";
import { unsent } from "@/lib/team/outbox";
import { useReports } from "@/lib/team/use-reports";
import { useSavedZone } from "@/lib/team/use-saved-zone";
import { useTracker } from "@/lib/team/use-tracker";
import { useLive } from "@/lib/phone/use-live";

import { TeamView } from "./team-view";

/** The signed-in searcher's screen: the server's zone when there is one, else the saved one. */
export function RealTeam({ userId }: { userId: string }) {
  const t = useTranslations("team");
  const locale = useLocale();
  const online = useOnline();
  const { data, failed, reload } = useLive(loadTeamZone);
  const again = useCallback(() => void reload(), [reload]);
  useRealtime(again);
  const { saved, looked, mapReady, saving, moved } = useSavedZone(userId, data);
  const queue = useReports(userId, again);
  const tracker = useTracker(userId);

  const zone = data ? data.zone : (saved?.zone ?? null);
  const checkedAt = saved?.checkedAt ?? null;
  const old = !online || failed;
  const status = !zone
    ? t("statusNoZone")
    : old && checkedAt
      ? // without a saved map the screen may be blank: say so rather than leave it to be found
        t(saved?.mapAt ? "statusStale" : "statusStaleNoMap", { time: stamp(locale, checkedAt) })
      : saving === "saved" && saved?.mapAt
        ? t("statusSaved", { time: stamp(locale, saved.mapAt) })
        : t(saving === "failed" ? "statusNotSaved" : "statusSaving");
  const waiting = unsent(queue.reports).length;

  return (
    <TeamView
      account={
        <SignOutButton
          warning={
            waiting
              ? {
                  title: t("signOutTitle"),
                  text: t("signOutText", { count: waiting }),
                  cancel: t("stay"),
                }
              : undefined
          }
        />
      }
      zone={zone}
      empty={data ? t("none") : !looked ? t("loading") : failed ? t("needsSignal") : t("loading")}
      moved={moved}
      checkedAt={checkedAt}
      status={status}
      queue={queue}
      tracker={tracker}
      mapReady={mapReady}
    />
  );
}
