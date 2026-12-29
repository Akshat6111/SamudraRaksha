import { z } from "zod";

import { ApiError, detailOf, errorFor } from "./errors";
import {
  driftSchema,
  driftStartedSchema,
  framesSchema,
  healthSchema,
  liveSchema,
  planSchema,
  type SightingIn,
  type SortieIn,
  type TeamIn,
  updateSchema,
  withdrawSchema,
} from "./schemas";
import { setWaiting } from "./waking";

/** How long to keep trying while the server starts; it usually needs about 30 s. */
export const WAKE_BUDGET_MS = 90_000;
const RETRY_WAITS_MS = [2_000, 4_000, 8_000, 10_000];
const SLOW_MS = 4_000; // a call this slow is probably a cold start, so say so
const READ_TIMEOUT_MS = 30_000;
const WRITE_TIMEOUT_MS = 60_000;
const AWAKE_FOR_MS = 60_000; // no need to ask again this soon after an answer

export type ApiOptions = {
  baseUrl: string;
  /** The signed-in person's access token, or null. */
  getToken: () => Promise<string | null>;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  online?: () => boolean;
};

type Call = { signal?: AbortSignal };

export function createApi({
  baseUrl,
  getToken,
  fetch: send = (...args) => fetch(...args),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  now = Date.now,
  online = () => typeof navigator === "undefined" || navigator.onLine,
}: ApiOptions) {
  let answeredAt = -Infinity;

  async function once<T extends z.ZodType>(
    path: string,
    schema: T,
    init: { body?: unknown; signal?: AbortSignal; auth: boolean },
  ): Promise<z.infer<T>> {
    const headers: Record<string, string> = {};
    if (init.auth) {
      const token = await getToken();
      if (!token) throw new ApiError("signedOut");
      headers.Authorization = `Bearer ${token}`;
    }
    const write = init.body !== undefined;
    if (write) headers["Content-Type"] = "application/json";
    const timeout = AbortSignal.timeout(write ? WRITE_TIMEOUT_MS : READ_TIMEOUT_MS);
    let response: Response;
    let body: unknown = null;
    try {
      response = await send(baseUrl + path, {
        method: write ? "POST" : "GET",
        headers,
        body: write ? JSON.stringify(init.body) : undefined,
        signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
      });
      const text = await response.text();
      try {
        body = JSON.parse(text);
      } catch {
        // the host's own error pages are not JSON
      }
    } catch (error) {
      if (init.signal?.aborted) throw error;
      // the host's "starting up" answer has no CORS headers, so it arrives here too
      throw new ApiError(online() ? "waking" : "offline");
    }
    if (!response.ok) throw errorFor(response.status, detailOf(body));
    answeredAt = now();
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiError("failed", `unexpected answer from ${path}`);
    return parsed.data;
  }

  /** Run a safe-to-repeat call until the server has woken, telling the notice while it waits. */
  async function patiently<T>(attempt: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    const started = now();
    let shown = false;
    const show = () => {
      if (!shown) setWaiting(1);
      shown = true;
    };
    const slow = setTimeout(show, SLOW_MS);
    try {
      for (let tries = 0; ; tries++) {
        try {
          return await attempt();
        } catch (error) {
          if (!(error instanceof ApiError) || error.problem !== "waking") throw error;
          if (now() - started >= WAKE_BUDGET_MS) throw error;
          show();
          await sleep(RETRY_WAITS_MS[Math.min(tries, RETRY_WAITS_MS.length - 1)]);
          signal?.throwIfAborted();
        }
      }
    } finally {
      clearTimeout(slow);
      if (shown) setWaiting(-1);
    }
  }

  const live = ({ signal }: Call = {}) =>
    patiently(() => once("/live", liveSchema, { auth: false, signal }), signal);

  function read<T extends z.ZodType>(path: string, schema: T, auth: boolean, { signal }: Call) {
    return patiently(() => once(path, schema, { auth, signal }), signal);
  }

  /** Changes are sent once: wake the server first, and never resend after a doubtful answer. */
  async function write<T extends z.ZodType>(
    path: string,
    schema: T,
    body: unknown,
    { signal }: Call,
  ) {
    if (now() - answeredAt > AWAKE_FOR_MS) await live({ signal });
    return once(path, schema, { auth: true, body, signal });
  }

  return {
    live,
    health: (call: Call = {}) => read("/health", healthSchema, false, call),
    startDrift: (body: { case_id: string; hours?: number }, call: Call = {}) =>
      write("/drift", driftStartedSchema, body, call),
    drift: (jobId: string, hour?: number, call: Call = {}) => {
      const query = hour === undefined ? "" : `?hour=${hour}`;
      return read(`/drift/${encodeURIComponent(jobId)}${query}`, driftSchema, true, call);
    },
    frames: (jobId: string, hour?: number, call: Call = {}) => {
      const query = hour === undefined ? "" : `?hour=${hour}`;
      return read(`/drift/${encodeURIComponent(jobId)}/frames${query}`, framesSchema, true, call);
    },
    planSearch: (body: { case_id: string; at: string; teams: TeamIn[] }, call: Call = {}) =>
      write("/search/plan", planSchema, body, call),
    updateSearch: (
      body: { case_id: string; sorties?: SortieIn[]; sightings?: SightingIn[] },
      call: Call = {},
    ) => write("/search/update", updateSchema, { ...body, map: false }, call),
    withdrawReport: (
      body: {
        case_id: string;
        kind: "sortie" | "sighting";
        id: string;
        reason: string;
        hour?: number;
      },
      call: Call = {},
    ) => write("/search/withdraw", withdrawSchema, body, call),
  };
}

export type Api = ReturnType<typeof createApi>;
