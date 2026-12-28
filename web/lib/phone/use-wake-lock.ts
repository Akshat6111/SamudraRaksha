"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * Keep the screen on while asked to (Screen Wake Lock API). The browser drops the lock when the
 * page is hidden, so it is taken again on return.
 */
export function useWakeLock() {
  const supported = useSyncExternalStore(
    never,
    () => "wakeLock" in navigator,
    () => true,
  );
  const [on, setOn] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!on || !supported) return;
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    async function take() {
      if (document.visibilityState !== "visible") return;
      try {
        const taken = await navigator.wakeLock.request("screen");
        if (gone) await taken.release();
        else lock = taken;
      } catch {
        // refused, often by battery saver: say so and show the switch as off
        setFailed(true);
        setOn(false);
      }
    }
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", take);
      lock?.release().catch(() => {});
    };
  }, [on, supported]);

  return {
    supported,
    on,
    failed,
    toggle: () => {
      setFailed(false);
      setOn((was) => !was);
    },
  };
}
