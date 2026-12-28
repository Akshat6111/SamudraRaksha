import type { Metadata } from "next";

import { ControlRoom } from "@/components/demo/control-room";

export const metadata: Metadata = { title: "Live demo · SamudraRaksha" };

/** The control room on made-up data: no login, nothing to change, no database or API calls. */
export default function DemoPage() {
  return <ControlRoom />;
}
