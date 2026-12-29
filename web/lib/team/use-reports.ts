"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Report, ReportBody } from "./outbox";
import { sendReport } from "./send";
import { outbox } from "./store";

export type NewReport = { id: string; body: ReportBody };

export type Reports = {
  reports: Report[];
  sendingId: string | null;
  /** throws if the phone could not save them */
  add: (items: NewReport[]) => Promise<void>;
  retry: (id: string) => void;
  toldByRadio: (id: string) => void;
};

const RETRY_MS = 30_000;

/** This person's reports on this phone, sent whenever there is a chance. */
export function useReports(userId: string, onSent: () => void): Reports {
  const [reports, setReports] = useState<Report[]>([]);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const sent = useRef(onSent);
  useEffect(() => {
    sent.current = onSent;
  }, [onSent]);

  const refresh = useCallback(async () => setReports(await outbox.list(userId)), [userId]);

  const flush = useCallback(async () => {
    let any = false;
    await outbox.flush(userId, async (report) => {
      setSendingId(report.id);
      try {
        const outcome = await sendReport(report);
        any ||= "sent" in outcome;
        return outcome;
      } finally {
        setSendingId(null);
      }
    });
    await refresh();
    if (any) sent.current();
  }, [userId, refresh]);

  const soon = useCallback(() => void flush().catch(() => {}), [flush]);

  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === "visible") soon();
    };
    void outbox
      .list(userId)
      .then(setReports)
      .catch(() => {});
    const first = setTimeout(soon, 0);
    const timer = setInterval(seen, RETRY_MS);
    window.addEventListener("online", seen);
    document.addEventListener("visibilitychange", seen);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("online", seen);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [userId, soon]);

  return {
    reports,
    sendingId,
    add: useCallback(
      async (items: NewReport[]) => {
        for (const item of items) await outbox.add({ ...item, userId });
        await refresh();
        // a run already on its way may have looked before these were added
        void flush()
          .then(flush)
          .catch(() => {});
      },
      [userId, refresh, flush],
    ),
    retry: useCallback(
      (id: string) => void outbox.retry(id).then(refresh).then(soon),
      [refresh, soon],
    ),
    toldByRadio: useCallback((id: string) => void outbox.toldByRadio(id).then(refresh), [refresh]),
  };
}
