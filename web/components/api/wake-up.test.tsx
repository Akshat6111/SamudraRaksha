import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { WakeUp } from "./wake-up";

const live = vi.fn(async () => Promise.reject(new Error("asleep")));
vi.mock("@/lib/api/browser", () => ({ browserApi: () => ({ live }) }));

afterEach(cleanup);

describe("WakeUp", () => {
  it("pings the server once, shows nothing and keeps a failure to itself", async () => {
    const { container, rerender } = render(<WakeUp />);
    rerender(<WakeUp />);
    await Promise.resolve();
    expect(live).toHaveBeenCalledTimes(1);
    expect(container.innerHTML).toBe("");
  });
});
