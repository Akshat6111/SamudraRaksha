"use client";

import { useEffect, useRef } from "react";

import { browserClient } from "@/lib/supabase/client";

const TABLES = [
  "cases",
  "trips",
  "trip_fixes",
  "jobs",
  "assignments",
  "search_sorties",
  "sightings",
  "sweeps",
  "alerts",
] as const;

export type Watched = (typeof TABLES)[number];

/** Changes this close together cause one reload. */
const GATHER_MS = 120;

/**
 * Calls `onChange` with the tables that changed. Also after every (re)connection, with no table
 * named, because changes made while disconnected are not sent again.
 */
export function useRealtime(onChange: (tables: Set<Watched>) => void) {
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const client = browserClient();
    let changed = new Set<Watched>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const channel = client.channel(`control-${crypto.randomUUID()}`);
    const flush = () => {
      timer = undefined;
      const tables = changed;
      changed = new Set();
      latest.current(tables);
    };
    for (const table of TABLES) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        changed.add(table);
        timer ??= setTimeout(flush, GATHER_MS);
      });
    }
    void (async () => {
      const { data } = await client.auth.getSession();
      if (gone) return;
      await client.realtime.setAuth(data.session?.access_token);
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") timer ??= setTimeout(flush, GATHER_MS);
      });
    })();
    return () => {
      gone = true;
      clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, []);
}
