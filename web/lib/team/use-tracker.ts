"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { LngLat } from "@/lib/map/geometry";

import { kv } from "./db";
import type { TrackPoint } from "./outbox";
import { addPoint } from "./track";

export type Position = { at: LngLat; time: number };

/** The zone a sweep was started for: a new plan may arrive before it ends. */
export type SweptZone = { assignmentId: string; caseId: string; teamId: string; letter: string };

export type Sweep = SweptZone & { startedAt: string; track: TrackPoint[][] };

export type Tracker = {
  position: Position | null;
  /** location is switched off for this site */
  denied: boolean;
  sweep: Sweep | null;
  start: (zone: SweptZone) => void;
  /** ends the sweep and hands over what was recorded */
  finish: () => Sweep | null;
};

/**
 * This phone's position while the page is open, and the path of a sweep. The path is saved point
 * by point, so closing the page leaves a gap rather than losing it.
 */
export function useTracker(userId: string): Tracker {
  const key = `sweep:${userId}`;
  const [position, setPosition] = useState<Position | null>(null);
  const [denied, setDenied] = useState(false);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const current = useRef<Sweep | null>(null);

  const keep = useCallback(
    (next: Sweep | null) => {
      current.current = next;
      setSweep(next);
      // still recorded in the page if the phone's storage fails
      void (next ? kv.put(key, next) : kv.delete(key)).catch(() => {});
    },
    [key],
  );

  useEffect(() => {
    void kv
      .get<Sweep>(key)
      .then((saved) => {
        if (saved && !current.current) keep(saved);
      })
      .catch(() => {});
  }, [key, keep]);

  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        setDenied(false);
        setPosition({ at: [coords.longitude, coords.latitude], time: timestamp });
        const active = current.current;
        if (!active) return;
        const point: TrackPoint = [
          Number(coords.longitude.toFixed(5)),
          Number(coords.latitude.toFixed(5)),
          Math.round(timestamp / 1000),
        ];
        const track = addPoint(active.track, point);
        if (track !== active.track) keep({ ...active, track });
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) setDenied(true);
      },
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [keep]);

  return {
    position,
    denied,
    sweep,
    start: useCallback(
      (zone: SweptZone) => keep({ ...zone, startedAt: new Date().toISOString(), track: [] }),
      [keep],
    ),
    finish: useCallback(() => {
      const done = current.current;
      keep(null);
      return done;
    }, [keep]),
  };
}
