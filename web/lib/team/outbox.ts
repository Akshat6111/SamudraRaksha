// Reports wait here, on the phone, until the server says it has them. None is ever removed by
// failing: a refused one stays, with the reason, until the searcher deals with it.

import type { LngLat } from "@/lib/map/geometry";

export type SightingKind = "boat" | "debris" | "other";

/** One point of a sweep: longitude, latitude, unix seconds. */
export type TrackPoint = [number, number, number];

export type ReportBody =
  | {
      kind: "nothing";
      caseId: string;
      letter: string;
      /** [lat, lon] corners, as the API takes them */
      area: [number, number][];
      pod: number;
      at: string;
    }
  | { kind: "sighting"; caseId: string; at: string; seen: SightingKind; position: LngLat }
  | { kind: "photo"; caseId: string; at: string; after: string; jpeg: ArrayBuffer }
  | {
      kind: "sweep";
      caseId: string;
      at: string;
      startedAt: string;
      letter: string;
      assignmentId: string;
      teamId: string;
      track: TrackPoint[][];
    };

/** "radio" is a refused report the searcher says they passed on by voice. */
export type ReportState = "waiting" | "sent" | "refused" | "radio";

export type Report = {
  /** made on the phone, so a report sent twice is counted once */
  id: string;
  userId: string;
  createdAt: number;
  state: ReportState;
  /** why it was refused, or why it is still waiting */
  reason?: string;
  body: ReportBody;
};

export type Outcome = { sent: true } | { refused: string } | { retry: string };

export type ReportStore = {
  all: () => Promise<Report[]>;
  get: (id: string) => Promise<Report | undefined>;
  put: (report: Report) => Promise<void>;
};

export function createOutbox(store: ReportStore) {
  let running: Promise<void> | null = null;

  const list = async (userId: string) =>
    (await store.all())
      .filter((report) => report.userId === userId)
      .sort((a, b) => a.createdAt - b.createdAt);

  async function set(id: string, state: ReportState, reason?: string) {
    const report = await store.get(id);
    if (report) await store.put({ ...report, state, reason });
  }

  /** May it be sent now? A photo goes only after its sighting. */
  async function ready(report: Report): Promise<boolean> {
    if (report.state !== "waiting") return false;
    if (report.body.kind !== "photo") return true;
    return (await store.get(report.body.after))?.state === "sent";
  }

  async function run(userId: string, send: (report: Report) => Promise<Outcome>) {
    const tried = new Set<string>();
    // read again each time: a report may be added while another is on its way
    for (;;) {
      let next: Report | undefined;
      for (const report of await list(userId)) {
        if (!tried.has(report.id) && (await ready(report))) {
          next = report;
          break;
        }
      }
      if (!next) return;
      tried.add(next.id);
      const outcome = await send(next).catch((): Outcome => ({ retry: "failed" }));
      if ("sent" in outcome) await set(next.id, "sent");
      else if ("refused" in outcome) await set(next.id, "refused", outcome.refused);
      else await set(next.id, "waiting", outcome.retry);
    }
  }

  return {
    list,
    add: (report: Omit<Report, "state" | "createdAt">, now = Date.now()) =>
      store.put({ ...report, createdAt: now, state: "waiting" }),
    /** One at a time, oldest first. A second call while this runs waits for the same run. */
    flush(userId: string, send: (report: Report) => Promise<Outcome>): Promise<void> {
      running ??= run(userId, send).finally(() => {
        running = null;
      });
      return running;
    },
    retry: (id: string) => set(id, "waiting"),
    toldByRadio: (id: string) => set(id, "radio"),
  };
}

/** Reports not yet with the control room. A photo of a report told by radio is not counted. */
export const unsent = (reports: Report[]) =>
  reports.filter((report) => {
    if (report.state === "waiting" && report.body.kind === "photo") {
      const after = report.body.after;
      return reports.find((r) => r.id === after)?.state !== "radio";
    }
    return report.state === "waiting" || report.state === "refused";
  });
