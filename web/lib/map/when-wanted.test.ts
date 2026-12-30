import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PHONE_WAIT_MS, whenMapWanted } from "./when-wanted";

const screen = (phone: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: phone }) as MediaQueryList);

describe("whenMapWanted", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("starts at once on a laptop", () => {
    screen(false);
    const go = vi.fn();
    whenMapWanted(go);
    expect(go).toHaveBeenCalledOnce();
  });

  it("waits on a phone for the first touch, and starts only once", () => {
    screen(true);
    const go = vi.fn();
    whenMapWanted(go);
    expect(go).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("touchstart"));
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(PHONE_WAIT_MS);
    expect(go).toHaveBeenCalledOnce();
  });

  it("starts on a phone that is never touched", () => {
    screen(true);
    const go = vi.fn();
    whenMapWanted(go);
    vi.advanceTimersByTime(PHONE_WAIT_MS);
    expect(go).toHaveBeenCalledOnce();
  });

  it("does nothing after it is stopped", () => {
    screen(true);
    const go = vi.fn();
    whenMapWanted(go)();
    window.dispatchEvent(new Event("touchstart"));
    vi.advanceTimersByTime(PHONE_WAIT_MS);
    expect(go).not.toHaveBeenCalled();
  });
});
