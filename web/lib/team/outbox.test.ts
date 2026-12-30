// @vitest-environment node
import "fake-indexeddb/auto";

import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/errors";

import { createOutbox, type Outcome, type Report, type ReportBody, unsent } from "./outbox";
import { apiOutcome, dbOutcome } from "./send";
import { reportStore } from "./store";

const nothing: ReportBody = {
  kind: "nothing",
  caseId: "case",
  letter: "A",
  area: [[15, 85]],
  pod: 0.6,
  at: "2026-12-29T10:00:00Z",
};
const sent = async (): Promise<Outcome> => ({ sent: true });
const offline = async (): Promise<Outcome> => ({ retry: "offline" });

let n = 0;
/** A fresh user for each test, on the one phone database. */
function setup() {
  const user = `user-${++n}`;
  const outbox = createOutbox(reportStore);
  const add = (id: string, body: ReportBody = nothing) =>
    outbox.add({ id: `${user}-${id}`, userId: user, body }, ++n);
  const states = async () => (await outbox.list(user)).map((r) => r.state);
  return { user, outbox, add, states };
}

describe("the report queue", () => {
  it("keeps a report until the server has it, and sends it once", async () => {
    const { user, outbox, add, states } = setup();
    await add("a");
    await outbox.flush(user, offline);
    expect(await states()).toEqual(["waiting"]);
    // a new queue is what a reload of the page sees
    const reloaded = createOutbox(reportStore);
    const send = vi.fn(sent);
    await reloaded.flush(user, send);
    await reloaded.flush(user, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await states()).toEqual(["sent"]);
  });

  it("does not let a refused report block the others, and never drops it", async () => {
    const { user, outbox, add, states } = setup();
    await add("bad");
    await add("good");
    await outbox.flush(user, async (r: Report) =>
      r.id.endsWith("bad") ? { refused: "too late" } : { sent: true },
    );
    expect(await states()).toEqual(["refused", "sent"]);
    expect(unsent(await outbox.list(user))).toHaveLength(1);
    await outbox.retry(`${user}-bad`);
    expect(await states()).toEqual(["waiting", "sent"]);
    await outbox.toldByRadio(`${user}-bad`);
    expect(await states()).toEqual(["radio", "sent"]);
    expect(unsent(await outbox.list(user))).toHaveLength(0);
  });

  it("treats a send that throws as one to try again", async () => {
    const { user, outbox, add, states } = setup();
    await add("a");
    await outbox.flush(user, async () => {
      throw new Error("boom");
    });
    expect(await states()).toEqual(["waiting"]);
  });

  it("sends a photo only after its sighting is in", async () => {
    const { user, outbox, add, states } = setup();
    const photo: ReportBody = {
      kind: "photo",
      caseId: "case",
      at: nothing.at,
      after: `${user}-seen`,
      jpeg: new ArrayBuffer(4),
    };
    await add("seen", {
      kind: "sighting",
      caseId: "case",
      at: nothing.at,
      seen: "boat",
      position: [85, 15],
    });
    await add("photo", photo);
    const send = vi.fn(offline);
    await outbox.flush(user, send);
    expect(send).toHaveBeenCalledTimes(1);
    await outbox.flush(user, sent);
    expect(await states()).toEqual(["sent", "sent"]);
  });

  it("sends each person only their own reports", async () => {
    const first = setup();
    const second = setup();
    await first.add("a");
    const send = vi.fn(sent);
    await second.outbox.flush(second.user, send);
    expect(send).not.toHaveBeenCalled();
    expect(await first.states()).toEqual(["waiting"]);
  });

  it("runs once when asked twice at the same time", async () => {
    const { user, outbox, add } = setup();
    await add("a");
    const send = vi.fn(sent);
    await Promise.all([outbox.flush(user, send), outbox.flush(user, send)]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("what an answer means", () => {
  const api = (problem: ApiError["problem"], detail = "") =>
    apiOutcome(new ApiError(problem, detail));

  it("tries again unless the server clearly said no", () => {
    for (const problem of ["waking", "offline", "signedOut", "failed"] as const) {
      expect(api(problem)).toHaveProperty("retry");
    }
    expect(api("refused", "this case has no finished drift run yet")).toEqual({
      retry: "notReady",
    });
    expect(api("refused", "nothing was saved: outside")).toHaveProperty("refused");
    expect(api("notAllowed", "not assigned")).toEqual({ refused: "not assigned" });
  });

  it("counts a repeat as sent", () => {
    expect(dbOutcome({ code: "23505", message: "duplicate" })).toEqual({ sent: true });
    expect(dbOutcome({ statusCode: "409", message: "exists" })).toEqual({ sent: true });
    expect(dbOutcome({ code: "42501", message: "no" })).toEqual({ refused: "notAllowed" });
    expect(dbOutcome({ code: "23514", message: "raw text" })).toEqual({ refused: "badData" });
    expect(dbOutcome({ message: "Failed to fetch" })).toEqual({ retry: "failed" });
  });
});
