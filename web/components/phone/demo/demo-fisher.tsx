"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { FisherFlow } from "@/components/phone/fisher/fisher-flow";
import { type SeaLevel, SeaLevelCard } from "@/components/phone/sea-card";
import { Segmented } from "@/components/ui/segmented";
import { DEMO_BOATS, DEMO_SEA, demoStart } from "@/lib/demo/trips";
import { useNow } from "@/lib/phone/use-now";
import type { Trip } from "@/lib/trips/types";

/** The fisher's screens on made-up data, held in this page only: a reload starts again. */
export function DemoFisher({ start, account }: { start: number; account: ReactNode }) {
  const t = useTranslations("phone");
  const now = useNow(start);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [level, setLevel] = useState<SeaLevel>("safe");
  const [signal, setSignal] = useState<"on" | "off">("on");

  return (
    <FisherFlow
      boats={DEMO_BOATS}
      trips={trips}
      name="Ravi"
      gps={signal === "on" ? "sent" : "offline"}
      now={now}
      account={account}
      seaCard={() => <SeaLevelCard level={level} onLevel={setLevel} {...DEMO_SEA[level]} />}
      extra={
        <div className="mt-5">
          <p className="text-grey mb-1.5 text-caption">{t("demoShow")}</p>
          <Segmented<"on" | "off">
            label={t("demoShow")}
            value={signal}
            onChange={setSignal}
            options={[
              { value: "on", label: t("demoSignal") },
              { value: "off", label: t("demoNoSignal") },
            ]}
          />
        </div>
      }
      onStart={async (values) => {
        const trip = demoStart(values, Date.now());
        setTrips((all) => [...all.filter((item) => item.boatId !== trip.boatId), trip]);
        return true;
      }}
      onBack={async (tripId) => {
        const returnedAt = new Date().toISOString();
        setTrips((all) =>
          all.map((item) =>
            item.id === tripId ? { ...item, status: "returned", returnedAt } : item,
          ),
        );
        return true;
      }}
    />
  );
}
