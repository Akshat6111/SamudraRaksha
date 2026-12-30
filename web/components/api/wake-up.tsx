"use client";

import { useEffect } from "react";

import { browserApi } from "@/lib/api/browser";

/** Starts the sleeping free server as soon as a screen that will need it opens. Shows nothing. */
export function WakeUp() {
  useEffect(() => {
    // the call that needs the server will report its own failure
    browserApi()
      .live()
      .catch(() => {});
  }, []);
  return null;
}
