"use client";

import { useCallback, useEffect, useState } from "react";

import { sendFixes } from "@/lib/trips/data";
import { enqueue, type Fix, flush } from "@/lib/trips/queue";

/** What the phone knows about its own position. */
export type Gps = "finding" | "sent" | "offline" | "denied";

const TAKE_MS = 3 * 60_000;
const RETRY_MS = 30_000;

/**
 * While the page is open: takes this phone's position every few minutes for one trip, and keeps
 * it on the phone until the server has it. A web page cannot do this in the background.
 */
export function useGps(tripId: string | null) {
  // kept with its trip: what was true of the last trip says nothing about this one
  const [state, setState] = useState<{ trip: string | null; gps: Gps }>({
    trip: null,
    gps: "finding",
  });
  const [last, setLast] = useState<Fix | null>(null);

  /** Sends what is waiting; also called before a trip is ended, while fixes are still taken. */
  const send = useCallback(async () => {
    const { sent, waiting } = await flush(localStorage, sendFixes);
    const mine = sent && sent.tripId === tripId ? sent : null;
    if (mine) setLast(mine);
    setState((was) => {
      const before = was.trip === tripId ? was.gps : "finding";
      const gps = before === "denied" ? before : waiting ? "offline" : mine ? "sent" : before;
      return { trip: tripId, gps };
    });
  }, [tripId]);

  useEffect(() => {
    if (!tripId) return;
    let takenAt = 0;
    let live = true;
    const take = () => {
      takenAt = Date.now();
      if (!("geolocation" in navigator)) return setState({ trip: tripId, gps: "denied" });
      navigator.geolocation.getCurrentPosition(
        ({ coords, timestamp }) => {
          if (!live) return;
          enqueue(localStorage, {
            tripId,
            at: new Date(timestamp).toISOString(),
            position: [coords.longitude, coords.latitude],
          });
          setState((was) => (was.gps === "denied" ? { trip: tripId, gps: "finding" } : was));
          void send();
        },
        (error) => {
          // no fix yet is not a refusal: the next try may work
          if (live && error.code === error.PERMISSION_DENIED) {
            setState({ trip: tripId, gps: "denied" });
          }
        },
        { enableHighAccuracy: true, timeout: 30_000, maximumAge: 0 },
      );
    };
    const back = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - takenAt > 60_000) take();
      void send();
    };
    take();
    const taking = setInterval(take, TAKE_MS);
    const sending = setInterval(send, RETRY_MS);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      live = false;
      clearInterval(taking);
      clearInterval(sending);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [tripId, send]);

  const gps: Gps = state.trip === tripId ? state.gps : "finding";
  return { gps, last: last?.tripId === tripId ? last : null, send };
}
