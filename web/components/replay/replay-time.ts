import { useLocale } from "next-intl";
import { useCallback } from "react";

/** When a replay began, in India's time, with the year: these are years-old tracks. */
export function useReplayTime() {
  const locale = useLocale();
  return useCallback(
    (iso: string) =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Kolkata",
      }).format(Date.parse(iso)),
    [locale],
  );
}
