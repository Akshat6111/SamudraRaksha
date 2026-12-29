// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { forward } from "./proxy";

const BASE = "https://api.example.test";

const call = (path: string, init?: RequestInit, answer = Response.json({ status: "ok" })) => {
  const send = vi.fn<typeof fetch>(async () => answer);
  const request = new Request(`https://site.test/drift-api/${path}`, init);
  const segments = new URL(request.url).pathname.replace("/drift-api/", "").split("/");
  return { send, result: forward(request, segments, BASE, send) };
};

describe("the drift API proxy", () => {
  it.each([
    ["GET", "live"],
    ["GET", "health"],
    ["GET", "drift/0f8c-12"],
    ["GET", "drift/0f8c-12/frames"],
    ["POST", "drift"],
    ["POST", "search/plan"],
    ["POST", "search/update"],
    ["POST", "search/withdraw"],
  ])("passes %s %s to the API host", async (method, path) => {
    const { send, result } = call(path, { method });
    expect((await result).status).toBe(200);
    expect(String(send.mock.calls[0][0])).toBe(`${BASE}/${path}`);
  });

  it.each([
    ["GET", "drift"],
    ["POST", "health"],
    ["GET", "docs"],
    ["GET", "drift/a/b"],
    ["GET", "drift/abc/cells"],
    ["GET", "drift/a.b"],
    ["DELETE", "drift/abc"],
    ["POST", "search/delete"],
  ])("refuses %s %s", async (method, path) => {
    const { send, result } = call(path, { method });
    expect((await result).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });

  it("passes on the token and body, but no cookie, and only the hour from the query", async () => {
    const { send, result } = call("drift", {
      method: "POST",
      headers: { authorization: "Bearer t", cookie: "a=1", "content-type": "application/json" },
      body: '{"case_id":"c"}',
    });
    await result;
    const init = send.mock.calls[0][1]!;
    expect([...new Headers(init.headers).keys()]).toEqual(["authorization", "content-type"]);
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"case_id":"c"}');

    const read = call("drift/abc?hour=24&url=https://evil.test");
    await read.result;
    expect(String(read.send.mock.calls[0][0])).toBe(`${BASE}/drift/abc?hour=24`);
  });

  it("refuses a body that is too large", async () => {
    const { send, result } = call("drift", { method: "POST", body: "x".repeat(300_000) });
    expect((await result).status).toBe(413);
    expect(send).not.toHaveBeenCalled();
  });

  it("keeps the API's own status, and does not follow a redirect", async () => {
    const refused = Response.json({ detail: "no such job" }, { status: 404 });
    const answer = await call("drift/abc", undefined, refused).result;
    expect([answer.status, await answer.json()]).toEqual([404, { detail: "no such job" }]);
    const moved = new Response(null, { status: 307, headers: { location: "https://evil.test" } });
    expect((await call("live", undefined, moved).result).status).toBe(502);
  });

  it("answers a bare 502 when the host cannot be reached", async () => {
    const request = new Request("https://site.test/drift-api/live");
    const down = () => Promise.reject(new TypeError("unreachable"));
    expect((await forward(request, ["live"], BASE, down)).status).toBe(502);
  });
});
