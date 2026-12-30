"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { browserApi } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import type { Frames } from "@/lib/api/schemas";

import { withFrame } from "./view";

/** A report seen this soon after a refresh is already in it. */
const SETTLED_MS = 5_000;

/**
 * The areas of a finished drift run. `reports` names the reports in force (null until known), so a
 * change that the live channel missed still refreshes the map at the next reload.
 */
export function useRun(jobId: string | null, reports: string | null) {
  const [run, setRun] = useState<Frames | null>(null);
  const [problem, setProblem] = useState<{ jobId: string; error: ApiError } | null>(null);
  const newest = useRef(0);
  const started = useRef(0);

  /** With `onScreen`, that hour is fetched first, as one quick call, then the whole run. */
  const load = useCallback(
    async (onScreen?: number) => {
      if (!jobId) return;
      const mine = ++newest.current;
      started.current = Date.now();
      try {
        const api = browserApi();
        if (onScreen !== undefined) {
          const one = await api.frames(jobId, onScreen);
          if (mine !== newest.current) return;
          setRun((old) => (old?.job_id === jobId ? withFrame(old, one) : old));
        }
        const all = await api.frames(jobId);
        if (mine !== newest.current) return;
        setRun(all);
        setProblem(null);
      } catch (error) {
        if (mine !== newest.current) return;
        setProblem({ jobId, error: error instanceof ApiError ? error : new ApiError("failed") });
      }
    },
    [jobId],
  );

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  const current = run?.job_id === jobId ? run : null;
  const known = useRef<{ jobId: string | null; reports: string | null }>({
    jobId: null,
    reports: null,
  });
  useEffect(() => {
    const before = known.current;
    if (reports === null) return;
    known.current = { jobId, reports };
    const changed = before.jobId === jobId && before.reports !== reports;
    if (changed && Date.now() - started.current > SETTLED_MS) void load();
  }, [jobId, reports, load]);

  // also with a map on screen: that map may now be old
  return { run: current, problem: problem?.jobId === jobId ? problem.error : null, load };
}
