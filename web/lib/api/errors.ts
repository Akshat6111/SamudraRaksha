/**
 * Why a call failed, in the terms a screen needs:
 * waking = the free server has not started yet; offline = this device has no network;
 * refused = the server understood and said no (see detail); busy = asked too often.
 */
export type ApiProblem =
  "waking" | "offline" | "signedOut" | "notAllowed" | "busy" | "refused" | "failed";

export class ApiError extends Error {
  constructor(
    readonly problem: ApiProblem,
    readonly detail = "",
    readonly status?: number,
  ) {
    super(detail ? `${problem}: ${detail}` : problem);
    this.name = "ApiError";
  }
}

/** The API's own explanation: a sentence, or FastAPI's list of what was wrong with the input. */
export function detailOf(body: unknown): string {
  if (typeof body !== "object" || body === null || !("detail" in body)) return "";
  const { detail } = body;
  if (typeof detail === "string") return detail;
  if (!Array.isArray(detail)) return "";
  return detail
    .map((item: unknown) =>
      typeof item === "object" && item !== null && "msg" in item ? String(item.msg) : "",
    )
    .filter(Boolean)
    .join("; ");
}

export function errorFor(status: number, detail: string): ApiError {
  // the host answers for a sleeping server with a bare 502, 503 or 504; the API's own 503
  // always says why, and means it is awake
  if (status === 502 || status === 504 || (status === 503 && !detail)) {
    return new ApiError("waking", detail, status);
  }
  if (status === 401) return new ApiError("signedOut", detail, status);
  if (status === 403) return new ApiError("notAllowed", detail, status);
  if (status === 429) return new ApiError("busy", detail, status);
  if ([404, 409, 410, 422].includes(status)) return new ApiError("refused", detail, status);
  return new ApiError("failed", detail, status);
}
