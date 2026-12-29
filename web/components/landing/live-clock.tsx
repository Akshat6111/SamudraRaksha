"use client";

import { useLocale } from "next-intl";
import { useEffect, useState } from "react";

import { stamp } from "@/lib/i18n/stamp";

/** The time now in India, starting from the server's so nothing jumps. */
export function LiveClock({ first }: { first: string }) {
  const locale = useLocale();
  const [time, setTime] = useState(first);
  useEffect(() => {
    const timer = setInterval(() => setTime(stamp(locale, new Date(), false)), 1000);
    return () => clearInterval(timer);
  }, [locale]);
  return <time className="font-bold">{time}</time>;
}
