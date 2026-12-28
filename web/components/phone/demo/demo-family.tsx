"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { FamilyScreen } from "@/components/phone/family/family-screen";
import { Segmented } from "@/components/ui/segmented";
import { DEMO_BOATS, type DemoScene, demoScene } from "@/lib/demo/trips";
import { useNow } from "@/lib/phone/use-now";
import { pastDue } from "@/lib/trips/logic";

/** The family's screen on made-up data. A report changes only this page. */
export function DemoFamily({ start, account }: { start: number; account: ReactNode }) {
  const t = useTranslations("phone");
  const now = useNow(start);
  const [shown, setShown] = useState<DemoScene>("sea");
  const [data, setData] = useState(() => demoScene("sea", start));

  function show(scene: DemoScene) {
    setShown(scene);
    setData(demoScene(scene, Date.now()));
  }

  const colour = shown !== "sea";
  return (
    <FamilyScreen
      demo
      boat={DEMO_BOATS[0]}
      trip={data.trip}
      search={data.search}
      now={now}
      account={account}
      extra={
        <div className="mt-6 self-stretch">
          <p className="mb-1.5 text-caption">{t("demoShow")}</p>
          <Segmented<DemoScene>
            label={t("demoShow")}
            value={shown}
            onChange={show}
            onColour={colour}
            options={[
              { value: "sea", label: t("atSea") },
              { value: "late", label: t("late") },
              { value: "safe", label: t("backSafe") },
            ]}
          />
        </div>
      }
      onReport={() => {
        const time = new Date().toISOString();
        setData(({ trip, search }) => ({
          trip: pastDue(trip, Date.now()) ? { ...trip, status: "overdue" } : trip,
          search: {
            openedAt: search?.openedAt ?? time,
            reportedAt: search?.reportedAt ?? time,
          },
        }));
      }}
    />
  );
}
