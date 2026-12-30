// @vitest-environment node
import { describe, expect, it } from "vitest";

import { createApi, WAKE_BUDGET_MS } from "./client";
import { ApiError, detailOf, errorFor } from "./errors";
import { isWaking } from "./waking";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const asleep = () => new Response("<html>Bad gateway</html>", { status: 502 });
const STARTED = { job_id: "j1", status: "queued", hours: 72 };

/** An API whose server answers from a list, with a clock that moves only when it sleeps. */
function fake(answers: (Response | Error)[], { token = "t" as string | null, online = true } = {}) {
  let time = 0;
  const calls: { url: string; init: RequestInit }[] = [];
  const api = createApi({
    baseUrl: "https://api.example",
    getToken: async () => token,
    fetch: async (url, init) => {
      calls.push({ url: String(url), init: init! });
      const next = answers.length > 1 ? answers.shift()! : answers[0];
      if (next instanceof Error) throw next;
      return next.clone();
    },
    sleep: async (ms) => {
      time += ms;
    },
    now: () => time,
    online: () => online,
  });
  return { api, calls, elapsed: () => time };
}

const problem = (promise: Promise<unknown>) =>
  promise.then(
    () => "no error",
    (error: ApiError) => error.problem,
  );

describe("errors", () => {
  it("tells a sleeping host from the API's own 503", () => {
    expect(errorFor(502, "").problem).toBe("waking");
    expect(errorFor(503, "").problem).toBe("waking");
    expect(errorFor(503, "cannot reach the login service; try again").problem).toBe("failed");
  });

  it("reads both shapes of FastAPI's detail", () => {
    expect(detailOf({ detail: "no such case" })).toBe("no such case");
    expect(detailOf({ detail: [{ msg: "too big" }, { msg: "missing" }] })).toBe("too big; missing");
    expect(detailOf("<html>")).toBe("");
  });

  it.each([
    [401, "signedOut"],
    [403, "notAllowed"],
    [404, "refused"],
    [422, "refused"],
    [429, "busy"],
    [500, "failed"],
  ])("calls HTTP %i %s", (status, expected) => {
    expect(errorFor(status, "why").problem).toBe(expected);
  });
});

describe("reading", () => {
  it("keeps trying while the server wakes, then answers", async () => {
    const { api, calls } = fake([asleep(), new TypeError("no CORS"), json({ status: "ok" })]);
    await expect(api.live()).resolves.toEqual({ status: "ok" });
    expect(calls).toHaveLength(3);
    expect(isWaking()).toBe(false);
  });

  it("gives up after about 90 seconds", async () => {
    const { api, elapsed } = fake([asleep()]);
    await expect(problem(api.live())).resolves.toBe("waking");
    expect(elapsed()).toBeGreaterThanOrEqual(WAKE_BUDGET_MS);
    expect(elapsed()).toBeLessThan(WAKE_BUDGET_MS + 15_000);
    expect(isWaking()).toBe(false);
  });

  it("does not retry when this device is offline", async () => {
    const { api, calls } = fake([new TypeError("down")], { online: false });
    await expect(problem(api.health())).resolves.toBe("offline");
    expect(calls).toHaveLength(1);
  });

  it("sends the token only where it is needed", async () => {
    const { api, calls } = fake([
      json({ job_id: "j1", case_id: "c1", hours: 72, status: "queued", error: null }),
    ]);
    await api.drift("j1", 5);
    expect(calls[0].url).toBe("https://api.example/drift/j1?hour=5");
    expect(calls[0].init.headers).toEqual({ Authorization: "Bearer t" });
  });

  it("does not call the server for a signed-out person", async () => {
    const { api, calls } = fake([json({})], { token: null });
    await expect(problem(api.drift("j1"))).resolves.toBe("signedOut");
    expect(calls).toHaveLength(0);
  });

  it("rejects an answer of the wrong shape", async () => {
    const { api } = fake([json({ status: "fine" })]);
    await expect(problem(api.live())).resolves.toBe("failed");
  });
});

describe("changing", () => {
  it("shows the notice while the server wakes, then sends the change once", async () => {
    const seen: boolean[] = [];
    const answers = [asleep(), asleep(), json({ status: "ok" }), json(STARTED, 202)];
    const methods: string[] = [];
    const api = createApi({
      baseUrl: "https://api.example",
      getToken: async () => "t",
      fetch: async (_url, init) => {
        methods.push(init!.method!);
        return answers.shift()!;
      },
      sleep: async () => void seen.push(isWaking()),
    });
    await expect(api.startDrift({ case_id: "c1" })).resolves.toEqual(STARTED);
    expect(seen).toEqual([true, true]);
    expect(isWaking()).toBe(false);
    expect(methods.filter((method) => method === "POST")).toHaveLength(1);
  });

  it("wakes the server first, then sends once", async () => {
    const { api, calls } = fake([asleep(), json({ status: "ok" }), json(STARTED, 202)]);
    await expect(api.startDrift({ case_id: "c1" })).resolves.toEqual(STARTED);
    expect(calls.map((c) => c.init.method)).toEqual(["GET", "GET", "POST"]);
  });

  it("never sends a change twice", async () => {
    const { api, calls } = fake([json({ status: "ok" }), asleep()]);
    await expect(problem(api.startDrift({ case_id: "c1" }))).resolves.toBe("waking");
    expect(calls.filter((c) => c.init.method === "POST")).toHaveLength(1);
  });

  it("does not ask if it is awake straight after an answer", async () => {
    const { api, calls } = fake([json({ status: "ok" }), json(STARTED, 202)]);
    await api.startDrift({ case_id: "c1" });
    await api.startDrift({ case_id: "c1" });
    expect(calls.map((c) => c.init.method)).toEqual(["GET", "POST", "POST"]);
  });
});
