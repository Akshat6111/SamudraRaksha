"use client";

import { useEffect, useState } from "react";

/** The time, kept fresh. It starts at the server's value so both renders agree. */
export function useNow(start: number, everyMs = 15_000): number {
  const [now, setNow] = useState(start);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
