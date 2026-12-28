"use client";

import { useState } from "react";

import { WakingNotice } from "@/components/api/waking-notice";
import { Button } from "@/components/ui/button";
import { browserApi } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";

export function ApiCheck() {
  const [result, setResult] = useState("");

  async function show(call: () => Promise<unknown>) {
    setResult("…");
    const started = performance.now();
    let text: string;
    try {
      text = JSON.stringify(await call());
    } catch (error) {
      text =
        error instanceof ApiError
          ? `${error.problem} ${error.status ?? ""} ${error.detail}`
          : String(error);
    }
    setResult(`${text} (${Math.round((performance.now() - started) / 100) / 10} s)`);
  }

  return (
    <main className="mx-auto grid max-w-xl justify-items-start gap-4 p-6">
      <Button onClick={() => show(() => browserApi().health())}>Health</Button>
      {/* reads nothing and changes nothing: it shows whether the login token is accepted */}
      <Button onClick={() => show(() => browserApi().drift("no-such-job"))}>Signed-in read</Button>
      <WakingNotice />
      <output data-result className="break-all">
        {result}
      </output>
    </main>
  );
}
