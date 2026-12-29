/**
 * Passes the drift API's known calls from our own address to its fixed host, so the site works
 * at any address without a CORS entry. It is not an open proxy: everything else is refused.
 */

// ids are limited to these characters, so a path cannot climb out with dots or slashes
const ALLOWED: Record<string, RegExp> = {
  GET: /^(live|health|drift\/[A-Za-z0-9_-]{1,64}(\/frames)?)$/,
  POST: /^(drift|search\/(plan|update|withdraw))$/,
};
const MAX_BODY_BYTES = 256 * 1024;
const TIMEOUT_MS = 60_000;
// nothing else from the browser goes on: above all, not our site's cookies
const PASSED_ON = ["authorization", "content-type"];

const refuse = (status: number, detail: string) => Response.json({ detail }, { status });

export async function forward(
  request: Request,
  path: string[],
  base: string,
  send: typeof fetch = fetch,
): Promise<Response> {
  const joined = path.join("/");
  if (!ALLOWED[request.method]?.test(joined)) return refuse(404, "no such API path");

  const headers = new Headers();
  for (const name of PASSED_ON) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const body = request.method === "POST" ? await request.arrayBuffer() : undefined;
  if (body && body.byteLength > MAX_BODY_BYTES) return refuse(413, "too large");

  const url = new URL(`${base}/${joined}`);
  const hour = new URL(request.url).searchParams.get("hour");
  if (hour && /^\d{1,4}$/.test(hour)) url.searchParams.set("hour", hour);

  try {
    const answer = await send(url, {
      method: request.method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // the API never redirects, and following one could take the token somewhere else
    if (answer.status >= 300 && answer.status < 400) return new Response(null, { status: 502 });
    const type = answer.headers.get("content-type");
    return new Response(answer.body, {
      status: answer.status,
      headers: { "Cache-Control": "no-store", ...(type ? { "Content-Type": type } : {}) },
    });
  } catch {
    // a bare 502 is what the app already reads as "the server is still starting"
    return new Response(null, { status: 502 });
  }
}
