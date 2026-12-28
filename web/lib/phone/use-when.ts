"use client";

import { useLocale } from "next-intl";

import { stamp } from "@/lib/i18n/stamp";
import { sameIndianDay } from "@/lib/trips/logic";

/** A time in India: the clock alone for today, with the date for any other day. */
export function useWhen(now: number) {
  const locale = useLocale();
  return (at: string | number) => {
    const time = typeof at === "number" ? at : Date.parse(at);
    return stamp(locale, time, !sameIndianDay(time, now));
  };
}
