"use client";

import { Check, ChevronLeft, Clock, MapPin, Minus, Plus, Users, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useState } from "react";

import { PhoneScreen } from "@/components/phone/screen";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import {
  AREA_KM,
  BACK_TIMES,
  backAt,
  circle,
  CREW,
  DAY_CHOICES,
  firstBackChoice,
} from "@/lib/trips/logic";
import type { Boat, NewTrip } from "@/lib/trips/types";
import type { LngLat } from "@/lib/map/geometry";

import { AreaMap } from "./area-map";

function Choice({ className, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "bg-wash aria-pressed:bg-ink min-h-[60px] rounded-[18px] px-1 leading-tight aria-pressed:text-white disabled:opacity-40",
        className,
      )}
      {...props}
    />
  );
}

function Round({ label, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-[58px] place-items-center rounded-full bg-white disabled:opacity-40"
      {...props}
    />
  );
}

function Heading({ icon: Icon, children }: { icon: typeof Users; children: ReactNode }) {
  return (
    <h2 className="mt-5 mb-2.5 flex items-center gap-2 text-[1.1875rem] font-semibold">
      <Icon aria-hidden="true" className="size-6" />
      {children}
    </h2>
  );
}

export function StartTrip({
  boat,
  now,
  account,
  busy,
  problem,
  onStart,
  onCancel,
}: {
  boat: Boat;
  now: number;
  account: ReactNode;
  busy: boolean;
  problem: string | null;
  onStart: (trip: NewTrip) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("phone");
  const [crew, setCrew] = useState(CREW.usual);
  const [back, setBack] = useState(() => firstBackChoice(now));
  const [centre, setCentre] = useState<LngLat | null>(null);
  const [km, setKm] = useState(AREA_KM.usual);

  const dueAt = backAt(now, back.days, back.time);
  const ahead = dueAt !== null && Date.parse(dueAt) > now;
  const dayName = (days: number) =>
    days === 0 ? t("today") : days === 1 ? t("tomorrow") : t("inDays", { days });

  return (
    <PhoneScreen
      account={account}
      lead={
        <>
          <button
            type="button"
            aria-label={t("goBack")}
            onClick={onCancel}
            className="bg-wash grid size-11 flex-none place-items-center rounded-full"
          >
            <ChevronLeft aria-hidden="true" className="size-6" />
          </button>
          <h1 className="text-2xl font-bold">{t("startTrip")}</h1>
        </>
      }
      actions={
        <>
          {!ahead && (
            <p role="alert" className="text-accent-deep text-body">
              {t("timePassed")}
            </p>
          )}
          {problem && (
            <p role="alert" className="text-accent-deep text-body">
              {problem}
            </p>
          )}
          <Button
            variant="dark"
            size="field"
            disabled={busy || !ahead}
            onClick={() =>
              onStart({
                boatId: boat.id,
                crew,
                dueAt: dueAt!,
                area: centre ? circle(centre, km) : null,
              })
            }
          >
            <Check aria-hidden="true" className="size-6" />
            {t("confirmTrip")}
          </Button>
        </>
      }
    >
      <Heading icon={Users}>{t("crew")}</Heading>
      <div className="bg-wash flex items-center justify-between rounded-full p-2">
        <Round label={t("fewer")} disabled={crew <= CREW.least} onClick={() => setCrew(crew - 1)}>
          <Minus aria-hidden="true" className="size-6.5" />
        </Round>
        <output className="font-figure text-[2.75rem] font-light">{crew}</output>
        <Round label={t("more")} disabled={crew >= CREW.most} onClick={() => setCrew(crew + 1)}>
          <Plus aria-hidden="true" className="size-6.5" />
        </Round>
      </div>

      <Heading icon={Clock}>{t("backBy")}</Heading>
      <div role="group" aria-label={t("day")} className="grid grid-cols-4 gap-2">
        {DAY_CHOICES.map((days) => (
          <Choice
            key={days}
            aria-pressed={back.days === days}
            onClick={() => setBack({ ...back, days })}
            className="text-app font-semibold"
          >
            {dayName(days)}
          </Choice>
        ))}
      </div>
      <div role="group" aria-label={t("backBy")} className="mt-2 grid grid-cols-3 gap-2">
        {BACK_TIMES.map((time) => (
          <Choice
            key={time}
            aria-pressed={back.time === time}
            disabled={Date.parse(backAt(now, back.days, time)!) <= now}
            onClick={() => setBack({ ...back, time })}
            className="font-figure text-2xl"
          >
            {time}
          </Choice>
        ))}
      </div>
      <label className="mt-2 flex items-center justify-between gap-3 text-body font-semibold">
        {t("otherTime")}
        <input
          type="time"
          value={back.time}
          onChange={(event) => setBack({ ...back, time: event.target.value })}
          className="border-line rounded-input font-figure min-h-12 border bg-white px-3 text-xl"
        />
      </label>

      <Heading icon={MapPin}>{t("fishingArea")}</Heading>
      <AreaMap harbour={boat.harbour} centre={centre} km={km} onPick={setCentre} />
      {centre ? (
        <div className="mt-2 flex items-center gap-2">
          <p role="status" className="flex-1 text-lg font-semibold">
            {t("areaSize", { km })}
          </p>
          {[
            { label: t("smaller"), icon: Minus, next: km - AREA_KM.step },
            { label: t("bigger"), icon: Plus, next: km + AREA_KM.step },
          ].map(({ label, icon: Icon, next }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              disabled={next < AREA_KM.least || next > AREA_KM.most}
              onClick={() => setKm(next)}
              className="bg-wash grid size-12 place-items-center rounded-full disabled:opacity-40"
            >
              <Icon aria-hidden="true" className="size-6" />
            </button>
          ))}
          <button
            type="button"
            aria-label={t("cancel")}
            onClick={() => setCentre(null)}
            className="border-line grid size-12 place-items-center rounded-full border"
          >
            <X aria-hidden="true" className="size-6" />
          </button>
        </div>
      ) : (
        <p className="text-grey mt-2 text-body">{t("tapArea")}</p>
      )}
    </PhoneScreen>
  );
}
