"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { AlertsSwitch } from "@/components/phone/alerts-switch";
import { FamilyScreen } from "@/components/phone/family/family-screen";
import { BoatPicker } from "@/components/phone/fisher/boat-picker";
import { useLive } from "@/lib/phone/use-live";
import { useNow } from "@/lib/phone/use-now";
import { useWhen } from "@/lib/phone/use-when";
import { loadLive, reportProblem } from "@/lib/trips/data";
import { isOpen } from "@/lib/trips/logic";
import type { Report } from "@/lib/trips/types";

import { Waiting } from "./waiting";

const load = () => loadLive();

export function RealFamily({ start, account }: { start: number; account: ReactNode }) {
  const t = useTranslations("phone");
  const now = useNow(start);
  const when = useWhen(now);
  const { data, failed, updatedAt, reload } = useLive(load);
  const [boatId, setBoatId] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);

  if (!data || !data.boats.length) {
    const state = data ? "noBoat" : failed ? "failed" : "loading";
    return <Waiting account={account} state={state} onRetry={reload} />;
  }

  // the chosen boat, else one that is out
  const out = data.trips.find(isOpen)?.boatId;
  const boat = data.boats.find((b) => b.id === (boatId || out)) ?? data.boats[0];
  const trip = data.trips.find((item) => item.boatId === boat.id) ?? null;

  async function onReport(report: Report) {
    if (!trip) return;
    setBusy(true);
    setRefused(false);
    const sent = await reportProblem(trip.id, report);
    await reload();
    setBusy(false);
    setRefused(!sent);
  }

  return (
    <FamilyScreen
      boat={boat}
      trip={trip}
      search={trip ? (data.cases[trip.id] ?? null) : null}
      now={now}
      account={account}
      picker={<BoatPicker boats={data.boats} selected={boat.id} onSelect={setBoatId} />}
      extra={<AlertsSwitch />}
      demo={false}
      busy={busy}
      problem={
        refused
          ? t("reportFailed")
          : failed && updatedAt
            ? t("stale", { time: when(updatedAt) })
            : null
      }
      onReport={onReport}
    />
  );
}
