import type { Metadata } from "next";

import { ReplayRoom } from "@/components/replay/replay-room";

export const metadata: Metadata = { title: "Replay a real buoy · SamudraRaksha" };

/** Real test-split buoys, computed earlier: no sign-in, no database and no drift API. */
export default function ReplayPage() {
  return <ReplayRoom />;
}
