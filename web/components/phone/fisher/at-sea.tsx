"use client";

import { CircleCheck, Cloud, LocateOff, Navigation, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useMemo, useState } from "react";

import { type MapMarker, SeaMap } from "@/components/map/sea-map";
import { KeepScreenOn } from "@/components/phone/keep-screen-on";
import { PhoneScreen } from "@/components/phone/screen";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { stamp } from "@/lib/i18n/stamp";
import type { LngLat } from "@/lib/map/geometry";
import type { Gps } from "@/lib/phone/use-gps";
import { sameIndianDay } from "@/lib/trips/logic";
import type { Boat, Trip } from "@/lib/trips/types";

const GPS = {
  finding: { icon: Navigation, look: "bg-wash text-ink" },
  sent: { icon: Navigation, look: "bg-safe-wash text-safe-ink" },
  offline: { icon: Cloud, look: "bg-careful-wash text-careful-text" },
  denied: { icon: LocateOff, look: "bg-late-wash text-accent-deep" },
};

export function AtSea({
  boat,
  trip,
  gps,
  sendingFor,
  now,
  account,
  picker,
  extra,
  busy,
  problem,
  onBack,
}: {
  boat: Boat;
  trip: Trip;
  gps: Gps;
  /** set when this phone is sending for another of the owner's boats */
  sendingFor?: string;
  now: number;
  account: ReactNode;
  picker: ReactNode;
  /** the demo's own controls */
  extra?: ReactNode;
  busy: boolean;
  problem: string | null;
  onBack: () => void;
}) {
  const t = useTranslations("phone");
  const locale = useLocale();
  const [asking, setAsking] = useState(false);
  const due = Date.parse(trip.dueAt);
  const position = trip.lastFix?.position;
  const minutes = trip.lastFix
    ? Math.max(0, Math.round((now - Date.parse(trip.lastFix.at)) / 60_000))
    : 0;
  const { icon: Icon, look } = GPS[sendingFor ? "finding" : gps];
  const sending = {
    finding: t("findingLocation"),
    sent: t("locationSent", { minutes }),
    offline: t("noSignal"),
    denied: t("locationOff"),
  }[gps];
  const said = sendingFor ? t("sendingFor", { boat: sendingFor }) : sending;

  const [lon, lat] = position ?? boat.harbour.at;
  const points = useMemo<LngLat[]>(
    () => [
      [lon - 0.18, lat + 0.12],
      [lon + 0.18, lat - 0.12],
    ],
    [lon, lat],
  );
  const markers = useMemo<MapMarker[]>(() => {
    const town: MapMarker = {
      kind: "town",
      text: boat.harbour.name,
      at: boat.harbour.at,
      anchor: "right",
    };
    return position ? [town, { kind: "me", at: position }] : [town];
  }, [boat, position]);

  return (
    <PhoneScreen
      account={account}
      actions={
        <>
          {problem && (
            <p role="alert" className="text-accent-deep text-body">
              {problem}
            </p>
          )}
          <Button variant="safe" size="huge" disabled={busy} onClick={() => setAsking(true)}>
            <CircleCheck aria-hidden="true" className="size-9" />
            {t("imBack")}
          </Button>
        </>
      }
    >
      {picker}
      <h1 className="mt-4 text-xl font-semibold">
        {t("atSea")} · {boat.regNo}
      </h1>
      {trip.status === "overdue" && (
        <p
          role="status"
          className="bg-late-wash text-accent-deep mt-2 flex items-center gap-3 rounded-[20px] px-4 py-3 text-lg font-semibold"
        >
          <TriangleAlert aria-hidden="true" className="size-7 flex-none" />
          {t("markedLate")}
        </p>
      )}
      <p className="text-grey mt-2 text-lg">
        {t("backBy")}
        {!sameIndianDay(due, now) && ` · ${stamp(locale, due).split(",")[0]}`}
      </p>
      <p className="font-figure text-[5.75rem] leading-none font-extralight tracking-tight">
        {stamp(locale, due, false)}
      </p>
      <p
        role="status"
        className={cn(
          "mt-3 flex items-center gap-3 rounded-[20px] px-4 py-3.5 text-[1.0625rem] leading-snug font-semibold",
          look,
        )}
      >
        <Icon aria-hidden="true" className="size-7 flex-none" />
        {said}
      </p>
      <SeaMap
        label={t("positionMap")}
        unavailableLabel={t("positionMap")}
        className="rounded-card mt-3.5 h-44 flex-none overflow-hidden"
        points={points}
        padding={{ top: 16, bottom: 16, side: 16 }}
        markers={markers}
        globe={false}
        interactive={false}
      />
      <p className="text-grey mt-3 text-body">{t("keepOpen")}</p>
      <KeepScreenOn />
      {extra}
      <ConfirmDialog
        open={asking}
        title={t("backTitle")}
        cancelLabel={t("notYet")}
        confirmLabel={t("imBack")}
        onClose={(yes) => {
          setAsking(false);
          if (yes) onBack();
        }}
      >
        {t("backText")}
      </ConfirmDialog>
    </PhoneScreen>
  );
}
