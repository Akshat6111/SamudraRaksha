"use client";

import { Sailboat } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

import { LanguageSwitch } from "@/components/i18n/language-switch";
import { PhoneScreen } from "@/components/phone/screen";
import { Button } from "@/components/ui/button";
import type { Gps } from "@/lib/phone/use-gps";
import { useWhen } from "@/lib/phone/use-when";
import { isOpen } from "@/lib/trips/logic";
import type { Boat, NewTrip, Trip } from "@/lib/trips/types";

import { AtSea } from "./at-sea";
import { BackSafe } from "./back-safe";
import { BoatPicker } from "./boat-picker";
import { StartTrip } from "./start-trip";

/**
 * The fisher's screens, on whatever data it is given. The open trip of the chosen boat decides
 * what is shown; `onStart` and `onBack` answer whether the change was saved.
 */
export function FisherFlow({
  boats,
  trips,
  name,
  gps,
  tracked,
  now,
  account,
  seaCard,
  extra,
  busy = false,
  problem = null,
  onStart,
  onBack,
}: {
  boats: Boat[];
  /** the latest trip of each boat that has one */
  trips: Trip[];
  name: string;
  gps: Gps;
  /** the trip this phone sends positions for */
  tracked?: string;
  now: number;
  account: ReactNode;
  /** for the harbour of the boat on screen */
  seaCard: (boat: Boat) => ReactNode;
  extra?: ReactNode;
  busy?: boolean;
  problem?: string | null;
  onStart: (trip: NewTrip) => Promise<boolean>;
  onBack: (tripId: string) => Promise<boolean>;
}) {
  const t = useTranslations("phone");
  const when = useWhen(now);
  // a boat already out comes first
  const [boatId, setBoatId] = useState(() => trips.find(isOpen)?.boatId ?? boats[0]?.id ?? "");
  const [starting, setStarting] = useState(false);
  const [ended, setEnded] = useState<string | null>(null);

  const boat = boats.find((b) => b.id === boatId) ?? boats[0];
  const trip = trips.find((item) => item.boatId === boat.id) ?? null;
  const picker = <BoatPicker boats={boats} selected={boat.id} onSelect={setBoatId} />;

  if (isOpen(trip)) {
    const other = tracked !== trip.id && trips.find((item) => item.id === tracked);
    return (
      <AtSea
        key={trip.id}
        boat={boat}
        trip={trip}
        gps={gps}
        sendingFor={other ? boats.find((b) => b.id === other.boatId)?.regNo : undefined}
        now={now}
        account={account}
        picker={picker}
        extra={extra}
        busy={busy}
        problem={problem}
        onBack={async () => {
          if (await onBack(trip.id)) setEnded(trip.id);
        }}
      />
    );
  }
  if (trip && trip.id === ended && trip.returnedAt) {
    return (
      <BackSafe
        name={name}
        time={when(trip.returnedAt)}
        account={account}
        onNew={() => setEnded(null)}
      />
    );
  }
  if (starting) {
    return (
      <StartTrip
        boat={boat}
        now={now}
        account={account}
        busy={busy}
        problem={problem}
        onCancel={() => setStarting(false)}
        onStart={async (values) => {
          if (await onStart(values)) setStarting(false);
        }}
      />
    );
  }
  return (
    <PhoneScreen
      account={account}
      actions={
        <Button variant="dark" size="field" onClick={() => setStarting(true)}>
          <Sailboat aria-hidden="true" className="size-6" />
          {t("startTrip")}
        </Button>
      }
    >
      <LanguageSwitch className="mt-2" />
      {picker}
      <h1 className="mt-5 mb-3 text-xl font-semibold">
        {boat.harbour.name} · {t("seaToday")}
      </h1>
      {seaCard(boat)}
    </PhoneScreen>
  );
}
