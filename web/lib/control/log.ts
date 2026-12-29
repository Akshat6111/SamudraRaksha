// The case's history, put together from the rows that already record each event.

import type { CaseDetail, Report, Vessel } from "./types";

export type LogText =
  | "logDeparted"
  | "logOpened"
  | "logFamily"
  | "logDrift"
  | "logDriftFailed"
  | "logPlan"
  | "logSearched"
  | "logSighting"
  | "logWithdrawn"
  | "logClosed"
  | "logReopened";

export type LogEntry = {
  at: string;
  /** a key of the "control" messages */
  text: LogText;
  values: Record<string, string | number>;
  /** empty for the system */
  by: string;
};

const entry = (at: string, text: LogText, by = "", values: LogEntry["values"] = {}): LogEntry => ({
  at,
  text,
  values,
  by,
});

const reportText = (report: Report): LogText =>
  report.kind === "sortie" ? "logSearched" : "logSighting";

/** Newest first. */
export function caseLog(vessel: Vessel, detail: CaseDetail): LogEntry[] {
  const search = vessel.search;
  const out: LogEntry[] = [entry(vessel.departAt, "logDeparted", vessel.owner)];
  if (search) out.push(entry(search.openedAt, "logOpened"));
  if (search?.familyReportedAt) out.push(entry(search.familyReportedAt, "logFamily"));
  for (const job of detail.jobs) {
    out.push(entry(job.createdAt, job.status === "failed" ? "logDriftFailed" : "logDrift"));
  }
  // zones sent together share their time
  const plans = new Map<string, number>();
  for (const zone of detail.zones) plans.set(zone.createdAt, (plans.get(zone.createdAt) ?? 0) + 1);
  for (const [at, count] of plans) out.push(entry(at, "logPlan", "", { count }));
  for (const report of detail.reports) {
    out.push(entry(report.createdAt, reportText(report), report.team ?? report.by));
  }
  for (const audit of detail.audit) {
    if (audit.action === "close case") {
      out.push(entry(audit.at, "logClosed", audit.by, { reason: audit.reason }));
    } else if (audit.action === "reopen case") {
      out.push(entry(audit.at, "logReopened", audit.by));
    } else if (audit.action.startsWith("withdraw ")) {
      // from the audit log, which knows who did it
      out.push(entry(audit.at, "logWithdrawn", audit.by));
    }
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
