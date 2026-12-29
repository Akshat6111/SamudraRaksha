"use client";

import { useCallback, useEffect, useState } from "react";

import { vapidPublicKey } from "@/lib/env";
import { registerWorker } from "@/lib/offline/register";

import { isOn, turnOff, turnOn } from "./push";
import { pushStore } from "./push-store";

export type PushState = "checking" | "unsupported" | "needsInstall" | "blocked" | "off" | "on";

/** An iPhone offers push only to a site opened from its Home Screen icon. */
function missing(): PushState {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const installed = window.matchMedia("(display-mode: standalone)").matches;
  return apple && !installed ? "needsInstall" : "unsupported";
}

export function usePush() {
  const [state, setState] = useState<PushState>("checking");
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let gone = false;
    async function check() {
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
        return { found: null, state: missing() };
      }
      // registered now, so that the tap can ask for permission without waiting
      await registerWorker();
      const found = await navigator.serviceWorker.ready;
      if (Notification.permission === "denied") return { found, state: "blocked" as const };
      // with no signal this cannot be checked: show it as off, so that a tap tries again
      const on = await isOn(found.pushManager, pushStore).catch(() => false);
      return { found, state: on ? ("on" as const) : ("off" as const) };
    }
    check().then(
      (result) => {
        if (gone) return;
        setRegistration(result.found);
        setState(result.state);
      },
      () => {
        if (!gone) setState("off");
      },
    );
    return () => {
      gone = true;
    };
  }, []);

  const toggle = useCallback(async () => {
    if (!registration) return;
    setBusy(true);
    setFailed(false);
    try {
      if (state === "on") {
        if (await turnOff(registration.pushManager, pushStore)) setState("off");
        else setFailed(true);
      } else {
        // must be the first thing the tap does, or an iPhone will not ask
        const answer = await Notification.requestPermission();
        if (answer !== "granted") setState(answer === "denied" ? "blocked" : "off");
        else if (await turnOn(registration.pushManager, pushStore, vapidPublicKey())) {
          setState("on");
        } else setFailed(true);
      }
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }, [registration, state]);

  return { state, busy, failed, ready: registration !== null, toggle };
}
