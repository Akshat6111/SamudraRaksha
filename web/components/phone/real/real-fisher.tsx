"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useState } from "react";

import { AlertsSwitch } from "@/components/phone/alerts-switch";
import { FisherFlow } from "@/components/phone/fisher/fisher-flow";
import { SeaForecastCard } from "@/components/phone/sea-card";
import { useGps } from "@/lib/phone/use-gps";
import { useLive } from "@/lib/phone/use-live";
import { useNow } from "@/lib/phone/use-now";
import { loadSea } from "@/lib/sea/data";
import { endTrip, loadLive, startTrip } from "@/lib/trips/data";
import { isOpen } from "@/lib/trips/logic";
import type { NewTrip, Trip } from "@/lib/trips/types";

import { Waiting } from "./waiting";

/** Which trip this phone is the boat's phone for. */
const TRACKED = "sr-trip";
/** The job makes a new forecast every few hours. */
const SEA_EVERY_MS = 10 * 60_000;

export function RealFisher({
  userId,
  name,
  start,
  account,
}: {
  userId: string;
  name: string;
  start: number;
  account: ReactNode;
}) {
  const t = useTranslations("phone");
  const now = useNow(start);
  const { data, failed, reload, change } = useLive(useCallback(() => loadLive(userId), [userId]));
  const sea = useLive(loadSea, SEA_EVERY_MS);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // the trip started on this phone, else the one that left last
  const open = (data?.trips.filter(isOpen) ?? []).sort(
    (a, b) => Date.parse(b.departAt) - Date.parse(a.departAt),
  );
  // read only once data is here, which is never on the server
  const mine = data ? localStorage.getItem(TRACKED) : null;
  const tracked = open.find((trip) => trip.id === mine) ?? open[0] ?? null;
  const { gps, last, send } = useGps(tracked?.id ?? null);

  if (!data || !data.boats.length) {
    const state = data ? "noBoat" : failed ? "failed" : "loading";
    return <Waiting account={account} state={state} onRetry={reload} />;
  }

  const newer = (trip: Trip) =>
    last && last.tripId === trip.id && (!trip.lastFix || last.at > trip.lastFix.at)
      ? { ...trip, lastFix: { at: last.at, position: last.position } }
      : trip;

  async function onStart(values: NewTrip) {
    const boat = data!.boats.find((b) => b.id === values.boatId)!;
    setBusy(true);
    setProblem(null);
    const result = await startTrip(boat, values);
    setBusy(false);
    if (result === "failed" || result === "alreadyOut") {
      setProblem(t(result === "failed" ? "notSaved" : "alreadyOut"));
      if (result === "alreadyOut") void reload();
      return false;
    }
    localStorage.setItem(TRACKED, result.tripId);
    const trip: Trip = {
      id: result.tripId,
      boatId: boat.id,
      status: "at_sea",
      crew: values.crew,
      departAt: result.departAt,
      dueAt: values.dueAt,
      returnedAt: null,
      lastFix: null,
    };
    change((live) => ({
      ...live,
      trips: [...live.trips.filter((item) => item.boatId !== boat.id), trip],
    }));
    void reload();
    return true;
  }

  async function onBack(tripId: string) {
    setBusy(true);
    setProblem(null);
    // positions are refused once the trip is over, so what is waiting goes first
    await send().catch(() => {});
    const returnedAt = new Date().toISOString();
    const saved = await endTrip(tripId, returnedAt);
    setBusy(false);
    if (!saved) {
      setProblem(t("notSaved"));
      void reload();
      return false;
    }
    change((live) => ({
      ...live,
      trips: live.trips.map((item) =>
        item.id === tripId ? { ...item, status: "returned", returnedAt } : item,
      ),
    }));
    void reload();
    return true;
  }

  return (
    <FisherFlow
      boats={data.boats}
      trips={data.trips.map(newer)}
      tracked={tracked?.id}
      name={name}
      gps={gps}
      now={now}
      account={account}
      seaCard={(boat) => (
        <>
          {/* never earlier than the server's clock, so a slow phone cannot make it look fresh */}
          <SeaForecastCard forecast={sea.data?.get(boat.harbour.id)} now={Math.max(now, start)} />
          <AlertsSwitch />
        </>
      )}
      extra={<AlertsSwitch />}
      busy={busy}
      problem={problem}
      onStart={onStart}
      onBack={onBack}
    />
  );
}
