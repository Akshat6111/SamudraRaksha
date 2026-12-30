import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/errors";

import { useRun } from "./use-run";

const frames = vi.fn();
vi.mock("@/lib/api/browser", () => ({ browserApi: () => ({ frames }) }));

afterEach(cleanup);

describe("useRun", () => {
  it("says so when a refresh fails, and keeps the map already shown", async () => {
    const run = { job_id: "j1", frames: [], warnings: [] };
    frames.mockResolvedValueOnce(run).mockRejectedValueOnce(new ApiError("offline"));
    const { result } = renderHook(() => useRun("j1", null));
    await waitFor(() => expect(result.current.run).toEqual(run));

    await act(() => result.current.load());
    expect(result.current.problem?.problem).toBe("offline");
    expect(result.current.run).toEqual(run);

    frames.mockResolvedValueOnce(run);
    await act(() => result.current.load());
    expect(result.current.problem).toBeNull();
  });
});
