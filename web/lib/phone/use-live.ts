"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Live } from "@/lib/trips/rows";

/**
 * Server data, loaded at once, every 30 s and when the page comes back into view. When a refresh
 * fails the last data stays, and `failed` says it may be old.
 */
export function useLive(load: () => Promise<Live>, everyMs = 30_000) {
  const [data, setData] = useState<Live | null>(null);
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  // a load that started before a newer one, or before a saved change, must not undo it
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const fresh = await load();
      if (mine !== latest.current) return;
      setData(fresh);
      setUpdatedAt(Date.now());
      setFailed(false);
    } catch {
      if (mine === latest.current) setFailed(true);
    }
  }, [load]);

  /** Shows a change the server has already confirmed, without waiting for the next load. */
  const change = useCallback((edit: (live: Live) => Live) => {
    latest.current++;
    setData((live) => live && edit(live));
  }, []);

  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === "visible") void reload();
    };
    const first = setTimeout(reload, 0);
    const timer = setInterval(seen, everyMs);
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("online", seen);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("online", seen);
    };
  }, [reload, everyMs]);

  return { data, failed, updatedAt, reload, change };
}
